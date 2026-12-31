#!/usr/bin/env python3
"""Compile local GTFS ZIPs into a traceable, date-bounded corridor intake.

No network calls, archive extraction, road matching, coordinate rounding or
inferred paths occur here. Gaps are review requirements, not permission to fill
missing geometry. GTFS reference: https://gtfs.org/documentation/schedule/reference/
Extended modes: https://developers.google.com/transit/gtfs/reference/extended-route-types
"""

from __future__ import annotations

import argparse
import csv
from collections import Counter, defaultdict
from datetime import date, timedelta
import hashlib
import io
import json
import math
from pathlib import Path, PurePosixPath
import re
import sys
from typing import Iterable
from urllib.parse import quote
import zipfile


class IntakeError(ValueError):
    """Ambiguous or structurally invalid source data; no intake is emitted."""


def namespace(agency: str, source_id: str) -> str:
    """Escape separators so even keys/IDs containing ':' cannot collide."""
    return f"{quote(agency, safe='')}:{quote(source_id, safe='')}"


def _date(value: str | date, *, gtfs: bool = False) -> date:
    if isinstance(value, date):
        return value
    if gtfs:
        if not re.fullmatch(r"\d{8}", value):
            raise IntakeError(f"Expected GTFS YYYYMMDD date, got {value!r}")
        value = f"{value[:4]}-{value[4:6]}-{value[6:]}"
    elif not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
        raise IntakeError(f"Expected YYYY-MM-DD date, got {value!r}")
    try:
        return date.fromisoformat(value)
    except ValueError as exc:
        raise IntakeError(f"Invalid date: {value!r}") from exc


def _coordinate(lon: str, lat: str) -> list[float] | None:
    try:
        x, y = float(lon), float(lat)
    except (ValueError, TypeError):
        return None
    if not (math.isfinite(x) and math.isfinite(y) and -180 <= x <= 180 and -90 <= y <= 90):
        return None
    return [x, y]


def _sequence(value: str) -> int | None:
    return int(value) if re.fullmatch(r"\d+", value or "") else None


def _mode(route_type: str) -> tuple[str, bool]:
    """Known standard/HVT modes only; unrecognized values stay explicit."""
    try:
        code = int(route_type)
    except (ValueError, TypeError):
        return "other", False
    bus = {3, 11, 800, *range(200, 210), *range(700, 717)}
    rail = {0, 1, 2, 5, 7, 12, 1400, 1503, *range(100, 118), *range(400, 406), *range(900, 907)}
    other = {4, 6, 1000, 1100, 1200, 1700, 1702, *range(1300, 1308), *range(1500, 1508)}
    if code in bus:
        return "bus", True
    if code in rail:
        return "rail", True
    return "other", code in other


class Feed:
    def __init__(self, agency: str, path: Path, archive: zipfile.ZipFile):
        self.agency, self.path, self.archive = agency, path, archive
        self.members: dict[str, str] = {}
        self.counts: dict[str, int] = {}
        self.gaps: list[dict] = []
        for member in archive.infolist():
            if member.is_dir():
                continue
            parts = PurePosixPath(member.filename)
            if parts.is_absolute() or ".." in parts.parts or "\\" in member.filename:
                raise IntakeError(f"{agency}: unsafe ZIP member path {member.filename!r}")
            name = parts.name
            if not name.endswith(".txt"):
                continue
            if name in self.members:
                raise IntakeError(f"{agency}: ambiguous duplicate GTFS table {name}")
            self.members[name] = member.filename

    def gap(self, code: str, entity_id: str | None, **details: object) -> None:
        self.gaps.append({"code": code, "agency": self.agency, "entity_id": entity_id, "details": details})

    def rows(self, table: str) -> Iterable[dict[str, str]]:
        self.counts[table] = 0
        if table not in self.members:
            return
        try:
            with self.archive.open(self.members[table]) as binary:
                with io.TextIOWrapper(binary, encoding="utf-8-sig", newline="") as stream:
                    reader = csv.DictReader(stream)
                    headers = reader.fieldnames
                    if not headers or len(set(headers)) != len(headers):
                        raise IntakeError(f"{self.agency}: {table} has missing or duplicate headers")
                    for number, row in enumerate(reader, 2):
                        if None in row or any(value is None for value in row.values()):
                            raise IntakeError(f"{self.agency}: malformed CSV row {table}:{number}")
                        self.counts[table] += 1
                        yield row
        except (UnicodeError, csv.Error) as exc:
            raise IntakeError(f"{self.agency}: cannot parse {table}: {exc}") from exc

    def index(self, table: str, key: str) -> dict[str, dict[str, str]]:
        result = {}
        for row in self.rows(table):
            source_id = row.get(key, "")
            if not source_id or source_id in result:
                raise IntakeError(f"{self.agency}: missing or duplicate {key} in {table}: {source_id!r}")
            result[source_id] = row
        return result


def _services(feed: Feed, start: date, end: date) -> tuple[set[str], set[str]]:
    calendars = feed.index("calendar.txt", "service_id")
    exceptions: dict[str, dict[date, str]] = defaultdict(dict)
    for row in feed.rows("calendar_dates.txt"):
        sid = row.get("service_id", "")
        day = _date(row.get("date", ""), gtfs=True)
        exception = row.get("exception_type", "")
        if not sid or exception not in {"1", "2"} or day in exceptions[sid]:
            raise IntakeError(f"{feed.agency}: invalid or duplicate calendar exception for {sid!r} on {day}")
        exceptions[sid][day] = exception
    if not calendars and not exceptions:
        feed.gap("missing_service_calendar", None, message="No service dates can be established.")
    known = calendars.keys() | exceptions.keys()
    active = set()
    weekdays = ("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday")
    for sid in sorted(known):
        overrides = exceptions.get(sid, {})
        if any(start <= day <= end and value == "1" for day, value in overrides.items()):
            active.add(sid)
        row = calendars.get(sid)
        if row is None:
            continue
        begin, finish = _date(row.get("start_date", ""), gtfs=True), _date(row.get("end_date", ""), gtfs=True)
        if begin > finish or any(row.get(day) not in {"0", "1"} for day in weekdays):
            raise IntakeError(f"{feed.agency}: invalid calendar interval/weekdays for {sid!r}")
        if not any(row[day] == "1" for day in weekdays):
            continue  # Exception-only service does not require walking an empty date span.
        day, last = max(start, begin), min(end, finish)
        while day <= last and sid not in active:
            if row[weekdays[day.weekday()]] == "1" and overrides.get(day) != "2":
                active.add(sid)
                break
            if day == last:
                break  # Avoid overflow on date.max.
            day += timedelta(days=1)
    return active, set(known)


def _validity(feed: Feed, rows: list[dict], start: date, end: date) -> list[dict]:
    result = []
    for index, row in enumerate(rows):
        begin = finish = None
        invalid = False
        try:
            begin = _date(row["feed_start_date"], gtfs=True) if row.get("feed_start_date") else None
            finish = _date(row["feed_end_date"], gtfs=True) if row.get("feed_end_date") else None
            if begin and finish and begin > finish:
                raise IntakeError("feed_start_date is after feed_end_date")
        except IntakeError as exc:
            invalid = True
            feed.gap("invalid_feed_validity", None, row=index, message=str(exc))
        relation = "invalid" if invalid else "unspecified"
        if not invalid and (begin or finish):
            if (begin and end < begin) or (finish and start > finish):
                relation = "disjoint"
            elif (begin and start < begin) or (finish and end > finish):
                relation = "partial"
            else:
                relation = "contains_window" if begin and finish else "partially_declared"
            if relation in {"disjoint", "partial"}:
                feed.gap("feed_validity_window_mismatch", None, row=index, relation=relation)
        result.append({"start": begin.isoformat() if begin else None, "end": finish.isoformat() if finish else None,
                       "feed_version": row.get("feed_version") or None, "window_relation": relation})
    return result


def _compile_feed(feed: Feed, start: date, end: date, digest: str) -> tuple[list, list, dict]:
    for required in ("routes.txt", "trips.txt", "stops.txt", "stop_times.txt"):
        if required not in feed.members:
            feed.gap("missing_table", None, table=required)
    agency_records = list(feed.rows("agency.txt"))
    feed_info = list(feed.rows("feed_info.txt"))
    validity = _validity(feed, feed_info, start, end)
    active_services, known_services = _services(feed, start, end)
    routes = feed.index("routes.txt", "route_id")
    trips = feed.index("trips.txt", "trip_id")
    stops = feed.index("stops.txt", "stop_id")
    active = {}
    for tid, trip in trips.items():
        sid = trip.get("service_id", "")
        if sid not in known_services:
            feed.gap("unknown_service", namespace(feed.agency, tid), service_id=namespace(feed.agency, sid) if sid else None)
        elif sid in active_services:
            active[tid] = trip

    stop_times: dict[str, list[dict]] = defaultdict(list)
    for row in feed.rows("stop_times.txt"):
        if row.get("trip_id") in active:
            stop_times[row["trip_id"]].append(row)
    needed_shapes = {trip.get("shape_id", "") for trip in active.values()} - {""}
    shape_rows: dict[str, list[dict]] = defaultdict(list)
    for row in feed.rows("shapes.txt"):
        if row.get("shape_id") in needed_shapes:
            shape_rows[row["shape_id"]].append(row)
    shapes: dict[str, list] = {}
    for sid in sorted(needed_shapes):
        rows = shape_rows.get(sid, [])
        if not rows:
            shapes[sid] = []
            feed.gap("missing_shape", namespace(feed.agency, sid))
            continue
        parsed = [(_sequence(row.get("shape_pt_sequence", "")), _coordinate(row.get("shape_pt_lon", ""), row.get("shape_pt_lat", ""))) for row in rows]
        sequences = [sequence for sequence, _ in parsed]
        if len(rows) < 2 or None in sequences or len(set(sequences)) != len(sequences) or any(point is None for _, point in parsed):
            shapes[sid] = []
            feed.gap("invalid_shape_geometry", namespace(feed.agency, sid), message="Need at least two valid points with unique numeric sequence values; complete shape withheld.")
        else:
            shapes[sid] = [point for _, point in sorted(parsed, key=lambda pair: pair[0])]

    patterns: dict[str, dict] = {}
    served: dict[str, set[str]] = defaultdict(set)
    reported_routes = set()
    for tid, trip in sorted(active.items()):
        route_id, sid = trip.get("route_id", ""), trip.get("shape_id", "")
        direction = trip.get("direction_id") or None
        route = routes.get(route_id)
        route_type = route.get("route_type", "") if route else ""
        mode, known_mode = _mode(route_type)
        if route_id not in reported_routes:
            if route is None:
                feed.gap("missing_route", namespace(feed.agency, route_id) if route_id else None, trip_id=namespace(feed.agency, tid))
            if not known_mode:
                feed.gap("unknown_route_type", namespace(feed.agency, route_id) if route_id else None, route_type=route_type or None)
            reported_routes.add(route_id)
        rows = stop_times.get(tid, [])
        sequences = [_sequence(row.get("stop_sequence", "")) for row in rows]
        ordered = bool(rows) and None not in sequences and len(set(sequences)) == len(sequences) and all(row.get("stop_id") for row in rows)
        if not ordered:
            feed.gap("missing_stop_times" if not rows else "invalid_stop_sequence", namespace(feed.agency, tid), message="A fixed, ordered stop sequence could not be established.")
            # Referenced IDs remain visible, but no partial order is presented as valid.
            source_stop_ids = []
        else:
            source_stop_ids = [row["stop_id"] for _, row in sorted(zip(sequences, rows), key=lambda pair: pair[0])]
        signature = [route_id, route_type, direction, sid, source_stop_ids, None if ordered else tid]
        fingerprint = hashlib.sha256(json.dumps(signature, ensure_ascii=False, separators=(",", ":")).encode("utf-8")).hexdigest()
        pid = f"{quote(feed.agency, safe='')}:pattern:{fingerprint}"
        if pid not in patterns:
            patterns[pid] = {"id": pid, "agency": feed.agency,
                             "route_id": namespace(feed.agency, route_id) if route_id else None,
                             "route_type": route_type or None, "mode": mode, "direction_id": direction,
                             "shape_id": namespace(feed.agency, sid) if sid else None,
                             "trip_ids": [], "service_ids": [],
                             "stop_ids": [namespace(feed.agency, stop_id) for stop_id in source_stop_ids],
                             "coordinates": shapes.get(sid, []), "source_feed_sha256": digest}
            if not sid:
                feed.gap("missing_shape", pid, message="Trip has no shape_id; no path inferred from stops.")
        pattern = patterns[pid]
        pattern["trip_ids"].append(namespace(feed.agency, tid))
        pattern["service_ids"].append(namespace(feed.agency, trip["service_id"]))
        for row in rows:
            if row.get("stop_id"):
                served[row["stop_id"]].add(pid)
    for pattern in patterns.values():
        pattern["service_ids"] = sorted(set(pattern["service_ids"]))

    missing_parents = set()
    cycles = set()
    for child in list(served):
        current, visited = child, {child}
        while current in stops and stops[current].get("parent_station"):
            parent = stops[current]["parent_station"]
            if parent in visited:
                cycle = tuple(sorted(visited | {parent}))
                if cycle not in cycles:
                    feed.gap("parent_station_cycle", namespace(feed.agency, child), stop_ids=[namespace(feed.agency, item) for item in cycle])
                    cycles.add(cycle)
                break
            visited.add(parent)
            if parent not in stops:
                pair = (current, parent)
                if pair not in missing_parents:
                    feed.gap("missing_parent_station", namespace(feed.agency, current), parent_station=namespace(feed.agency, parent))
                    missing_parents.add(pair)
                break
            served[parent].update(served[child])
            current = parent

    emitted_stops = []
    for source_id, pattern_ids in sorted(served.items()):
        row = stops.get(source_id)
        known_stop = row is not None
        stop_id = namespace(feed.agency, source_id)
        if row is None:
            feed.gap("missing_stop", stop_id)
            row = {}
        coordinates = _coordinate(row.get("stop_lon", ""), row.get("stop_lat", ""))
        if coordinates is None:
            feed.gap("missing_stop_coordinates", stop_id, message="Missing, non-finite or out-of-range longitude/latitude.")
        emitted_stops.append({"id": stop_id, "agency": feed.agency, "source_stop_id": source_id,
                              "name": row.get("stop_name", ""), "location_type": (row.get("location_type") or "0") if known_stop else None,
                              "parent_station": namespace(feed.agency, row["parent_station"]) if row.get("parent_station") else None,
                              "coordinates": coordinates, "served_by": sorted(pattern_ids)})
    metadata = {"agency": feed.agency, "source_path": str(feed.path.resolve()), "source_feed_sha256": digest,
                "agency_records": agency_records, "feed_info": feed_info, "declared_validity": validity,
                "table_counts": dict(sorted(feed.counts.items())), "active_trip_count": len(active),
                "active_service_count": len(active_services), "source_kind": "local_gtfs_zip"}
    return list(patterns.values()), emitted_stops, metadata


def build_intake(feed_specs: Iterable[tuple[str, str | Path]], start: str | date, end: str | date) -> dict:
    """Include every trip with service on any day of the inclusive window."""
    begin, finish = _date(start), _date(end)
    if begin > finish:
        raise IntakeError("Service window start must not be after end")
    specifications = list(feed_specs)
    keys = [key for key, _ in specifications]
    if not specifications or any(not key or key != key.strip() for key in keys) or len(set(keys)) != len(keys):
        raise IntakeError("Supply at least one feed with a non-empty, unique agency key")
    feeds, patterns, stops, gaps = [], [], [], []
    for agency, source_path in sorted(specifications, key=lambda pair: pair[0]):
        path = Path(source_path)
        try:
            # Hash and parse the identical bytes, so provenance describes this exact snapshot.
            raw = path.read_bytes()
            digest = hashlib.sha256(raw).hexdigest()
            with zipfile.ZipFile(io.BytesIO(raw)) as archive:
                feed = Feed(agency, path, archive)
                feed_patterns, feed_stops, metadata = _compile_feed(feed, begin, finish, digest)
                metadata["zip_bytes"] = len(raw)
                feeds.append(metadata)
                patterns.extend(feed_patterns)
                stops.extend(feed_stops)
                gaps.extend(feed.gaps)
        except (OSError, zipfile.BadZipFile, RuntimeError) as exc:
            raise IntakeError(f"{agency}: cannot read GTFS ZIP {path}: {exc}") from exc
    patterns.sort(key=lambda row: row["id"])
    stops.sort(key=lambda row: row["id"])
    gaps.sort(key=lambda row: (row["agency"], row["code"], row["entity_id"] or "", json.dumps(row["details"], sort_keys=True)))
    return {"schema_version": 1, "kind": "transit-intake", "feeds": feeds,
            "service_window": {"start": begin.isoformat(), "end": finish.isoformat(), "inclusive": True},
            "patterns": patterns, "stops": stops, "gaps": gaps,
            "coverage": {"feed_count": len(feeds), "active_trip_count": sum(row["active_trip_count"] for row in feeds),
                         "pattern_count": len(patterns), "pattern_counts_by_mode": {mode: sum(row["mode"] == mode for row in patterns) for mode in ("bus", "rail", "other")},
                         "stop_count": len(stops), "patterns_with_geometry": sum(bool(row["coordinates"]) for row in patterns),
                         "stops_with_coordinates": sum(row["coordinates"] is not None for row in stops),
                         "gap_count": len(gaps), "gaps_by_code": dict(sorted(Counter(row["code"] for row in gaps).items())),
                         "production_coverage_verified": False,
                         "scope": "Supplied GTFS snapshots and chosen service window only; physical road/track coverage and map matches are not verified."}}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--feed", action="append", required=True, metavar="AGENCY=ZIP", help="Repeat once per uniquely named agency/feed snapshot")
    parser.add_argument("--start", required=True, metavar="YYYY-MM-DD")
    parser.add_argument("--end", required=True, metavar="YYYY-MM-DD")
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args(argv)
    specifications = []
    for token in args.feed:
        if "=" not in token or not token.split("=", 1)[1]:
            parser.error("--feed must be AGENCY=ZIP")
        specifications.append(tuple(token.split("=", 1)))
    try:
        if args.output.resolve() in {Path(path).resolve() for _, path in specifications}:
            raise IntakeError("Output path must not replace a source GTFS ZIP")
        output = build_intake(specifications, args.start, args.end)
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(json.dumps(output, ensure_ascii=False, indent=2, allow_nan=False) + "\n", encoding="utf-8")
    except (IntakeError, OSError) as exc:
        parser.error(str(exc))
    print(f"Wrote {len(output['patterns'])} patterns, {len(output['stops'])} stops and {len(output['gaps'])} review gaps to {args.output}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

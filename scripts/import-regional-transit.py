"""Extract the Avensky pilot from an offline San Diego MTS GTFS archive."""
import csv
import io
import json
import sys
from pathlib import Path
from zipfile import ZipFile

SOURCE = "https://www.sdmts.com/google_transit_files/google_transit.zip"
TARGET = Path(__file__).resolve().parents[1] / "frontend/src/worldBuilder/generation/regionalTransit.json"
BUS = ("60024", "99411", "60078", "60143")
STATION = "barS"


def extract(archive):
    def rows(table):
        with archive.open(table + ".txt") as f:
            yield from csv.DictReader(io.TextIOWrapper(f, encoding="utf-8-sig"))

    info = next(rows("feed_info"))
    stops = {s["stop_id"]: s for s in rows("stops")}
    routes = {r["route_id"]: r for r in rows("routes")}
    trips = {t["trip_id"]: t for t in rows("trips") if t["route_id"] in ("510", "933", "934")}
    patterns = {}
    for t in rows("stop_times"):
        if t["trip_id"] in trips:
            patterns.setdefault(t["trip_id"], []).append((int(t["stop_sequence"]), t["stop_id"]))
    buses = {s: set() for s in BUS}
    lines = set()
    for trip, pattern in patterns.items():
        route = trips[trip]["route_id"]
        sequence = [s for _, s in sorted(pattern)]
        for i, sid in enumerate(sequence):
            if route == "510" and stops[sid]["parent_station"] == STATION and trips[trip]["direction_id"] == "0":
                lines.add(trips[trip]["shape_id"])
            if sid in buses and routes[route]["route_type"] == "3" and 0 < i < len(sequence)-1:
                east = float(stops[sequence[i+1]]["stop_lon"]) > float(stops[sequence[i-1]]["stop_lon"])
                buses[sid].add((routes[route]["route_short_name"], east))

    def stop(sid):
        s = stops[sid]
        return dict(id=sid, name=s["stop_name"], lon=float(s["stop_lon"]), lat=float(s["stop_lat"]))

    bus = []
    for sid, service in buses.items():
        if len(service) != 1:
            raise ValueError(f"Review Palm Avenue stop {sid} and its travel direction: {service}")
        route, east = service.pop()
        bus.append(dict(**stop(sid), route=route, eastbound=east))
    shapes = {key: [] for key in lines}
    for p in rows("shapes"):
        if p["shape_id"] in shapes:
            shapes[p["shape_id"]].append((int(p["shape_pt_sequence"]), float(p["shape_pt_lon"]), float(p["shape_pt_lat"])))
    shape = max(sorted(lines), key=lambda key: len(shapes[key]))
    points = [[x, z] for _, x, z in sorted(shapes[shape]) if 32.696 < z < 32.708 and -117.155 < x < -117.144]
    if len(points) < 8 or routes["510"]["route_type"] != "0":
        raise ValueError("Review the Blue Line alignment")
    return dict(source=SOURCE, version=info["feed_version"], start=info["feed_start_date"], end=info["feed_end_date"],
                bus=bus, station=stop(STATION), route="510", shape=shape, points=points)


if __name__ == "__main__":
    with ZipFile(sys.argv[1]) as archive:
        data = json.dumps(extract(archive), indent=2) + "\n"
    if "--check" in sys.argv:
        if TARGET.read_text() != data:
            sys.exit("The MTS extract changed. Review stops, shape and placement before rebuilding.")
    else:
        TARGET.write_text(data)

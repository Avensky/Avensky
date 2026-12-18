"""Focused offline GTFS fixtures; these do not establish regional coverage."""

import csv
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
import zipfile


SCRIPT = Path(__file__).resolve().parents[1] / "transit_intake.py"
SPEC = importlib.util.spec_from_file_location("transit_intake", SCRIPT)
intake = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(intake)


def calendar(service_id, days=(1, 1, 1, 1, 1, 0, 0), start="20261201", end="20261231"):
    return dict(service_id=service_id, **dict(zip(("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"), days)), start_date=start, end_date=end)


def trip(trip_id="trip", service_id="weekday", direction="0", shape_id="shape", route_id="route"):
    return dict(trip_id=trip_id, route_id=route_id, service_id=service_id, direction_id=direction, shape_id=shape_id)


def stop(stop_id, lon="-117.160123456789", lat="32.710123456789", parent="", location_type="0"):
    return dict(stop_id=stop_id, stop_name=f"Stop {stop_id}", stop_lon=lon, stop_lat=lat, parent_station=parent, location_type=location_type)


def times(trip_id, ids):
    return [dict(trip_id=trip_id, stop_id=stop_id, stop_sequence=index + 1) for index, stop_id in enumerate(ids)]


def shape(shape_id="shape"):
    # Deliberately out of source-row order; preserve all digits and loop return.
    return [dict(shape_id=shape_id, shape_pt_sequence=20, shape_pt_lon="-117.15", shape_pt_lat="32.72"),
            dict(shape_id=shape_id, shape_pt_sequence=10, shape_pt_lon="-117.160123456789", shape_pt_lat="32.710123456789"),
            dict(shape_id=shape_id, shape_pt_sequence=30, shape_pt_lon="-117.160123456789", shape_pt_lat="32.710123456789")]


class TransitIntakeTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)

    def tearDown(self):
        self.temp.cleanup()

    def write_feed(self, name="feed.zip", **changes):
        tables = {"agency.txt": [dict(agency_id="provider", agency_name="Fixture operator", agency_url="https://example.invalid", agency_timezone="America/Los_Angeles")],
                  "routes.txt": [dict(route_id="route", route_type="3")],
                  "trips.txt": [trip()], "calendar.txt": [calendar("weekday")],
                  "stop_times.txt": times("trip", ["a", "b"]),
                  "stops.txt": [stop("a"), stop("b")], "shapes.txt": shape()}
        tables.update(changes)
        path = self.root / name
        with zipfile.ZipFile(path, "w", compression=zipfile.ZIP_DEFLATED) as archive:
            for table, rows in tables.items():
                if rows is None:
                    continue
                output = io.StringIO(newline="")
                if rows:
                    fields = list(dict.fromkeys(key for row in rows for key in row))
                    writer = csv.DictWriter(output, fieldnames=fields)
                    writer.writeheader()
                    writer.writerows(rows)
                archive.writestr(table, output.getvalue())
        return path

    def build(self, path, start="2026-12-11", end="2026-12-13", agency="mts"):
        return intake.build_intake([(agency, path)], start, end)

    def test_window_includes_weekend_and_weekday_patterns(self):
        path = self.write_feed(**{
            "calendar.txt": [calendar("weekday"), calendar("weekend", (0, 0, 0, 0, 0, 1, 1))],
            "trips.txt": [trip("weekday-trip"), trip("weekend-trip", "weekend", "1", "reverse")],
            "stop_times.txt": times("weekday-trip", ["a", "b"]) + times("weekend-trip", ["b", "a"]),
            "shapes.txt": shape() + shape("reverse")})
        result = self.build(path)
        self.assertEqual(result["coverage"]["active_trip_count"], 2)
        self.assertEqual({p["direction_id"] for p in result["patterns"]}, {"0", "1"})
        self.assertEqual({tuple(p["stop_ids"]) for p in result["patterns"]}, {("mts:a", "mts:b"), ("mts:b", "mts:a")})
        self.assertEqual(result["gaps"], [])

    def test_calendar_removal_excludes_only_service_dates_in_window(self):
        path = self.write_feed(**{"calendar_dates.txt": [dict(service_id="weekday", date="20261211", exception_type="2")]})
        result = self.build(path)
        self.assertEqual(result["patterns"], [])  # Friday removed; weekend never operated.
        self.assertEqual(result["coverage"]["active_trip_count"], 0)
        self.assertEqual(self.build(path, end="2026-12-14")["coverage"]["active_trip_count"], 1)

    def test_exception_only_feed_and_outside_calendar_additions(self):
        path = self.write_feed(**{"calendar.txt": None,
                                  "calendar_dates.txt": [dict(service_id="weekday", date="20261213", exception_type="1"),
                                                         dict(service_id="old", date="20261101", exception_type="1")]})
        self.assertEqual(self.build(path)["coverage"]["active_trip_count"], 1)
        self.assertEqual(self.build(path, end="2026-12-12")["patterns"], [])
        path2 = self.write_feed("override.zip", **{"calendar.txt": [calendar("weekday", start="20260101", end="20260131")],
                                                  "calendar_dates.txt": [dict(service_id="weekday", date="20261213", exception_type="1")]})
        self.assertEqual(self.build(path2)["coverage"]["active_trip_count"], 1)

    def test_agency_keys_namespace_colliding_ids_and_hash_actual_zip(self):
        path = self.write_feed()
        result = intake.build_intake([("mts", path), ("nctd", path)], "2026-12-11", "2026-12-11")
        self.assertEqual({s["id"] for s in result["stops"]}, {"mts:a", "mts:b", "nctd:a", "nctd:b"})
        self.assertEqual({p["route_id"] for p in result["patterns"]}, {"mts:route", "nctd:route"})
        expected = hashlib.sha256(path.read_bytes()).hexdigest()
        self.assertTrue(all(f["source_feed_sha256"] == expected for f in result["feeds"]))
        self.assertTrue(all(p["source_feed_sha256"] == expected for p in result["patterns"]))
        self.assertNotEqual(intake.namespace("a:b", "c"), intake.namespace("a", "b:c"))

    def test_same_shape_keeps_branches_directions_and_repeated_loop_stops(self):
        trips = [trip("local"), trip("express"), trip("loop"), trip("reverse", direction="1"), trip("local-again")]
        path = self.write_feed(**{"trips.txt": trips,
                                  "stop_times.txt": times("local", ["a", "b"]) + times("express", ["a"]) + times("loop", ["a", "b", "a"]) + times("reverse", ["b", "a"]) + times("local-again", ["a", "b"])})
        result = self.build(path)
        self.assertEqual(len(result["patterns"]), 4)
        self.assertEqual(sum(len(p["trip_ids"]) for p in result["patterns"]), 5)
        loop = next(p for p in result["patterns"] if p["stop_ids"] == ["mts:a", "mts:b", "mts:a"])
        self.assertEqual(loop["coordinates"], [[-117.160123456789, 32.710123456789], [-117.15, 32.72], [-117.160123456789, 32.710123456789]])
        self.assertEqual(len({p["id"] for p in result["patterns"]}), 4)

    def test_missing_shape_is_gap_without_inferred_path(self):
        path = self.write_feed(**{"shapes.txt": None})
        result = self.build(path)
        self.assertEqual(result["patterns"][0]["coordinates"], [])
        self.assertIn("missing_shape", {gap["code"] for gap in result["gaps"]})
        self.assertEqual(len(result["stops"]), 2)
        path2 = self.write_feed("no-shape-id.zip", **{"trips.txt": [trip(shape_id="")]})
        result2 = self.build(path2)
        self.assertIsNone(result2["patterns"][0]["shape_id"])
        self.assertIn("missing_shape", {gap["code"] for gap in result2["gaps"]})

    def test_invalid_shape_point_does_not_bridge_a_gap(self):
        points = shape()
        points[0]["shape_pt_lat"] = "nan"
        result = self.build(self.write_feed(**{"shapes.txt": points}))
        self.assertEqual(result["patterns"][0]["coordinates"], [])
        self.assertIn("invalid_shape_geometry", {gap["code"] for gap in result["gaps"]})

    def test_station_parent_included_without_merging_opposite_platforms(self):
        path = self.write_feed(**{"stops.txt": [stop("a", parent="station"), stop("b", parent="station"), stop("station", location_type="1"), stop("unused")]})
        result = self.build(path)
        by_id = {row["id"]: row for row in result["stops"]}
        self.assertEqual(set(by_id), {"mts:a", "mts:b", "mts:station"})
        self.assertEqual(by_id["mts:a"]["parent_station"], "mts:station")
        self.assertEqual(by_id["mts:b"]["parent_station"], "mts:station")
        self.assertEqual(by_id["mts:station"]["location_type"], "1")
        self.assertEqual(by_id["mts:station"]["served_by"], [result["patterns"][0]["id"]])

    def test_missing_parent_stop_and_coordinates_remain_explicit(self):
        path = self.write_feed(**{"stops.txt": [stop("a", lon="", parent="absent-parent")]})
        result = self.build(path)
        codes = {gap["code"] for gap in result["gaps"]}
        self.assertTrue({"missing_parent_station", "missing_stop", "missing_stop_coordinates"} <= codes)
        self.assertTrue(all(row["coordinates"] is None for row in result["stops"]))
        self.assertEqual(next(s for s in result["stops"] if s["id"] == "mts:a")["parent_station"], "mts:absent-parent")

    def test_unknown_mode_and_declared_validity_do_not_hide_active_trip(self):
        path = self.write_feed(**{"routes.txt": [dict(route_id="route", route_type="9999")],
                                  "feed_info.txt": [dict(feed_start_date="20260101", feed_end_date="20260201", feed_version="older-declaration")]})
        result = self.build(path)
        self.assertEqual(result["patterns"][0]["mode"], "other")
        self.assertEqual(result["patterns"][0]["route_type"], "9999")
        self.assertEqual(result["feeds"][0]["declared_validity"][0]["window_relation"], "disjoint")
        self.assertEqual(result["service_window"]["start"], "2026-12-11")
        self.assertTrue({"unknown_route_type", "feed_validity_window_mismatch"} <= {gap["code"] for gap in result["gaps"]})
        self.assertFalse(result["coverage"]["production_coverage_verified"])

    def test_rail_and_extended_bus_modes(self):
        self.assertEqual(intake._mode("0"), ("rail", True))
        self.assertEqual(intake._mode("2"), ("rail", True))
        self.assertEqual(intake._mode("11"), ("bus", True))
        self.assertEqual(intake._mode("714"), ("bus", True))
        self.assertEqual(intake._mode("405"), ("rail", True))
        self.assertEqual(intake._mode("4"), ("other", True))

    def test_ambiguous_sequence_preserves_trip_and_referenced_stops_as_gaps(self):
        records = times("trip", ["a", "b"])
        records[1]["stop_sequence"] = records[0]["stop_sequence"]
        result = self.build(self.write_feed(**{"stop_times.txt": records}))
        self.assertEqual(result["coverage"]["active_trip_count"], 1)
        self.assertEqual(result["patterns"][0]["stop_ids"], [])
        self.assertEqual({stop["id"] for stop in result["stops"]}, {"mts:a", "mts:b"})
        self.assertIn("invalid_stop_sequence", {gap["code"] for gap in result["gaps"]})

    def test_zip_paths_never_extract_and_ambiguous_tables_fail(self):
        path = self.write_feed()
        with zipfile.ZipFile(path, "a") as archive:
            archive.writestr("../escaped.txt", "never extract")
        with self.assertRaises(intake.IntakeError):
            self.build(path)
        self.assertFalse((self.root.parent / "escaped.txt").exists())
        duplicate = self.write_feed("duplicate.zip")
        with zipfile.ZipFile(duplicate, "a") as archive:
            archive.writestr("other/stops.txt", "stop_id\nx\n")
        with self.assertRaises(intake.IntakeError):
            self.build(duplicate)

    def test_invalid_window_and_duplicate_agency_rejected(self):
        path = self.write_feed()
        with self.assertRaises(intake.IntakeError):
            self.build(path, start="2026-12-13", end="2026-12-11")
        with self.assertRaises(intake.IntakeError):
            self.build(path, start="20261211")
        with self.assertRaises(intake.IntakeError):
            intake.build_intake([("mts", path), ("mts", path)], "2026-12-11", "2026-12-13")

    def test_cli_writes_deterministic_contract(self):
        path = self.write_feed()
        output = self.root / "output" / "intake.json"
        command = [sys.executable, str(SCRIPT), "--feed", f"mts={path}", "--start", "2026-12-11", "--end", "2026-12-13", "--output", str(output)]
        result = subprocess.run(command, capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr)
        document = json.loads(output.read_text())
        self.assertEqual(document["schema_version"], 1)
        self.assertEqual(document["kind"], "transit-intake")
        self.assertEqual(document, self.build(path))
        original = output.read_bytes()
        subprocess.run(command, check=True, capture_output=True)
        self.assertEqual(output.read_bytes(), original)

    def test_cli_cannot_overwrite_input_snapshot(self):
        path = self.write_feed()
        original = path.read_bytes()
        result = subprocess.run([sys.executable, str(SCRIPT), "--feed", f"mts={path}", "--start", "2026-12-11", "--end", "2026-12-13", "--output", str(path)], capture_output=True, text=True)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("must not replace", result.stderr)
        self.assertEqual(path.read_bytes(), original)


if __name__ == "__main__":
    unittest.main()

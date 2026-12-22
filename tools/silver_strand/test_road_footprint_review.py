import copy
import hashlib
import json
import tempfile
import unittest
from pathlib import Path

from shapely.geometry import LineString, box, mapping

from road_footprint_review import GAME_FRAME, MAP_ID, analyze, pinned_json, required_windows, window


def fixture():
    keys = [[e, n] for e in range(100, 150, 10) for n in range(100, 150, 10)]
    mesh = dict(format="avensky-game-terrain-mesh", version=1,
                map_id=MAP_ID, horizontal_scale=1, vertical_scale=1,
                tile_m=10, terrain_frame=dict(GAME_FRAME),
                cells=[[e, n, []] for e, n in keys])
    manifest = dict(crs="EPSG:6340", map_id=MAP_ID, indexed_window_keys=keys,
                    routes=[dict(id="NB", radius_m=2, coords_en=[[105, 125], [145, 125]])])
    return manifest, mesh


class ReviewTests(unittest.TestCase):
    def test_quarter_metre_window_and_area_accounting(self):
        self.assertEqual(window((100, 120)).bounds, (100.25, 109.75, 110.25, 119.75))
        shape, keys = required_windows(LineString([(105, 125), (145, 125)]), 2)
        self.assertAlmostEqual(sum(keys.values()), shape.area, places=8)
        self.assertEqual(set(keys), {(e, 130) for e in range(100, 150, 10)})

    def test_centreline_covered_but_shoulder_on_unreviewed_ground(self):
        m, mesh = fixture()
        m["routes"][0]["radius_m"] = 8
        mesh["cells"] = [k for k in mesh["cells"] if k[1] != 140]
        results, queue = analyze(m, mesh)
        self.assertFalse(results[0]["terrain_footprint_covered"])
        self.assertGreater(results[0]["terrain_coverage"]["indexed_unreviewed"]["area_m2"], 0)
        self.assertTrue(all(x["travel_status"] == "HOLD" for x in queue))

    def test_missing_index_and_hold_even_when_terrain_is_covered(self):
        m, mesh = fixture()
        m["hold_regions"] = [{"id": "crossing", "geometry": mapping(box(120, 121, 122, 129))}]
        result, queue = analyze(m, mesh)
        self.assertTrue(result[0]["terrain_footprint_covered"])
        self.assertEqual(result[0]["travel_status"], "HOLD")
        self.assertEqual(result[0]["explicit_holds"], ["crossing"])
        self.assertTrue(any(r["explicit_holds"] == "crossing" for r in queue))
        m["indexed_window_keys"].remove([120, 130])
        mesh["cells"] = [x for x in mesh["cells"] if x[:2] != [120, 130]]
        result, _ = analyze(m, mesh)
        self.assertEqual(result[0]["terrain_coverage"]["not_in_index"]["windows"], 1)

    def test_shared_grid_keys_do_not_merge_directional_routes(self):
        m, mesh = fixture()
        sb = copy.deepcopy(m["routes"][0])
        sb["id"] = "SB"
        sb["coords_en"].reverse()
        m["routes"].append(sb)
        rows, queue = analyze(m, mesh)
        self.assertEqual([x["id"] for x in rows], ["NB", "SB"])
        self.assertTrue(all(x["routes"] == "NB;SB" for x in queue))
        self.assertEqual(len(queue), rows[0]["required_windows"])

    def test_reject_duplicate_route_keys_bad_frame_and_unsupported_mesh(self):
        for mutation in ("route", "index", "crs", "mesh", "origin", "scale", "coordinate", "radius"):
            with self.subTest(mutation=mutation):
                m, mesh = fixture()
                if mutation == "route":
                    m["routes"].append(copy.deepcopy(m["routes"][0]))
                elif mutation == "index":
                    m["indexed_window_keys"].append(m["indexed_window_keys"][0])
                elif mutation == "crs":
                    m["crs"] = "EPSG:4326"
                elif mutation == "mesh":
                    mesh["cells"].append([9990, 9990, []])
                elif mutation == "origin":
                    mesh["terrain_frame"]["east_origin"] += 1
                elif mutation == "scale":
                    mesh["horizontal_scale"] = True
                elif mutation == "coordinate":
                    m["routes"][0]["coords_en"][0] = [float("nan"), 125]
                else:
                    m["routes"][0]["radius_m"] = 0
                with self.assertRaises(ValueError):
                    analyze(m, mesh)

    def test_tampered_pin_rejected(self):
        with tempfile.TemporaryDirectory() as td:
            path = Path(td) / "input.json"
            raw = json.dumps({"test": 1}).encode()
            path.write_bytes(raw)
            digest = hashlib.sha256(raw).hexdigest()
            self.assertEqual(pinned_json(path, digest), {"test": 1})
            path.write_bytes(b"{}")
            with self.assertRaises(ValueError):
                pinned_json(path, digest)

    def test_diagonal_footprint_exact_partition(self):
        polygon, cells = required_windows(LineString([(100.25, 100), (650, 715)]), 12)
        self.assertAlmostEqual(sum(cells.values()), polygon.area, places=5)
        self.assertLess(len(cells), 500)


if __name__ == "__main__":
    unittest.main()

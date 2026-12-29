"""Synthetic cases. Run with python3 scripts/gis/test_street_index.py."""
import json
import runpy
import tempfile
import unittest
from pathlib import Path

audit = runpy.run_path(str(Path(__file__).with_name("verify-street-index.py")))["audit"]


def road(key, points, kind="S1400"):
    return dict(id=key, name="Synthetic", mtfcc=kind, lonlat=points,
                lanes=None, level=None, turns=None)


def decision(key, **extra):
    data = dict(id=key, source="synthetic", structure="road", level=0,
                lanes=dict(forward=2, backward=0), elevations=[[0, 1], [1, 2]])
    return {**data, **extra}


class TestIndex(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.folder = Path(tmp.name)
        self.roads = [
            road(1, [[0, 0], [1, 0]], "S1100"),
            road(2, [[1, 0], [2, 1]], "S1630"),
            road(3, [[1, 0], [1, -1]]),
            road(4, [[.5, -1], [.5, 1]]),
        ]

    def check(self, decisions=()):
        for name, records in (("roads", self.roads), ("decisions", decisions)):
            (self.folder / name).write_text("".join(json.dumps(r) + "\n" for r in records), encoding="utf-8")
        return audit(self.folder / "roads", self.folder / "decisions", self.folder / "result")

    def output(self, name):
        path = self.folder / "result" / (name + ".ndjson")
        return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines()]

    def test_unknown_lanes_and_interior_crossing_never_create_turns(self):
        summary = self.check()
        self.assertEqual(summary["acceptedTurns"], 0)
        self.assertEqual(summary["missing"]["lanes"], 4)
        self.assertEqual(summary["classes"], {"primary": 1, "ramp": 1, "local": 2})
        self.assertEqual(summary["pendingTurnEnds"], 3)
        self.assertEqual(self.output("queue")[3]["sharedEndpoints"], {})

    def test_only_allowed_ramp_transition_survives(self):
        summary = self.check([decision(1, freeway=True, turns={"end": [2, 3, 4]}),
                              decision(2, elevations=[[0, 2]]), decision(3), decision(4)])
        self.assertEqual(summary["invalidTurns"], {"primary-needs-ramp-review": 1,
                                                   "no-unique-shared-endpoint": 1})
        self.assertEqual(self.output("turns"), [{"from": 1, "end": "end", "to": 2, "lonlat": [1, 0]}])
        self.assertIsNone(self.output("reviewed")[0]["turns"])

    def test_deck_levels_and_unverified_approaches(self):
        self.roads.extend([road(5, [[1, 0], [2, 2]], "S1630"),
                           road(6, [[1, 0], [2, 3]], "S1630")])
        summary = self.check([decision(1, freeway=True, structure="bridge", turns={"end": [2, 5, 6]}),
                              decision(2, level=-1), decision(5), decision(6, elevations=[])])
        self.assertEqual(summary["invalidTurns"],
                         {"different-levels": 1, "height-conflict": 1, "unverified-deck-joint": 1})
        self.assertEqual(self.output("turns"), [])

    def test_partial_decisions_cannot_authorize_turns(self):
        summary = self.check([decision(1, turns={"end": [2]}),
                              decision(2, lanes={"forward": 0, "backward": 1}, elevations=[], turns={"start": [3]}),
                              decision(3)])
        self.assertEqual(summary["invalidTurns"], {"wrong-way": 1,
                                                   "missing-junction-elevation": 1})
        self.assertFalse(self.output("turns"))

    def test_confirm_freeway_before_turning(self):
        summary = self.check([decision(1, turns={"end": [2]}), decision(2, elevations=[[0, 2]])])
        self.assertEqual(summary["invalidTurns"], {"unconfirmed-freeway": 1})
        self.assertFalse(self.output("turns"))

    def test_wrong_way(self):
        summary = self.check([decision(1, turns={"start": [2], "end": [2]}),
                              decision(2, lanes={"forward": 0, "backward": 1})])
        self.assertEqual(summary["invalidTurns"], {"wrong-way": 1, "wrong-way-inbound": 1})

    def test_bad_evidence_and_duplicate_edges(self):
        for bad in (decision(1, lanes={"forward": True, "backward": 0}),
                    decision(1, elevations=[[2, 5]]), decision(99), decision(2, source="")):
            with self.assertRaises(ValueError):
                self.check([bad])
        self.roads.append(self.roads[0])
        with self.assertRaises(ValueError):
            self.check()


if __name__ == "__main__":
    unittest.main()

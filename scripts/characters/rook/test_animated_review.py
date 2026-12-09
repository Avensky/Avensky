import unittest

from animated_review import summarize_door, summarize_grip, validate_samples, validate_skin_trace


class AnimatedReviewTests(unittest.TestCase):
    def test_door_trace_requires_every_tick_even_when_no_contacts_are_found(self):
        counts = {"idle": 1, "walk": 16, "run": 16, "crouch-probe": 8,
                  "sit": 1, "steer": 17, "enter": 30, "exit": 30}
        rows = [{"kind": k, "t": t/5, "pairs": {"outer|inner": 0}}
                for k, count in counts.items() for t in range(count)]
        entry, last = rows[-31], rows[-1]
        entry["reach"] = [{"tick": tick} for tick in range(39, 115)]
        entry["door"] = [{"tick": tick, "pairs": {}} for tick in range(59, 111)]
        last["door"] = [{"tick": tick, "pairs": {}} for tick in range(256, 309)]
        self.assertEqual(len(validate_samples(rows)), 119)
        del last["door"][10]["pairs"]
        with self.assertRaisesRegex(ValueError, "Missing exit door measurement"):
            validate_samples(rows)
        last["door"][10]["pairs"] = {}
        entry["door"].pop(20)
        with self.assertRaisesRegex(ValueError, "Incomplete enter door trace"):
            validate_samples(rows)

    def test_skin_trace_catches_a_single_frame_gap_or_stale_measurement(self):
        rows = []
        for kind, last in (("enter", 342), ("exit", 348)):
            first = 0
            for end in [*range(0, last, 12), last]:
                rows.append({"kind": kind, "t": end / 60,
                             "pairs": {"source|vest|Rook_BODY_Visible": 1, "trial|vest|Rook_BODY_Visible": 0},
                             "skin": [{"tick": t, "source": 1, "trial": 0} for t in range(first, end + 1)]})
                first = end + 1
        validate_skin_trace(rows)
        rows[0]["doorCoverage"] = {"layers": {"Rook_BODY_Shirt": "Rook_BODY_Shirt"}}
        with self.assertRaisesRegex(ValueError, "Missing wrist comparison"):
            validate_skin_trace(rows)
        for row in rows:
            for frame in row["skin"]:
                frame["shirtSkin"] = 0
        with self.assertRaisesRegex(ValueError, "Inconsistent source skin count"):
            validate_skin_trace(rows)
        for row in rows:
            row["pairs"].update({"source|vest|Rook_BODY_Shirt": 0, "trial|vest|Rook_BODY_Shirt": 0})
        validate_skin_trace(rows)
        with self.assertRaisesRegex(ValueError, "Missing exit skin endpoint"):
            validate_skin_trace(rows[:-1])
        rows[1]["skin"][1]["trial"] = -1
        with self.assertRaisesRegex(ValueError, "Invalid trial skin count"):
            validate_skin_trace(rows)
        rows[1]["skin"][1]["trial"] = 0
        rows[-1]["skin"][-1]["source"] = 2
        with self.assertRaisesRegex(ValueError, "Inconsistent source skin count"):
            validate_skin_trace(rows)
        rows[1]["skin"].pop(3)
        with self.assertRaisesRegex(ValueError, "Incomplete enter skin trace"):
            validate_skin_trace(rows)

    def test_door_report_counts_frames_once_per_layer_and_keeps_clear_surfaces(self):
        rows = [{"kind": kind, "door": [{"tick": i, "pairs": {}} for i in ticks]}
                for kind, ticks in [("enter", range(59, 111)), ("exit", range(256, 309))]]
        with self.assertRaisesRegex(ValueError, "Missing door coverage"):
            summarize_door(rows)
        rows[0]["doorCoverage"] = {"layers": {"tie": "top", "cuff": "top", "skin": "skin", "vest": "outer"},
                                   "panels": ["paint", "trim"]}
        frames = rows[0]["door"]
        frames[0]["pairs"] = {"tie|paint": 4, "cuff|trim": 5, "skin|paint": 30}
        frames[1]["pairs"] = {"tie|paint": 2}
        frames[3]["pairs"] = {"cuff|paint": 1}
        summary = summarize_door(rows)
        self.assertEqual(summary["enter"]["layers"]["top"],
                         {"contactFrames": 3, "ranges": [[59, 60], [62, 62]], "peakPairs": 9, "peakTick": 59})
        self.assertEqual(summary["enter"]["layers"]["skin"]["contactFrames"], 1)
        self.assertEqual(summary["enter"]["layers"]["outer"]["contactFrames"], 0)
        self.assertIsNone(summary["exit"]["layers"]["top"]["peakTick"])
        for invalid in ({"unbound|trim": 2}, {"tie|roof": 2}, {"tie|trim": -1}, {"tie|trim": True}):
            frames[0]["pairs"] = invalid
            with self.assertRaisesRegex(ValueError, "Invalid enter door pair"):
                summarize_door(rows)
        frames.pop()
        with self.assertRaisesRegex(ValueError, "Incomplete enter door trace"):
            summarize_door(rows)

    def test_grip_reports_distance_and_penetration_independently(self):
        frames = [{"tick": i, "pairs": {}, "grip": {"handleGapM": .0004, "paintGapM": .018,
                                                    "nearestBone": "middle_03_l"}} for i in range(68, 86)]
        rows = [{"kind": "enter", "door": frames}]
        frames[0]["pairs"] = {"Rook_BODY_Visible|Mesh141_body_0": 5}
        frames[0]["grip"]["handleGapM"] = 0
        result = summarize_grip(rows)
        self.assertEqual(result["nearestBones"], {"middle_03_l": 18})
        self.assertEqual((result["minHandleGapM"], result["maxHandleGapM"]), (0, .0004))
        self.assertEqual((result["handleContactFrames"], result["paintContactFrames"]), (1, 0))
        for invalid in (-1, True, float("nan"), float("inf"), None):
            frames[1]["grip"]["paintGapM"] = invalid
            with self.assertRaisesRegex(ValueError, "Invalid paintGapM"):
                summarize_grip(rows)
        del frames[1]["grip"]
        with self.assertRaisesRegex(ValueError, "Missing grip attribution"):
            summarize_grip(rows)
        frames.pop(1)
        with self.assertRaisesRegex(ValueError, "Incomplete full grip"):
            summarize_grip(rows)

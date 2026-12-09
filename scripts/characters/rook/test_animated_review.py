import unittest

from animated_review import validate_samples, validate_skin_trace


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

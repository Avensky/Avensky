import unittest

from animated_review import validate_samples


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

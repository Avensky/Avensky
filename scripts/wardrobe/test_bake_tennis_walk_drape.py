import copy
import json
import struct
import unittest

import numpy as np

from bake_tennis_walk_drape import bake, front_weight, lower_side_ease, replace_walk, smooth_front
from restore_tennis_ruffles import FitError, read_glb


def fixture():
    binary = b"rig-morphs-UVs!!"
    poses = {"standing": [{"pose": [0] * 42, "moves": [9, 1, 2, 3]}],
             "walk": [{"pose": [0] * 42, "moves": [12, 100, 200, 300]}],
             "seated": [{"pose": [0] * 42, "moves": [30, -70, 0, 91]}]}
    doc = {"asset": {"version": "2.0"}, "buffers": [{"byteLength": len(binary)}],
           "nodes": [{"name": "dress", "extras": {"tennisContactPoses": poses, "retain": "袖"}}]}
    encoded = json.dumps(doc, ensure_ascii=False).encode()
    encoded += b" " * (-len(encoded) % 4)
    return (struct.pack("<4sIIII", b"glTF", 2, 28 + len(encoded) + len(binary), len(encoded), 0x4e4f534a)
            + encoded + struct.pack("<II", len(binary), 0x004e4942) + binary)


class WalkDrapeTests(unittest.TestCase):
    def test_keeps_binary_seated_standing_and_existing_walk_corrections(self):
        source = fixture()
        doc, source_start, _ = read_glb(source)
        previous = doc["nodes"][0]["extras"]["tennisContactPoses"]["walk"]
        new = copy.deepcopy(previous)
        new[0]["moves"] += [45, 31, 0, -24]
        result = replace_walk(source, new)
        updated, result_start, _ = read_glb(result)
        self.assertEqual(result[result_start:], source[source_start:])
        updated["nodes"][0]["extras"]["tennisContactPoses"]["walk"] = previous
        self.assertEqual(updated, doc)

    def test_refuses_to_rewrite_an_accepted_contact_or_pose(self):
        source = fixture()
        doc, _, _ = read_glb(source)
        previous = doc["nodes"][0]["extras"]["tennisContactPoses"]["walk"]
        for field, index in [("moves", 1), ("pose", 0)]:
            modified = copy.deepcopy(previous)
            modified[0][field][index] += 1
            with self.assertRaises(FitError):
                replace_walk(source, modified)

    def test_smoothing_keeps_outside_binding_and_coincident_seams(self):
        position = np.array([[.03, .85, .13], [.03, .85, .13], [.04, .855, .115],
                             [.05, .86, .145], [.05, 1.25, .13], [.05, .85, -.1]])
        original = np.array([[.8, .2, 0, 0, 0], [.8, .2, 0, 0, 0], [.2, .8, 0, 0, 0],
                             [.5, .3, .2, 0, 0], [.1, .2, .3, .4, 0], [.2, .8, 0, 0, 0]])
        fitted = smooth_front(position, original)
        np.testing.assert_allclose(fitted[front_weight(position) == 0], original[front_weight(position) == 0])
        np.testing.assert_array_equal(fitted[0], fitted[1])
        np.testing.assert_allclose(fitted.sum(axis=1), 1)
        self.assertTrue(np.all(fitted >= 0))
        self.assertLess(abs(fitted[0] - fitted[2]).sum(), abs(original[0] - original[2]).sum())

    def test_recipe_rejects_unverified_inputs(self):
        with self.assertRaisesRegex(FitError, "reviewed front foundation"):
            bake(fixture(), fixture())

    def test_thigh_clearance_taper_preserves_center_and_upper_fold(self):
        points = np.array([[.07, .877, .13], [.07, .80, .13], [.13, .90, .13],
                           [.13, .807, .13], [-.13, .807, .13], [.10, .855, .13]])
        ease = lower_side_ease(points)
        np.testing.assert_array_equal(ease[:3], [1, 1, 1])
        np.testing.assert_array_equal(ease[3:5], [.25, .25])
        self.assertGreater(ease[5], .25)
        self.assertLess(ease[5], 1)


if __name__ == "__main__":
    unittest.main()

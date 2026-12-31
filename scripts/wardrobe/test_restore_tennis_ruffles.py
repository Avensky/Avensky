import json
import struct
import unittest

from restore_tennis_ruffles import FitError, _restore_geometry, read_glb, restore


def fixture(*, flattened=False, sleeve_marker=b"OLD!", pose="before", y=.86):
    # A small interleaved layout: skin/UV sentinel, normal, position, sentinel.
    values = struct.pack("<4s3f3f4s", sleeve_marker, 0, .2 if flattened else 0, 1,
                         .03, y, .11 if flattened else .13, b"UV!!")
    primitive = {"attributes": {"NORMAL": 0, "POSITION": 1}}
    doc = {
        "asset": {"version": "2.0"}, "buffers": [{"byteLength": len(values)}],
        "bufferViews": [{"buffer": 0, "byteOffset": 0, "byteLength": len(values), "byteStride": 32}],
        "accessors": [{"bufferView": 0, "byteOffset": offset, "componentType": 5126,
                       "type": "VEC3", "count": 1} for offset in (4, 16)],
        "meshes": [{"primitives": [primitive, primitive]}],
        "nodes": [{"name": "dress", "extras": {"tennisContactPoses": {"standing": [pose]}}}],
    }
    js = json.dumps(doc).encode()
    js += b" " * (-len(js) % 4)
    return (struct.pack("<4sII", b"glTF", 2, 28 + len(js) + len(values))
            + struct.pack("<I4s", len(js), b"JSON") + js
            + struct.pack("<I4s", len(values), b"BIN\0") + values)


class RestorationTests(unittest.TestCase):
    def test_restores_folds_and_keeps_shipped_interleaved_data_and_poses(self):
        original = fixture()
        shipped = fixture(flattened=True, sleeve_marker=b"NEW!", pose="accepted seated and sleeve fit")
        result, evidence = _restore_geometry(original, shipped)
        _, source_start, _ = read_glb(original)
        _, shipped_start, _ = read_glb(shipped)
        self.assertEqual(result[:shipped_start], shipped[:shipped_start])
        self.assertEqual(result[shipped_start:shipped_start + 4], b"NEW!")
        self.assertEqual(result[shipped_start + 4:shipped_start + 28], original[source_start + 4:source_start + 28])
        self.assertEqual(result[shipped_start + 28:], shipped[shipped_start + 28:])
        self.assertEqual(evidence["changed_vertices"], {"POSITION": 1, "NORMAL": 1})

    def test_public_recipe_rejects_unverified_asset_bytes(self):
        with self.assertRaisesRegex(FitError, "reviewed source"):
            restore(fixture(), fixture(flattened=True))

    def test_rejects_unexpected_upper_body_geometry_change(self):
        with self.assertRaisesRegex(FitError, "outside the front skirt"):
            _restore_geometry(fixture(y=1.25), fixture(flattened=True, y=1.25))

    def test_rejects_truncation_or_incompatible_primitives(self):
        with self.assertRaises(FitError):
            _restore_geometry(fixture(), fixture(flattened=True)[:-4])
        invalid = fixture(flattened=True).replace(b'"POSITION": 1', b'"POSITION": 0')
        with self.assertRaisesRegex(FitError, "descriptors do not match"):
            _restore_geometry(fixture(), invalid)


if __name__ == "__main__":
    unittest.main()

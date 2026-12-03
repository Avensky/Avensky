"""Source-safe contracts; optional private integration uses the pinned actor."""
import copy
import os
from pathlib import Path
import tempfile
import unittest

import numpy as np
import village_braid as braid


def geometry_fixture():
    positions = np.array([[-.01, 1.60, .01], [.01, 1.60, .01],
                          [0, 1.62, .01]], dtype=np.float32)
    source = {
        'POSITION': positions,
        'NORMAL': np.tile([0., 0., 1.], (3, 1)).astype(np.float32),
        'TANGENT': np.tile([1., 0., 0., 1.], (3, 1)).astype(np.float32),
        'TEXCOORD_0': np.array([[0, 0], [1, 0], [.5, 1]], dtype=np.float32),
        'JOINTS_0': np.tile([8, 0, 0, 0], (3, 1)).astype(np.uint8),
        'WEIGHTS_0': np.tile([1., 0., 0., 0.], (3, 1)).astype(np.float32),
    }
    result = {key: np.concatenate([value, value.copy()]) for key, value in source.items()}
    result['POSITION'][3:] += np.array([.04, 0, -.05], dtype=np.float32)
    faces = np.array([[0, 1, 2], [3, 4, 5]], dtype=np.uint16)
    return source, faces[:1].copy(), result, faces, np.zeros(3, dtype=bool)


class VillageBraidTests(unittest.TestCase):
    def test_pinned_source_required_before_decoding(self):
        with self.assertRaisesRegex(braid.FitError, 'reviewed private revision'):
            braid.build(b'not the licensed source')

    def test_interleaved_reader_and_bounds(self):
        values = np.array([[1., 2., 3., 99.], [4., 5., 6., 98.]], dtype='<f4')
        doc = {
            'asset': {'version': '2.0'}, 'buffers': [{'byteLength': values.nbytes}],
            'bufferViews': [{'buffer': 0, 'byteLength': values.nbytes, 'byteStride': 16}],
            'accessors': [{'bufferView': 0, 'type': 'VEC3', 'componentType': 5126, 'count': 2}],
        }
        _, _, read = braid.read_glb(braid.encode_glb(doc, values.tobytes()))
        np.testing.assert_array_equal(read(0), values[:, :3])
        bad = copy.deepcopy(doc)
        bad['accessors'][0]['count'] = 3
        _, _, read = braid.read_glb(braid.encode_glb(bad, values.tobytes()))
        with self.assertRaisesRegex(braid.FitError, 'exceeds'):
            read(0)
        with self.assertRaises(braid.FitError):
            braid.read_glb(braid.encode_glb(doc, values.tobytes())[:-4])

    def test_tip_guard_includes_position_coincident_seams(self):
        points = np.array([[0., 1., 2.], [3., 4., 5.], [0., 1., 2.], [0., 1., 2.001]])
        np.testing.assert_array_equal(
            braid.protected_tip_mask(points, (0,)), [True, False, True, False])

    def test_bounded_cut_change_passes_and_protected_tips_do_not(self):
        fixture = geometry_fixture()
        fixture[2]['POSITION'][0, 2] -= .001
        result = braid.validate_geometry(*fixture)
        self.assertEqual(result['changed_original_vertices'], 1)
        fixture[-1][0] = True
        with self.assertRaisesRegex(braid.FitError, 'Protected'):
            braid.validate_geometry(*fixture)

    def test_front_and_braid_regions_are_protected(self):
        for position in ([0., 1.65, .08], [0., 1.35, -.10]):
            with self.subTest(position=position):
                fixture = geometry_fixture()
                fixture[0]['POSITION'][0] = position
                fixture[2]['POSITION'][0] = position
                fixture[2]['POSITION'][0, 0] += .001
                with self.assertRaisesRegex(braid.FitError, 'Protected'):
                    braid.validate_geometry(*fixture)

    def test_original_uv_skinning_and_topology_are_immutable(self):
        for semantic in ('TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0'):
            with self.subTest(semantic=semantic):
                fixture = geometry_fixture()
                fixture[2][semantic][0, 0] += 1
                with self.assertRaisesRegex(braid.FitError, 'Original'):
                    braid.validate_geometry(*fixture)
        fixture = geometry_fixture()
        fixture[3][0] = [0, 2, 1]
        with self.assertRaisesRegex(braid.FitError, 'topology'):
            braid.validate_geometry(*fixture)

    def test_added_degenerate_or_reversed_triangles_fail(self):
        fixture = geometry_fixture()
        fixture[2]['POSITION'][4] = fixture[2]['POSITION'][3]
        with self.assertRaisesRegex(braid.FitError, 'Degenerate'):
            braid.validate_geometry(*fixture)
        fixture = geometry_fixture()
        fixture[3][1] = [3, 5, 4]
        with self.assertRaisesRegex(braid.FitError, 'winding'):
            braid.validate_geometry(*fixture)

    def test_nonfinite_and_invalid_deformation_frames_fail(self):
        fixture = geometry_fixture()
        fixture[2]['POSITION'][4, 0] = np.nan
        with self.assertRaisesRegex(braid.FitError, 'Non-finite'):
            braid.validate_geometry(*fixture)
        fixture = geometry_fixture()
        fixture[2]['TANGENT'][4, :3] = [0, 0, 1]
        with self.assertRaisesRegex(braid.FitError, 'orthonormal'):
            braid.validate_geometry(*fixture)
        fixture = geometry_fixture()
        fixture[2]['JOINTS_0'][4, 0] = 7
        with self.assertRaisesRegex(braid.FitError, 'follow the head'):
            braid.validate_geometry(*fixture)

    def test_private_paths_refuse_repository_and_input_overwrite(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            repository = root / 'public'
            source = root / 'licensed.glb'
            with self.assertRaisesRegex(braid.FitError, 'distinct'):
                braid.private_paths(source, source, root / 'receipt.json', repository)
            with self.assertRaisesRegex(braid.FitError, 'outside'):
                braid.private_paths(source, repository / 'asset.glb', root / 'receipt.json', repository)
            repository.mkdir()
            (root / 'alias').symlink_to(repository, target_is_directory=True)
            with self.assertRaisesRegex(braid.FitError, 'outside'):
                braid.private_paths(source, root / 'alias/asset.glb', root / 'receipt.json', repository)

    def test_private_write_is_idempotent_and_never_overwrites_different_bytes(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'output.glb'
            braid.write_private(path, b'reviewed')
            braid.write_private(path, b'reviewed')
            with self.assertRaisesRegex(braid.FitError, 'overwrite'):
                braid.write_private(path, b'different')
            self.assertEqual(path.read_bytes(), b'reviewed')
            self.assertEqual(path.stat().st_mode & 0o777, 0o600)

    @unittest.skipUnless(os.environ.get('AVENSKY_PRIVATE_VILLAGER_SOURCE'),
                         'Licensed actor supplied only in a private authoring environment')
    def test_private_rebuild_matches_reviewed_digest(self):
        source = Path(os.environ['AVENSKY_PRIVATE_VILLAGER_SOURCE']).read_bytes()
        output, receipt = braid.build(source)
        self.assertEqual(braid.digest(output), braid.OUTPUT_SHA256)
        self.assertEqual(len(output), braid.OUTPUT_BYTES)
        self.assertEqual(receipt['status'], 'fitted-candidate')
        self.assertEqual(receipt['validation']['changed_original_vertices'], 339)
        self.assertEqual(receipt['added_triangles'], 1584)
        self.assertEqual(braid.digest(source), braid.SOURCE_SHA256)


if __name__ == '__main__':
    unittest.main()

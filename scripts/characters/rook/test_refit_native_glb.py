import hashlib
from pathlib import Path
import tempfile
import unittest
import numpy as np
from refit_native_glb import parse_glb, write_glb, make_candidate, warp_piece


class TrialRefitTests(unittest.TestCase):
    def make_asset(self):
        doc = {
          'asset': {'version': '2.0'}, 'buffers': [{'byteLength': 6*12+6*12}],
          'bufferViews': [{'buffer': 0, 'byteOffset': 0, 'byteLength': 6*12},
                          {'buffer': 0, 'byteOffset': 6*12, 'byteLength': 6*12}],
          'accessors': [{'bufferView': 0, 'componentType': 5126, 'count': 6, 'type': 'VEC3',
                         'min': [-.3, .9, .2], 'max': [.3, 1.1, .2]},
                        {'bufferView': 1, 'componentType': 5126, 'count': 6, 'type': 'VEC3',
                         'min': [0, 0, 1], 'max': [0, 0, 1]}],
          'meshes': [{'name': 'test', 'primitives': [{'attributes': {'POSITION': 0, 'NORMAL': 1}}]}],
          'nodes': [{'mesh': 0, 'extras': {'rookLayer': 'vest-outfit-04', 'nativeRig': 'rook-dorian-v1'}}],
          'scenes': [{'nodes': [0]}], 'scene': 0,
        }
        positions = np.array([[-.30, .95, .22], [.3, .95, .22],
            [-.25, 1.1, .22], [.25, 1.1, .22], [-.2, .92, .22], [.2, .92, .22]], dtype='<f4')
        doc['accessors'][0]['min'] = positions.min(axis=0).tolist()
        doc['accessors'][0]['max'] = positions.max(axis=0).tolist()
        return write_glb(doc, positions.tobytes() + np.tile([0, 0, 1], (6, 1)).astype('<f4').tobytes())

    def test_only_positions_and_accessor_bounds_change(self):
        original = self.make_asset()
        with tempfile.TemporaryDirectory() as tmp:
            source = Path(tmp) / 'vest-outfit-04.glb'
            source.write_bytes(original)
            output = Path(tmp) / 'trial.glb'
            report = make_candidate(source, 'vest-outfit-04', output, hashlib.sha256(original).hexdigest())
            self.assertGreater(report['modifiedVertices'], 0)
            original_doc, original_bin = parse_glb(original)
            new_doc, new_bin = parse_glb(output.read_bytes())
            self.assertNotEqual(original_doc['accessors'][0]['max'], new_doc['accessors'][0]['max'])
            self.assertEqual(original_doc['accessors'][1], new_doc['accessors'][1])
            self.assertEqual(original_bin[72:], new_bin[72:], 'normals / non-POSITION bytes untouched')
            self.assertEqual(original_doc['nodes'], new_doc['nodes'])
            with self.assertRaises(FileExistsError):
                make_candidate(source, 'vest-outfit-04', output)
            with self.assertRaises(ValueError):
                make_candidate(source, 'vest-outfit-04', Path(tmp) / 'other.glb', '0'*64)

    def test_bounded_warps_and_no_inward_rear_depth(self):
        points = np.array([[-.29, 1.1, -.12], [.29, 1.1, .22],
                           [-.28, .75, -.12], [.28, .75, .20]], dtype='<f4')
        for piece in ('vest-outfit-04', 'vest-outfit-05', *(f'kilt-{i:02d}-vol-2' for i in range(1, 6)), 'kaftan-01'):
            fitted = warp_piece(points, piece)
            self.assertTrue(np.all(np.abs(fitted-points) < .024))
            self.assertTrue(np.all(fitted[:, 0]*points[:, 0] >= 0), piece)
            self.assertTrue(np.all(fitted[:, 2][points[:, 2] < 0] == points[:, 2][points[:, 2] < 0]), piece)
            self.assertTrue(np.all(np.isfinite(fitted)))



    def test_all_kilt_shapes_keep_hip_height_and_rear_depth_stable(self):
        original = self.make_asset()
        from refit_native_glb import position_array
        with tempfile.TemporaryDirectory() as tmp:
            source = Path(tmp) / 'source.glb'
            source.write_bytes(original)
            src_doc, src_bin = parse_glb(original)
            src_positions = position_array(src_doc, src_bin, 0)[0].copy()
            for i in range(1, 6):
                piece = f'kilt-{i:02d}-vol-2'
                target = Path(tmp) / (piece + '.trial.glb')
                result = make_candidate(source, piece, target, hashlib.sha256(original).hexdigest())
                trial_doc, trial_bin = parse_glb(target.read_bytes())
                trial_positions = position_array(trial_doc, trial_bin, 0)[0].copy()
                self.assertEqual(result['positionVertices'], len(src_positions))
                self.assertGreater(result['modifiedVertices'], 0)
                self.assertTrue(np.array_equal(src_positions[:, 1:], trial_positions[:, 1:]),
                    'kilt panels must preserve Y-up height and Z front/rear depth')
                self.assertTrue(np.all(np.abs(trial_positions[:, 0]-src_positions[:, 0]) <= .01201))
                self.assertTrue(np.all(np.signbit(trial_positions[:, 0]) == np.signbit(src_positions[:, 0])))
                self.assertEqual(trial_doc['accessors'][1], src_doc['accessors'][1])
                self.assertEqual(trial_bin[72:], src_bin[72:])
                self.assertEqual(trial_doc['nodes'], src_doc['nodes'])



    def test_all_accessory_candidates_preserve_source_skin_and_material_contract(self):
        from refit_native_glb import HOODS, GORGETS, BELTS, POUCHES, position_array
        original = self.make_asset()
        with tempfile.TemporaryDirectory() as temp:
            source = Path(temp) / 'original.glb'
            source.write_bytes(original)
            source_doc, source_bin = parse_glb(original)
            src = position_array(source_doc, source_bin, 0)[0].copy()
            for piece in sorted(HOODS | GORGETS | BELTS | POUCHES):
                out = Path(temp) / (piece + '.trial.glb')
                result = make_candidate(source, piece, out, hashlib.sha256(original).hexdigest())
                target_doc, target_bin = parse_glb(out.read_bytes())
                after = position_array(target_doc, target_bin, 0)[0]
                if piece not in HOODS:
                    self.assertGreater(result['modifiedVertices'], 0, piece)
                else:
                    # Fixture starts below the head; the localized hood pass
                    # must leave those lower coordinates alone.
                    self.assertEqual(result['modifiedVertices'], 0, piece)
                self.assertEqual(source_doc['nodes'], target_doc['nodes'])
                self.assertEqual(source_doc['accessors'][1], target_doc['accessors'][1])
                self.assertEqual(source_bin[72:], target_bin[72:])
                max_shift = np.linalg.norm(after-src, axis=1).max()
                self.assertLessEqual(max_shift, .03501 if piece == 'pouch-outfit-01' else .01201)
                if piece in HOODS | GORGETS | BELTS:
                    self.assertTrue(np.array_equal(src[:, 1:], after[:, 1:]), piece)
                if piece == 'pouch-outfit-01':
                    self.assertTrue(np.allclose(after-src, [.014, -.023, .009], atol=1e-6))
            from refit_native_glb import warp_piece
            hood_vertices = np.array([[-.32, 1.54, .1], [.32, 1.54, .1]], dtype='<f4')
            moved = warp_piece(hood_vertices, 'hood-02-vol-2')
            self.assertLess(moved[1, 0], hood_vertices[1, 0])
            self.assertGreater(moved[0, 0], hood_vertices[0, 0])
            self.assertTrue(np.array_equal(moved[:, 1:], hood_vertices[:, 1:]))

if __name__ == '__main__':
    unittest.main()

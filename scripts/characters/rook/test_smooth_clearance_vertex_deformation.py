import unittest
import numpy as np
from scipy.spatial import cKDTree
from smooth_clearance_vertex_deformation import smooth_guarded_vertices


class ClearanceSmoothingTests(unittest.TestCase):
    def geometry(self):
        # Two triangles per side of an authored material seam at X=0.
        left = [[-.30, 1., .12],[0,1.,.12],[-.30,1.2,.12],[0,1.2,.12]]
        right = [[0,1.,.12],[.30,1.,.12],[0,1.2,.12],[.30,1.2,.12]]
        source = np.array(left + right, dtype=float)
        proposed = source.copy()
        proposed[:,0] -= np.sign(proposed[:,0])*.012
        faces = np.array([[0,1,2],[1,3,2],[4,5,6],[5,7,6]],dtype=int)
        return source, proposed, faces

    def test_uv_seams_remain_together_and_width_is_reduced(self):
        source, proposed, faces = self.geometry()
        companion = source.copy()
        companion[:,2] += .09
        for guard in (.0052, .0102):
            fitted, info = smooth_guarded_vertices(source, proposed, companion, faces,
                steps=10, gain=.5, guard_metres=guard)
            self.assertLess(np.ptp(fitted[:,0]), np.ptp(source[:,0]))
            self.assertLess(np.linalg.norm(fitted[1]-fitted[4]), 1e-6)
            self.assertLess(np.linalg.norm(fitted[3]-fitted[6]), 1e-6)
            self.assertEqual(info['maxSeamDisplacementDifferenceMetres'], 0)
            self.assertEqual(len(source), len(fitted))
            self.assertTrue(np.array_equal(source[:,1:], fitted[:,1:]))
            # Test fixture faces retain their original winding and outward normal.
            a = np.cross(source[faces[:,1]]-source[faces[:,0]],
                         source[faces[:,2]]-source[faces[:,0]])
            b = np.cross(fitted[faces[:,1]]-fitted[faces[:,0]],
                         fitted[faces[:,2]]-fitted[faces[:,0]])
            self.assertTrue(np.all(np.sum(a*b,axis=1)>0))

    def test_near_contact_region_does_not_move(self):
        source, proposed, faces = self.geometry()
        companion = np.array([[.3,1.,.12], [.3,1.2,.12], [0.,1.,.3]])
        fitted, _ = smooth_guarded_vertices(source, proposed, companion, faces,
            steps=10, gain=1., guard_metres=.0052)
        self.assertTrue(np.array_equal(fitted[5], source[5]))
        self.assertTrue(np.array_equal(fitted[7], source[7]))
        old = cKDTree(companion).query(source)[0]
        new = cKDTree(companion).query(fitted)[0]
        self.assertLessEqual(np.sum(new < .005), np.sum(old < .005))

    def test_mismatched_seam_displacement_and_invalid_policy_rejected(self):
        source, proposed, faces = self.geometry()
        companion = source.copy()
        companion[:,2] += .09
        broken = proposed.copy()
        broken[4,0] += .001
        with self.assertRaisesRegex(ValueError,'coincident UV seams'):
            smooth_guarded_vertices(source, broken, companion, faces,
                steps=5, gain=1., guard_metres=.0052)
        with self.assertRaisesRegex(ValueError,'invalid source'):
            smooth_guarded_vertices(source, proposed, companion, faces,
                steps=5, gain=1., guard_metres=.001)


if __name__ == '__main__':
    unittest.main()

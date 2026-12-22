import tempfile, unittest
from pathlib import Path
import numpy as np
from shapely.geometry import box
from measure_reach import overlaps, support_uncovered, rotate_y, bound_read, measure

class AuditTests(unittest.TestCase):
    def test_sat_rejects_far_and_includes_tangent(self):
        tris=np.array([[[0.,0,0],[1,0,0],[0,1,0]],[[2.,2,2],[3,2,2],[2,3,2]]])
        self.assertEqual(overlaps(tris,[-.1,-.1,0],[.1,.1,.1]),[0])
        self.assertEqual(overlaps(tris,[-.1,-.1,.01],[.1,.1,.1]),[])
    def test_sat_rejects_aabb_false_positive(self):
        tris=np.array([[[0.,0,0],[1,0,0],[0,1,0]]])
        self.assertEqual(overlaps(tris,[.8,.8,-.1],[.9,.9,.1]),[])
    def test_support_detects_gap_and_wrong_level(self):
        a=np.array([[[0.,0,0],[0,0,1],[1,0,0]],[[1.,0,0],[0,0,1],[1,0,1]]])
        self.assertAlmostEqual(support_uncovered(a,box(0,0,1,1))[0],0)
        self.assertAlmostEqual(support_uncovered(a[:1],box(0,0,1,1))[0],.5)
        self.assertAlmostEqual(support_uncovered(a+[0,4,0],box(0,0,1,1))[0],1)
    def test_rotation_matches_negative_hinge_sweep(self):
        self.assertTrue(np.allclose(rotate_y(np.array([[0.,0,-1]]),-np.pi/2),[[1,0,0]]))
    def test_digest_rejects_wrong_bytes(self):
        with tempfile.TemporaryDirectory() as tmp:
            p=Path(tmp)/'file.json';p.write_text('{}');
            with self.assertRaises(ValueError): bound_read(p,'0'*64)
    def test_candidate_diagnostic_preserved(self):
        r=measure(Path('candidate'));self.assertTrue(r['passed']);self.assertFalse(r['metrics']['strict20mmLowerMarginPassed']);self.assertEqual(r['metrics']['strict20mmLowerMarginHitsByRole']['walls'],3);self.assertFalse(r['acceptance']['native'])
if __name__=='__main__':unittest.main()

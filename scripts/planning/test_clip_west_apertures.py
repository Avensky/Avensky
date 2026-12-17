import unittest
import numpy as np
from clip_west_apertures import candidate,area
class CutTests(unittest.TestCase):
    def check(self,tri):
        t=np.array(tri,dtype=float).reshape(-1,3,3)
        # Affine synthetic UV and normal channels must be preserved during clipping.
        t=np.concatenate([t,t[:,:,:2]*2+3],axis=2)
        s,a=candidate(t,np.zeros(3),np.ones(3))
        for name in ('retained_fragments','removed_fragments'):
            v=a[name];np.testing.assert_allclose(v[:,:,3:],2*v[:,:,:2]+3,atol=1e-12)
        return s,a
    def test_inside(self):
        s,a=self.check([[.2,.2,.5],[.8,.2,.5],[.2,.8,.5]])
        self.assertEqual(s['retainedFragments'],0);self.assertEqual(s['removedFragments'],1)
    def test_outside(self):
        s,a=self.check([[2,2,.5],[3,2,.5],[2,3,.5]])
        self.assertEqual(s['untouched'],1);self.assertEqual(s['intersecting'],0)
    def test_crosses(self):
        s,a=self.check([[-2,.5,.5],[3,.5,.5],[.5,2,.5]])
        self.assertEqual(s['partiallyClippedFaces'],1);self.assertGreater(s['retainedAreaM2'],0);self.assertGreater(s['removedAreaM2'],0)
    def test_boundary(self):
        s,a=self.check([[.2,.2,0],[.8,.2,0],[.2,.8,0]])
        self.assertEqual(s['removedFragments'],0);self.assertEqual(s['retainedFragments'],1)
    def test_large_enclosing_triangle(self):
        s,a=self.check([[-10,-10,.5],[20,-10,.5],[-10,20,.5]])
        self.assertAlmostEqual(s['removedAreaM2'],1.0)
    def test_other_floor(self):
        s,a=self.check([[.2,.2,5.5],[.8,.2,5.5],[.2,.8,5.5]])
        self.assertEqual(s['untouched'],1)
if __name__=='__main__':unittest.main()

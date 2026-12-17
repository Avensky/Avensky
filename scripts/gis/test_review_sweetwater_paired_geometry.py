import unittest
import numpy as np
from review_sweetwater_paired_geometry import *
class PairedGeometryTests(unittest.TestCase):
    def test_reflection_involution_and_mirror_stays_diagnostic(self):
        a=Reflection((0.,0.),(0.,1.))
        p=np.array([[-4.,2.],[-8.,-3.]])
        q=a.points(p)
        np.testing.assert_allclose(q,[[4,2],[8,-3]])
        np.testing.assert_allclose(a.points(q),p)
        result=mirror_review(a,p,q[::-1])
        self.assertEqual(result['mirroredUpperToLowerMaxM'],0)
        self.assertTrue(result['sourcePlanUnchanged'])
    def test_independent_crowns_on_same_plan(self):
        axis=Reflection((0.,0.),(0.,1.))
        p=np.array([[-10.,0.],[10.,0.],[-14.,0.],[14.,0.],[0.,0.]])
        fill,masks=paired_mounds(p,np.zeros(5),axis,(-10.,0.),(5.,3.),(7.,9.),np.ones(5,bool))
        self.assertEqual(fill[0][0],7);self.assertEqual(fill[1][1],9)
        self.assertEqual(fill[0][1],0);self.assertEqual(fill[1][0],0)
        self.assertAlmostEqual(fill[0][2]/7,fill[1][3]/9)
        self.assertFalse(masks[0][4] or masks[1][4])
    def test_protected_and_native_terrain_preserved(self):
        axis=Reflection((0.,0.),(0.,1.))
        p=np.array([[-10.,0.],[10.,0.],[-11.,0.]])
        h=np.array([2.,10.,0.]);out,_=paired_mounds(p,h,axis,(-10,0),(5,3),(6,7),[False,True,True])
        self.assertEqual(out[0][0],2);self.assertEqual(out[1][1],10)
    def test_independent_vertical_profiles_clear_and_fail(self):
        a=[[-10,0],[0,0],[10,0]];b=[[0,-10],[0,0],[0,10]]
        m=crossing_screen(a,[12,12,12],b,[5,5,5],4,4,.7,5)
        self.assertTrue(m['screenPassed']);self.assertAlmostEqual(m['minModeledHeadroomM'],6.3)
        m=crossing_screen(a,[8,8,8],b,[5,5,5],4,4,.7,5)
        self.assertFalse(m['screenPassed'])
    def test_expected_crossing_does_not_silently_disappear(self):
        with self.assertRaises(ValueError):crossing_screen([[0,0],[0,1]],[9,9],[[50,0],[50,1]],[2,2],2,2,.7,5)
if __name__=='__main__':unittest.main()

import unittest
import numpy as np
from review_sweetwater_exits import normalized_profile, assert_join, demo_profiles

class ExitTests(unittest.TestCase):
    def test_quintic_boundary_values_grade_curvature(self):
        h,d,dd=normalized_profile([0,60],60,1,.2,-.005,0,.0001,0)
        np.testing.assert_allclose(h,[1,.2],atol=1e-12)
        np.testing.assert_allclose(d,[-.005,0],atol=1e-12)
        np.testing.assert_allclose(dd,[.0001,0],atol=1e-12)
    def test_reject_invalid_profile_domain(self):
        for s,L in [([0],0),([-1],100),([101],100)]:
            with self.assertRaises(ValueError):normalized_profile(s,L,1,0)
    def test_join_nodes_and_relative_levels(self):
        a=(np.array([[0,0],[1,0]]),(10,1),(11,1))
        b=(np.array([[1,0],[2,0]]),(11,1),(12,1))
        assert_join(a,b)
        with self.assertRaises(ValueError):assert_join(a,(b[0],(11,2),b[2]))
        with self.assertRaises(ValueError):assert_join(a,(b[0],(12,1),b[2]))
        with self.assertRaises(ValueError):assert_join(a,(np.array([[1.1,0],[2,0]]),b[1],b[2]))
    def test_profile_demo_joins_smooth_and_ramp_monotone(self):
        lengths={'wb_common':124.27,'wb_to_i5s':87.85,'wb_to_e_st':69.27,'i5s_to_e_st':93.43,'e_st_shared':58.19,'i5s_through':111.64,'i5s_after_merge':36.79}
        fits={k:{'fit':np.column_stack([np.linspace(0,L,200),np.zeros(200)]).tolist()} for k,L in lengths.items()}
        p=demo_profiles(fits)
        for a,b in [('wb_common','wb_to_i5s'),('wb_common','wb_to_e_st'),('wb_to_e_st','e_st_shared'),('i5s_to_e_st','e_st_shared')]:
            for col in ('relativeHeight','dUds','d2Uds2'):
                self.assertAlmostEqual(p[a][col][-1],p[b][col][0],places=12)
        for a in ('wb_common','wb_to_i5s','wb_to_e_st'):
            self.assertTrue((np.diff(p[a]['relativeHeight'])<=1e-12).all())
        self.assertAlmostEqual(p['wb_to_i5s']['relativeHeight'][-1],p['i5s_after_merge']['relativeHeight'][0])
        self.assertAlmostEqual(p['wb_to_i5s']['dUds'][-1],0.)
        self.assertAlmostEqual(p['wb_to_i5s']['d2Uds2'][-1],0.)

if __name__=='__main__':unittest.main()

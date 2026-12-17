import unittest
import numpy as np
import shapely
from shapely.geometry import Point,box
from review_sweetwater_earthwork import protected_grid_vertices
from review_sweetwater_graded_approaches import (fit_graded_approaches,open_bridge_zone,
  rounded_grade,classify_land_finish,NATIVE,PLANTED,RIPRAP,CONCRETE,SLOPE)

def road(x,span=(25,45)):
    # North to south, with a bridge between stations 25 and 45.
    y=np.arange(35.,-36.,-1.)
    p=np.column_stack([np.full(len(y),x),y])
    s=np.arange(len(y),dtype=float)
    return {'p':p,'z':np.full(len(y),8.),'s':s,'leftM':5.1816,
            'rightM':6.7056,'bridgeRanges':[span]}

class GradedApproachTests(unittest.TestCase):
    def test_gap_between_bridges_and_under_each_deck(self):
        r=[road(-12),road(12)]
        g=open_bridge_zone(r)
        for p in [(-12,0),(0,0),(12,0),(0,7)]:self.assertTrue(g.covers(Point(*p)))
        for p in [(-12,25),(12,-25)]:self.assertFalse(g.covers(Point(*p)))
    def test_skewed_approach_not_removed(self):
        r=[road(-12,(25,45)),road(12,(17,42))]
        g=open_bridge_zone(r)
        self.assertFalse(g.covers(Point(-12,15)))
        self.assertTrue(g.covers(Point(12,15)))
        self.assertTrue(g.covers(Point(0,0)))
    def test_fill_remains_native_in_shared_opening(self):
        x=np.arange(-40,41,dtype=float);y=np.arange(-35,36,dtype=float)
        roads=[road(-12),road(12)]
        base=np.full(len(x)*len(y),.5);protected=box(-40,-2,40,2)
        h,m,g=fit_graded_approaches(x,y,base,roads,protected)
        safe,_=protected_grid_vertices(x,y,g.union(protected))
        self.assertTrue(np.allclose(h[~safe],base[~safe]))
        self.assertEqual(m['openingVertexFillCount'],0)
        self.assertEqual(m['protectedVertexFillCount'],0)
        for xx,yy in [(-12,25),(12,25),(-12,-25),(12,-25)]:
            j=np.where(y==yy)[0][0]*len(x)+np.where(x==xx)[0][0]
            self.assertGreater(h[j],7.5)
    def test_grade_is_rounded_and_nominally_bounded(self):
        t=np.linspace(0,1,10001);u=rounded_grade(t);length=SLOPE/(1-.16)
        derivative=np.diff(u)/np.diff(t)/length
        self.assertAlmostEqual(u[0],0);self.assertAlmostEqual(u[-1],1)
        self.assertLessEqual(derivative.max(),1/SLOPE+1e-8)
        self.assertLess(derivative[0],1e-5);self.assertLess(derivative[-1],1e-5)
    def test_material_policy_preserves_protected_corridors(self):
        classes=classify_land_finish([4,4,4,4,0,4],[.1,.4,.4,.4,.3,.4],
                    [1,1,0,1,1,1],[1,1,1,1,1,0],[1,1,1,0,1,1],[0,0,1,1,1,1])
        self.assertEqual(classes.tolist(),[PLANTED,RIPRAP,NATIVE,CONCRETE,NATIVE,NATIVE])
if __name__=='__main__':unittest.main()

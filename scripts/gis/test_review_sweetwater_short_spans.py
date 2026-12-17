import unittest
import numpy as np
from shapely.geometry import box,Polygon
from review_sweetwater_short_spans import section,road_footprint,intervals,overlap_test,LANE,LEFT,RIGHT,BIKE_HEADROOM,SLOPE
from review_sweetwater_earthwork import protected_grid_vertices,fit_earthwork
class SupportFitTests(unittest.TestCase):
    def test_actual_cross_section(self):
        p=np.array([[0.,10.],[0.,0.]])
        poly,l,r=road_footprint(p)
        self.assertAlmostEqual(poly.bounds[2]-poly.bounds[0],section()['fullPavedM'])
        self.assertAlmostEqual(l[0,0],LANE+LEFT)
        self.assertAlmostEqual(r[0,0],-(LANE+RIGHT))
        self.assertAlmostEqual(BIKE_HEADROOM,3.048)
    def test_local_reference_does_not_hide_original_overlap(self):
        ref={'a':np.array([[0,10],[0,0]]),'b':np.array([[5,10],[5,0]])}
        empty=Polygon()
        _,_,old=overlap_test(ref,1,np.zeros(2),empty,empty)
        _,_,new=overlap_test(ref,3,np.zeros(2),empty,empty)
        self.assertGreater(old['pavementOverlapM2'],0)
        self.assertAlmostEqual(new['pavementOverlapM2'],0)
        self.assertGreater(new['pavementGapM'],.75)
    def test_bridge_intervals_and_padding(self):
        s=np.arange(100.)
        flags=(s>=40)&(s<=43)|(s>=47)&(s<=50)
        spans=intervals(flags,s,extra=2,merge_gap=7)
        self.assertEqual(spans,[[38.,52.]])
        self.assertLess(spans[0][1]-spans[0][0],s[-1]/2)
    def test_full_grid_stencil(self):
        xs=ys=np.arange(0,5.)
        mask=box(1.25,1.25,1.75,1.75)
        safe,blocked=protected_grid_vertices(xs,ys,mask)
        self.assertEqual(blocked.sum(),1)
        self.assertFalse(safe.reshape(5,5)[1:3,1:3].any())
    def test_smoothed_fill_does_not_cross_obstacle(self):
        xs=np.arange(-20.,21.);ys=np.arange(-20.,21.)
        p=np.column_stack([np.zeros(41),ys[::-1]]);s=np.arange(41.)
        r={'p':p.tolist(),'z':np.full(41,7.).tolist(),'s':s.tolist(),'leftM':5.1816,'rightM':6.7056,'bridgeRanges':[[15,25]]}
        protected=box(-21,-3,21,3)
        new,m=fit_earthwork(xs,ys,np.zeros(len(xs)*len(ys)),[r],protected)
        safe,_=protected_grid_vertices(xs,ys,protected)
        self.assertTrue((new[~safe]==0).all());self.assertGreater(m['raisedVertices'],0)
        self.assertEqual(m['protectedVertexFillCount'],0)
        self.assertAlmostEqual(m['maxFreeSideSlopeGradient'],1/SLOPE)
if __name__=='__main__':unittest.main()

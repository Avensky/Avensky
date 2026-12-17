import unittest
import numpy as np
from shapely import box
from shapely.geometry import Polygon
from review_sweetwater_support import toe_distance, classify_footprint, ground_mesh

class FlatGround:
    def sample(self,p):
        return np.full(len(p),6.),np.full(len(p),6.)

class SupportTests(unittest.TestCase):
    def toe(self,deck,ground=0.,**kw):
        return toe_distance(lambda p: np.full(len(p),ground),np.array([0.,0.]),np.array([1.,0.]),deck,5.5,1,**kw)
    def test_side_slope_toe(self):
        distance,why=self.toe(4.)
        self.assertEqual(why,'toe'); self.assertAlmostEqual(distance,13.5)
    def test_guard_deck_cut_unknown_and_toe(self):
        self.assertEqual(self.toe(None)[1],'deck-height-required')
        self.assertEqual(self.toe(0.,1.)[1],'cut-or-retaining-wall-review')
        self.assertEqual(self.toe(0.,float('nan'))[1],'unknown-ground')
        self.assertEqual(self.toe(50.)[1],'toe-outside-search')
        self.assertEqual(self.toe(0.),(5.5,'at-grade'))
    def test_foot_not_centerline(self):
        empty=Polygon()
        f=box(0,-8,10,8)
        # Road centerline is y=0; off-center bank and bike still block.
        reasons=classify_footprint(f,empty,empty,box(1,6,3,7),box(5,-7,6,-6),empty,True)
        self.assertEqual(reasons,['bank-trail-reserve','mapped-bike'])
    def test_water_and_other_road(self):
        empty=Polygon()
        f=box(0,0,10,10)
        self.assertEqual(classify_footprint(f,box(8,8,9,9),empty,empty,empty,box(2,2,3,3),False),
                         ['water','other-road','unknown-or-low-ground'])
    def test_mesh_holes_and_normals(self):
        water=box(3,3,4,4); wet=box(14,14,15,15)
        v,f,stats,*_=ground_mesh(FlatGround(),box(0,0,20,20),water,wet)
        self.assertEqual(len(f),stats['clearCells']*2)
        self.assertGreater(len(f),0);self.assertLess(stats['clearCells'],stats['totalCells'])
        normals=np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]])
        self.assertTrue((normals[:,1]>0).all())
        for tri in f:
            q=Polygon(v[tri][:,[0,2]])
            self.assertFalse(q.intersects(water.buffer(1.25)))
            self.assertFalse(q.intersects(wet.buffer(1.25)))

if __name__=='__main__':unittest.main()

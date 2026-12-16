import importlib.util
from pathlib import Path
import unittest
import numpy as np
from types import SimpleNamespace

spec=importlib.util.spec_from_file_location("seams",Path(__file__).with_name("review-coastal-terrain-seams.py"))
s=importlib.util.module_from_spec(spec)
spec.loader.exec_module(s)


def mask():
    return s.Mask({"domain":[0,0,12,12],"bands":[
        {"z0":0,"z1":6,"spans":[[0,2,0,4,"water"],[2,12,4,12,"land"]]},
        {"z0":6,"z1":12,"spans":[[0,4,0,2,"water"],[4,12,2,12,"land"]]}],
        "horizontalEdges":[],"bayLabels":[],"wetlands":[]})


class Ground:
    def screen(self,box):
        return "held" if box[0]==2 and box[1]==0 else None
    def height(self,p):
        return p[0]/8+p[1]/16


class Tests(unittest.TestCase):
    def test_entire_box_and_cross_band(self):
        m=mask()
        self.assertTrue(m.land((5,1,7,11)))
        self.assertFalse(m.land((3,1,7,11)))
        self.assertFalse(m.land((4,6,7,7))) # boundary touch
        self.assertFalse(m.land((5,-1,6,5)))

    def test_intersection_not_just_corners(self):
        item={"bounds":[3,3,7,7],"rings":[[(3,3),(7,3),(7,7),(3,7),(3,3)],
                                               [(4,4),(6,4),(6,6),(4,6),(4,4)]]}
        self.assertTrue(s.polygon_hits_box(item,(2,2,8,8))) # polygon wholly contained
        self.assertFalse(s.polygon_hits_box(item,(4.2,4.2,5.8,5.8))) # hole
        self.assertTrue(s.polygon_hits_box(item,(4,4,5,5))) # boundary touch
        self.assertTrue(s.polygon_hits_box(item,(2,4.9,8,5.1))) # edges crossing
        for x in range(11):
            for z in range(11):
                box=(x/2,z/2,x/2+.4,z/2+.4)
                self.assertEqual(s.PreparedPolygon(item).hits(box),s.polygon_hits_box(item,box))

    def test_no_bridge_over_held_cell_and_independent_seams(self):
        tiles={(0,0):s.tile(Ground(),0,0,4,2),(1,0):s.tile(Ground(),1,0,4,2)}
        v,f,c,h=tiles[(0,0)]
        self.assertEqual((len(c),len(f),h["held"]),(3,6,1))
        self.assertNotIn((1,0),c)
        self.assertEqual(s.shared_seams(tiles,2),{"joinedCellEdges":1,"heldCellEdges":1,"maxYDeltaGameM":0.})
        tiles[(1,0)][0][(2,1)]+=1
        with self.assertRaises(ValueError):
            s.shared_seams(tiles,2)

    def test_vertical_seam(self):
        tiles={(0,0):s.tile(Ground(),0,0,4,2),(0,1):s.tile(Ground(),0,1,4,2)}
        self.assertEqual(s.shared_seams(tiles,2)["joinedCellEdges"],2)

    def test_mask_land_boundary_and_wetland(self):
        m=mask()
        m.wetlands=[s.PreparedPolygon({"bounds":[6,3,8,5],"rings":[[(6,3),(8,3),(8,5),(6,5),(6,3)]]})]
        self.assertEqual(m.reason((5,4,9,4)),"wetland-reference")
        self.assertEqual(m.reason((2,4,3,5)),"coast-or-outside")
        self.assertIsNone(m.reason((9,8,10,9)))

    def test_dem_stencil_and_local_msl(self):
        t=SimpleNamespace(geometry=[0,1,0,10,0,-1],values=np.full((10,10),5.),
                          valid=np.full((10,10),True),mhw=1.388,msl=.765,
                          sample=lambda p:(5.,None))
        f=SimpleNamespace(factor=(1,-1),unproject=lambda p:(p[0],10-p[1]))
        m=SimpleNamespace(reason=lambda box:None)
        g=s.Ground(t,f,m)
        self.assertIsNone(g.screen((2,2,5,5)))
        self.assertAlmostEqual(g.height((3,3)),(5-.765)*.125)
        t.values[3,3]=1.2
        self.assertEqual(g.screen((2,2,5,5)),"below-local-high-water")
        t.valid[3,3]=False
        self.assertEqual(g.screen((2,2,5,5)),"invalid-dem")
        self.assertEqual(g.screen((0,0,1,1)),"outside-dem")

    def test_outside_horizontal_source_edge(self):
        m=mask()
        m.horizontal=[(6,8,5)]
        self.assertFalse(m.land((6,4,7,6)))

if __name__=="__main__":
    unittest.main()

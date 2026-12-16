import importlib.util
from pathlib import Path
from types import SimpleNamespace
import unittest
import json
import numpy as np

spec=importlib.util.spec_from_file_location("envelope",Path(__file__).with_name("review-strand-width-envelope.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
parent=m.parent_module()


def box(x0,z0,x1,z1,holes=()):
    ring=[[x0,z0],[x1,z0],[x1,z1],[x0,z1],[x0,z0]]
    return {"bounds":[x0,z0,x1,z1],"rings":[ring,*holes]}


class Tests(unittest.TestCase):
    def test_distances_cross_parallel_touch_degenerate(self):
        a=np.asarray([0.,0.]); b=np.asarray([2.,0.])
        c=np.asarray([[1.,-2.],[1.,3.],[2.,0.],[3.,0.],[1.,2.],[.5,0.]])
        d=np.asarray([[1.,2.],[3.,3.],[2.,3.],[4.,0.],[1.,2.],[1.5,0.]])
        np.testing.assert_allclose(m.segment_distance(a,b,c,d),[0,3,0,1,2,0])

    def test_small_interior_wetland_not_missed(self):
        item=box(4.5,1.25,5.5,1.75)
        reserve=m.Reserved([item],[parent.PreparedPolygon(item)],10.)
        self.assertAlmostEqual(reserve.distance(np.asarray([0.,0.]),np.asarray([10.,0.])),1.25)
        self.assertEqual(reserve.distance(np.asarray([0.,1.5]),np.asarray([10.,1.5])),0)
        self.assertEqual(reserve.distance(np.asarray([5.,1.5]),np.asarray([5.1,1.5])),0)

    def test_hole_center_allowed_but_touch_holds(self):
        item=box(0,0,20,20,holes=([[5,5],[15,5],[15,15],[5,15],[5,5]],))
        reserve=m.Reserved([item],[parent.PreparedPolygon(item)],20.)
        self.assertAlmostEqual(reserve.distance(np.asarray([8.,10.]),np.asarray([12.,10.])),3.)
        self.assertEqual(reserve.distance(np.asarray([5.,10.]),np.asarray([10.,10.])),0.)

    def test_edge_cache_pad_covers_long_edge_and_tiles(self):
        edges=[[(20.,-100.),(20.,100.)],[(80.,80.),(90.,90.)]]
        index=m.Boundaries(edges,6.)
        self.assertAlmostEqual(index.distance(np.asarray([23.,31.9]),np.asarray([23.,32.1])),3.)
        self.assertEqual(index.distance(np.asarray([40.,30.]),np.asarray([40.,33.])),6.)

    def test_split_retains_bends_and_tail(self):
        path=[[0,0],[1,0],[1,0],[1,2],[1.5,2]]
        rows=list(m.pieces(path,2.))
        self.assertEqual([r[0] for r in rows],[0,0,1,1])
        self.assertAlmostEqual(sum(r[2]-r[1] for r in rows),3.5)
        np.testing.assert_allclose(rows[0][4],[1,0])
        np.testing.assert_allclose(rows[-1][4],[1.5,2])

    def test_reason_categories_overlap_and_touch(self):
        got=m.classify((6.,7.,7.),1.,None)
        self.assertEqual(got,{"coast-raw","bay-reference","wetland-reference"})
        self.assertEqual(m.classify((6.5,20.,20.),1.,"invalid-dem"),{"coast-margin-only","invalid-dem"})
        self.assertEqual(m.classify((8.,8.,8.),1.,None),set())

    def test_groups_cover_clear_and_held_contiguous(self):
        rows=[{"start":0.,"end":2.,"reasons":[]},
              {"start":2.,"end":4.,"reasons":["wetland"]},
              {"start":4.,"end":5.,"reasons":["coast"]}]
        result=m.groups(rows)
        self.assertEqual(len(result),2)
        self.assertEqual(result[1]["end"],5.)
        self.assertEqual(result[1]["reasons"],["coast","wetland"])
        bad=rows[:2]+[{"start":4.1,"end":5.,"reasons":["coast"]}]
        with self.assertRaises(ValueError):
            m.groups(bad)
        with self.assertRaises(ValueError):
            m.groups([rows[0],{"start":2.1,"end":3.,"reasons":["coast"]}])

    def test_dem_rectangle_entire_stencil(self):
        t=SimpleNamespace(geometry=[0,1,0,20,0,-1],values=np.full((20,20),10.),
                          valid=np.full((20,20),True),mhw=1.)
        f=SimpleNamespace(unproject=lambda p:(p[0],20-p[1]))
        a,b=np.array([5.,5.]),np.array([8.,5.])
        self.assertIsNone(m.dem_reason(t,f,a,b,2.))
        t.values[5,6]=0.
        self.assertEqual(m.dem_reason(t,f,a,b,2.),"below-local-high-water")
        t.valid[5,6]=False
        self.assertEqual(m.dem_reason(t,f,a,b,2.),"invalid-dem")

    def test_full_audit_hold_small_wetland_and_no_false_join(self):
        coast={"domain":[0,0,100,100],"horizontalEdges":[],"bayLabels":[],
               "wetlands":[box(14.5,45.,15.5,46.)],"bands":[
                   {"z0":0,"z1":100,"spans":[[0,100,0,100,"land"]]}]}
        mask=parent.Mask(coast)
        t=SimpleNamespace(geometry=[0,1,0,100,0,-1],values=np.full((100,100),5.),
                          valid=np.full((100,100),True),mhw=1.)
        f=SimpleNamespace(factor=[1.,-1.],unproject=lambda p:(p[0],100-p[1]))
        summary,rows,runs,_=m.audit([[10.,38.],[30.,38.]],coast,t,f,mask,2.)
        json.dumps(summary,allow_nan=False)
        json.dumps(rows,allow_nan=False)
        self.assertEqual(summary["sourceLengthGameM"],20.)
        self.assertGreater(summary["heldBins"],0)
        self.assertGreater(summary["clearGroundBins"],0)
        self.assertEqual(summary["reasonBins"],{"wetland-reference":summary["heldBins"]})
        self.assertEqual(sum(r["end"]-r["start"] for r in runs),20.)

    def test_coast_internal_edges_not_artificial_horizontal_band_boundaries(self):
        coast={"domain":[0,0,10,10],"horizontalEdges":[],
               "bands":[{"z0":0,"z1":5,"spans":[[0,2,0,2,"water"],[2,10,2,10,"land"]]},
                        {"z0":5,"z1":10,"spans":[[0,2,0,2,"water"],[2,10,2,10,"land"]]}]}
        index=m.Boundaries(m.coast_edges(coast),20.)
        self.assertAlmostEqual(index.distance(np.array([5.,4.]),np.array([5.,6.])),3.)

if __name__=="__main__":
    unittest.main()

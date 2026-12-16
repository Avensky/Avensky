import importlib.util
from pathlib import Path
import unittest
import numpy as np

spec=importlib.util.spec_from_file_location("mixed_review",Path(__file__).with_name("review-coastal-mixed-terrain.py"))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)


class Surface:
    def __init__(self,hold=None):self.hold=hold
    def reasons(self,box):return ["held-source"] if self.hold and self.hold(box) else []
    def height(self,p):return float(.001*p[0]**2+.01*p[1]**2)


def cfg():
    return {"tileSize":32,"tiles":[{"area":"test","index":[0,0],"step":4},
                                   {"area":"test","index":[1,0],"step":2}]}


class Tests(unittest.TestCase):
    def test_mixed_grid_exact_seams_and_naive_interpolation_error(self):
        ts,receipt,_=m.build(Surface(),cfg())
        self.assertEqual(receipt["mixedJoined"],16)
        self.assertEqual(receipt["maxExactSeamDeltaGameM"],0.)
        self.assertEqual(receipt["naiveMidpointCount"],8)
        self.assertAlmostEqual(receipt["naiveMidpointMaxErrorGameM"],.04)
        self.assertEqual(m.metrics(list(ts.values()))["eligibleAreaGameM2"],2048)
        # Fine seam midpoint independently evaluated and included in coarse fan.
        self.assertEqual(ts[(0,0)]["vertices"][(32,2)],ts[(1,0)]["vertices"][(32,2)])

    def test_held_fine_cell_is_not_bridged(self):
        ts,receipt,_=m.build(Surface(lambda box: box[:2]==(32,0)),cfg())
        self.assertEqual(receipt["mixedJoined"],15)
        self.assertEqual(receipt["held"],1)
        self.assertEqual(receipt["oneSided"],1)
        self.assertNotIn((32,0),ts[(1,0)]["cells"])
        self.assertEqual(m.metrics(list(ts.values()))["heldAreaGameM2"],4)

    def test_coarse_hold_removes_both_half_edges(self):
        ts,receipt,_=m.build(Surface(lambda box: box[:2]==(28,0)),cfg())
        self.assertEqual(receipt["mixedJoined"],14)
        self.assertEqual(receipt["held"],2)
        self.assertEqual(receipt["oneSided"],2)
        self.assertEqual(m.metrics(list(ts.values()))["heldAreaGameM2"],16)

    def test_mismatch_or_missing_boundary_edge_fails(self):
        ts,_,_=m.build(Surface(),cfg())
        ts[(0,0)]["vertices"][(32,2)]+=.01
        with self.assertRaises(ValueError):m.seams(ts)
        ts,_,_=m.build(Surface(),cfg())
        del ts[(0,0)]["edges"][m.edge_key((32,0),(32,2))]
        with self.assertRaises(ValueError):m.seams(ts)

    def test_corner_fan_covers_exact_area(self):
        tris=m.piece_triangles(0,0,4,[True,True,False,False])
        self.assertEqual(len(tris),6)
        self.assertAlmostEqual(sum(m.triangle_area(t) for t in tris),16.)
        self.assertTrue(all(m.triangle_area(t)>0 for t in tris))

    def test_source_reserve_interior_touch_and_per_edge_margin(self):
        a=np.array([[.2,.2],[8.,0.],[9.,9.]])
        b=np.array([[.4,.4],[8.,2.],[11.,11.]])
        r=m.LineReserve(a,b,[0.,1.,0.])
        self.assertTrue(r.hits((0.,0.,1.,1.)))
        self.assertTrue(r.hits((6.,0.,7.,1.))) # exact padded touch
        self.assertFalse(r.hits((5.,0.,6.,1.)))
        self.assertFalse(r.hits((1.,1.,2.,2.)))

    def test_window_duplicate_rejected(self):
        q=cfg();q["tiles"].append(q["tiles"][0])
        with self.assertRaises(ValueError):m.A.window_points(q)

    def test_ground_only_control_does_not_emit_transport_held_geometry(self):
        class HeldRoad(Surface):
            def reasons(self,box):return ["road-source-proximity"] if box[0]>=32 else []
        screen=HeldRoad()
        ts,receipt,_=m.build(screen,cfg())
        control=m.ground_only_control(screen,ts)
        self.assertEqual(receipt.get("joined",0),0)
        self.assertEqual(control["groundOnlyMixedSeamHalfEdges"],16)
        self.assertFalse(control["geometryEmitted"])
        self.assertEqual(len(ts[(1,0)]["faces"]),0)

    def test_mesh_readback_geometry_and_corruption(self):
        ts,_,_=m.build(Surface(),cfg())
        mesh=m.mesh_receipt(ts)
        result=m.verify_mesh(mesh,ts)
        self.assertEqual(result["projectedAreaGameM2"],2048)
        mesh["tiles"][0]["faces"][0].reverse()
        with self.assertRaises(ValueError):m.verify_mesh(mesh,ts)

    def test_same_resolution_seam(self):
        q=cfg();q["tiles"][1]["step"]=4
        _,receipt,_=m.build(Surface(),q)
        self.assertEqual(receipt["joined"],8)
        self.assertEqual(receipt["naiveMidpointCount"],0)
        self.assertEqual(receipt["maxExactSeamDeltaGameM"],0.)


if __name__=="__main__":unittest.main()

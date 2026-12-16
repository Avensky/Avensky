"""Synthetic offline checks for the Sweetwater source gate (no provider calls)."""
import importlib.util
from pathlib import Path
from types import SimpleNamespace
import unittest
import numpy as np
from shapely.geometry import LineString, Polygon, box

spec=importlib.util.spec_from_file_location("sweetwater",Path(__file__).with_name("review-sweetwater-geography.py"))
R=importlib.util.module_from_spec(spec)
spec.loader.exec_module(R)


def edge(id,u,v,xy,name="I-5 NB",ramp=False):
    return SimpleNamespace(id=id,u=u,v=v,points=xy,name=name,ramp=ramp)


class HydroTests(unittest.TestCase):
    def hydro(self, primary=(), legacy=(), flow=()):
        layers={"water":[({},g) for g in primary],"legacy-area":[({},g) for g in legacy],
                "legacy-water":[],"flow":[({},g) for g in flow],"legacy-flow":[]}
        return R.Hydro(layers,box(0,0,12,12))

    def test_polygon_holes_and_closed_boundary(self):
        ring=Polygon([(0,0),(12,0),(12,12),(0,12)],holes=[[(2,2),(10,2),(10,10),(2,10)]])
        h=self.hydro(primary=[ring])
        self.assertEqual(h.reasons((4,4,5,5),1),[])
        self.assertIn("hydrographic-polygon-reserve",h.reasons((2,4,3,5),0))

    def test_reference_union_never_fills_gap_or_infers_width(self):
        h=self.hydro(primary=[box(0,0,3,3)],legacy=[box(5,0,8,3)],flow=[LineString([(0,6),(8,6)])])
        self.assertAlmostEqual(h.metrics()["unionAreaGameM2"],18)
        self.assertFalse(h.reasons((3.5,1,4.5,2),0))
        self.assertEqual(h.reasons((2,6,3,7),0),["hydrographic-flowline-reserve"])
        self.assertAlmostEqual(h.road_metrics(LineString([(0,6),(9,6)]))["polygonCenterlineContactGameM"],0.)

    def test_water_holds_previously_clear_terrain(self):
        baseline=SimpleNamespace(reasons=lambda _:[],g=SimpleNamespace(margin=0),height=lambda _:1.)
        reserve=SimpleNamespace(hits=lambda _:False)
        screen=R.Screen(baseline,self.hydro(primary=[box(0,0,1,1)]),reserve,reserve,reserve)
        self.assertEqual(screen.reasons((0,0,2,2)),["hydrographic-polygon-reserve"])
        self.assertEqual(screen.tallies["newHydroHoldOfPriorAllClear"],1)
        tile=R.M.tile(screen,(0,0),2,{(0,0):2})
        self.assertNotIn((0,0),tile["cells"])
        self.assertTrue(tile["faces"])


class SourceTests(unittest.TestCase):
    def test_fresh_direction_level_and_geometry(self):
        e=edge(1,(10,1),(11,2),[(0.,0.),(2.,0.)])
        attrs={"fnode":10,"tnode":11,"f_level":1,"t_level":2,"oneway":"F","segstat":"M","rd20name":"I-5 NB","segclass":"1"}
        row={"props":attrs,"xz":np.array(e.points)}
        self.assertTrue(R.fresh_edge_matches(e,{1:row}))
        attrs["oneway"]="T"
        self.assertFalse(R.fresh_edge_matches(e,{1:row}))
        attrs["oneway"]="F";attrs["t_level"]=3
        self.assertFalse(R.fresh_edge_matches(e,{1:row}))
        attrs["t_level"]=2;row["xz"]+=.001
        self.assertFalse(R.fresh_edge_matches(e,{1:row}))

    def test_no_planar_ramp_join(self):
        a=edge(1,(10,1),(11,1),[(0,0),(2,0)])
        b=edge(2,(12,1),(13,1),[(1,-1),(1,1)])
        c=edge(3,(11,1),(14,1),[(2,0),(3,1)])
        d=edge(4,(11,2),(15,2),[(2,0),(2,-1)])
        metrics=R.crossing_review([a,b,c,d],box(-3,-3,4,4))
        self.assertEqual(metrics["coincidentSameNodeLevelContacts"],1)
        self.assertEqual(metrics["nonJoinPlanCrossings"],3)

    def test_route_must_share_provider_node_and_level(self):
        a=edge(1,(10,1),(11,1),[(0,0),(2,0)])
        b=edge(2,(11,2),(12,2),[(2,0),(3,0)])
        record={"edges":[{"id":e.id,"from":e.u,"to":e.v,"name":e.name} for e in (a,b)]}
        with self.assertRaises(ValueError):R.route_edges(record,{(e.id,e.u,e.v):e for e in (a,b)})

    def test_nominal_plan_straight_and_duplicate(self):
        p,invalid,removed=R.ribbon_plan([(0.,0.),(2.,0.),(2.,0.),(4.,0.)],4)
        self.assertAlmostEqual(p.area,16)
        self.assertEqual(len(invalid),0)
        self.assertEqual(removed,1)

    def test_continuous_plan_splits_unequal_source_endpoints(self):
        a=edge(1,(1,1),(2,1),[(0,0),(1,0)])
        b=edge(2,(2,1),(3,1),[(1.02,0),(2,0)])
        self.assertEqual(len(list(R.continuous_runs([a,b]))),2)

    def test_no_invented_chord_for_near_nodes(self):
        a=edge(1,(1,1),(2,1),[(0,0),(1,0)])
        b=edge(2,(2,1),(3,1),[(1.02,0),(2,0)])
        line=R.centerline_edges([a,b],box(-1,-1,3,3))
        self.assertAlmostEqual(line.length,1.98)
        self.assertEqual(line.geom_type,"MultiLineString")


class DatumTests(unittest.TestCase):
    def test_no_coverage_is_not_zero_or_a_height(self):
        probe={"nad83_2011":[2.,3.]}
        row={"region":"WESTCOAST","s_h_frame":"NAD83_2011","t_h_frame":"IGS14","s_v_frame":"NAVD88",
             "t_v_frame":"MHW","s_v_unit":"m","t_v_unit":"m","s_z":"0","s_x":"2","s_y":"3","t_z":"-999999","uncertainty":""}
        self.assertIsNone(R.datum_result(row,"MHW",probe)["NAVD88RealM"])
        row["t_z"]="-1.379";row["uncertainty"]="0.093"
        self.assertEqual(R.datum_result(row,"MHW",probe)["NAVD88RealM"],1.379)
        row["s_x"]="2.1"
        with self.assertRaises(ValueError):R.datum_result(row,"MHW",probe)


class FetchTests(unittest.TestCase):
    def test_zero_count_is_valid_empty_workunit(self):
        meta={"objectIdField":"OBJECTID","maxRecordCount":250}
        def q(_,args):
            if args.get("returnCountOnly"):return {"count":0}
            if args.get("returnIdsOnly"):return {"objectIds":None}
            raise AssertionError("No page for empty result")
        data,receipt=R.A.fetch_layer("test",meta,{},query=q)
        self.assertEqual(data["features"],[])
        self.assertEqual(receipt["count"],0)

    def test_changed_id_inventory_rejected(self):
        meta={"objectIdField":"OBJECTID","maxRecordCount":250}
        calls=iter([{"count":1},{"objectIds":[1]},{"type":"FeatureCollection","features":[{"properties":{"OBJECTID":1}}]},{"objectIds":[2]}])
        with self.assertRaises(ValueError):R.A.fetch_layer("test",meta,{},query=lambda *_:next(calls))


if __name__=="__main__":
    unittest.main()

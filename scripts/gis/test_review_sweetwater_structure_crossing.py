import importlib.util
from pathlib import Path
from types import SimpleNamespace
import unittest
import numpy as np
from shapely.geometry import LineString, box, mapping

spec=importlib.util.spec_from_file_location("sweetwater_crossing",Path(__file__).with_name("review-sweetwater-structure-crossing.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


class Tests(unittest.TestCase):
    def test_inventory_requires_facility_crossing_and_unique_identity(self):
        layer={"fields":[{"name":k} for k in ("BRIDGE","RTE","NAME","FAC","INTERSEC","LENG","DECKWIDTH")]}
        features=[{"geometry":{"type":"Point","coordinates":[i,i]},"properties":{
            "RTE":"00005","FAC":f,"NAME":n,"INTERSEC":"SWEETWATER RIVER",
            "LENG":"127.4","DECKWIDTH":24.6}} for i,(f,(n,_)) in enumerate(m.FACILITIES.items())]
        self.assertEqual(len(m.choose_inventory({"features":features},layer)),3)
        with self.assertRaises(ValueError):
            m.choose_inventory({"features":features+[features[0]]},layer)
        features[0]["properties"]["INTERSEC"]="OTHER"
        with self.assertRaises(ValueError):
            m.choose_inventory({"features":features},layer)

    def test_exact_bent_reference_no_chord(self):
        groups={("road","a","1"):LineString([(0,0),(0,2),(2,2)]),
                ("road","b","8"):LineString([(3,0),(3,2)])}
        p=np.array([[1.,1.],[0.,1.],[3.,1.]])
        _,a,near,isolated=m.classify_proximity(p,groups)
        np.testing.assert_array_equal(near,[False,True,True])
        np.testing.assert_array_equal(isolated,[False,True,True])
        np.testing.assert_array_equal(a,[0,0,1])

    def test_ambiguous_adjacent_deck_or_ramp_not_assigned(self):
        groups={("road","a","1"):LineString([(0,0),(0,4)]),
                ("bikeway","b","1"):LineString([(.5,0),(.5,4)])}
        _,_,near,isolated=m.classify_proximity(np.array([[0,2],[.25,2]]),groups)
        np.testing.assert_array_equal(near,[True,True])
        np.testing.assert_array_equal(isolated,[False,False])

    def test_no_points_is_not_zero_height(self):
        groups={("road","a","1"):LineString([(0,0),(0,4)]),
                ("road","b","1"):LineString([(2,0),(2,4)])}
        hydro=SimpleNamespace(primary=box(-1,-1,1,1),legacy_marsh=box(0,0,1,1),polygons=box(-1,-1,1,1))
        terrain=SimpleNamespace(sample=lambda ll: (_ for _ in ()).throw(AssertionError("no points")))
        r=m.observation_receipt(np.empty((0,5)),groups,terrain,hydro)
        self.assertEqual(r["count"],0)
        self.assertIsNone(r["NAVD88RealM"])
        self.assertIsNone(r["rasterComparison"]["pointMinusBareEarthNAVD88RealM"])
        self.assertFalse(r["rasterComparison"]["clearanceVerified"])

    def test_point_minus_dem_is_diagnostic_only(self):
        p=np.array([[0,0,10,5,6],[1,0,8,9,10]])
        terrain=SimpleNamespace(sample=lambda ll:(2,None) if ll[0]==5 else (None,None))
        r=m.raster_comparison(p,terrain)
        self.assertEqual(r["validRasterSampleCount"],1)
        self.assertEqual(r["pointMinusBareEarthNAVD88RealM"],[8]*5)
        self.assertEqual(r["scaledDifferenceDiagnosticGameM"],[1]*5)
        self.assertFalse(r["clearanceVerified"])

    def test_hydro_reserves_remain_separate_and_boundary_counted(self):
        groups={("road","a","1"):LineString([(0,0),(0,4)]),
                ("road","b","1"):LineString([(3,0),(3,4)])}
        h=SimpleNamespace(primary=box(0,1,2,3),legacy_marsh=box(3,1,4,3),polygons=box(0,1,4,3))
        t=SimpleNamespace(sample=lambda ll:(0,None))
        p=np.array([[0,1,5,3,4],[0,2,6,3,4],[3,2,8,3,4]])
        r=m.observation_receipt(p,groups,t,h)
        self.assertEqual(r["overAnyHydroPolygon"],3)
        self.assertEqual(r["overPrimaryPolygon"],2)
        self.assertEqual(r["overLegacyMarshPolygon"],1)
        self.assertEqual(r["isolatedNearCenterCount"],3)
        self.assertEqual([g["isolatedNearCenterCount"] for g in r["groups"]],[2,1])
        self.assertEqual([g["overPrimaryPolygon"] for g in r["groups"]],[2,0])

    def test_maintained_roads_and_bike_competitor_kept(self):
        roads=[{"props":{"rd20name":"I-5 NB","segclass":"1","segstat":"M"},"xz":np.array([[0,0],[2,2]])},
               {"props":{"rd20name":"I-5 NB","segclass":"8","segstat":"P"},"xz":np.array([[0,0],[1,1]])}]
        bikes=[{"props":{"road_name":"bike","bike_class":1},"xz":np.array([[0,1],[2,1]])}]
        g=m.nearby_groups(roads,bikes,box(0,0,2,2))
        self.assertEqual(set(g),{("road","I-5 NB","1"),("bikeway","bike","1")})

    def test_mixed_vertical_spread_not_a_deck_fit(self):
        p=np.array([[.01,.01,4],[.02,.03,4.1],[.03,.03,10],[.04,.04,9.9],
                    [.20,.01,4],[.20,.02,4.1],[.20,.03,4.2],[.20,.04,4.1],
                    [.40,.01,1],[.40,.02,20]])
        r=m.vertical_span_cells(p)
        self.assertEqual(r,{"eligibleCells":2,"spanAtLeast2RealMCells":1,"maxSpanRealM":6.0})
        self.assertIsNone(m.vertical_span_cells(np.empty((0,3)))["maxSpanRealM"])

    def test_index_cover_across_two_tiles_not_by_bbox_or_name_only(self):
        def row(name,g):
            return {"properties":{"PRJ_ID":"300307","WU_ID":"301182","WU_NAME":"CA_SanDiegoCo_2_D24","Tile_Name":name},
                    "geometry":mapping(g)}
        d={"crs":{"properties":{"name":"urn:ogc:def:crs:EPSG::6340"}},
           "features":[row("a",box(-100,-100,0,100)),row("b",box(0,-100,100,100))]}
        r=m.index_coverage(d,np.array([[0.,0.]]),["a","b"])
        self.assertTrue(r["all100RealMProbeBoundingSquaresCovered"])
        self.assertFalse(r["actualPointCoverageVerified"])
        d["features"][1]=row("b",box(1,-100,100,100))
        with self.assertRaises(ValueError):
            m.index_coverage(d,np.array([[0.,0.]]),["a","b"])
        d["features"][1]=row("b",box(0,-100,100,100))
        d["crs"]["properties"]["name"]="urn:ogc:def:crs:EPSG::4326"
        with self.assertRaises(ValueError):
            m.index_coverage(d,np.array([[0.,0.]]),["a","b"])

    def test_coverage_cells_require_all_corners_in_one_circle(self):
        c=np.array([[0.,0.],[15.,0.]])
        cells=m.circle_coverage_cells(c)
        self.assertIn((0,0),cells)
        self.assertNotIn((10,0),m.circle_coverage_cells(c[:1]))
        self.assertEqual(cells,m.circle_coverage_cells(np.repeat(c,2,axis=0)))


if __name__=="__main__":
    unittest.main()

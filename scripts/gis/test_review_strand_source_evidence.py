import copy
import importlib.util
from pathlib import Path
from types import SimpleNamespace
import unittest
import numpy as np

spec=importlib.util.spec_from_file_location("source_evidence",Path(__file__).with_name("review-strand-source-evidence.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
frame=SimpleNamespace(project=lambda x:np.asarray(x),unproject=lambda x:np.asarray(x),factor=np.array([1.,1.]))


def line(y,kind="Natural.Mean High Water",acc="8"):
    return {"type":"Feature","geometry":{"type":"LineString","coordinates":[[0,y],[10,y]]},
            "properties":{"DAT_SET_CR":"Synthetic","SOURCE_ID":"test","SRC_DATE":"20200101",
                          "HOR_ACC":acc,"ATTRIBUTE":kind,"SRC_CITA":"test"}}


def datasets(features):
    after={"type":"FeatureCollection","features":copy.deepcopy(features)}
    before=copy.deepcopy(after);before["crs"]={"properties":{"name":"urn:ogc:def:crs:EPSG::4269"}}
    return before,after


def bridge(id_,route="00075",x=2.,z=1.):
    return {"properties":{"OBJECTID":id_,"BRIDGE":f"ID{id_}","RTE":route,"NAME":"test"},
            "geometry":{"type":"Point","coordinates":[x,z]}}


def datum():
    return {"region":"WESTCOAST","s_h_frame":"NAD83_2011","t_h_frame":"IGS14","s_v_frame":"NAVD88",
            "t_v_frame":"MHW","s_v_unit":"m","t_v_unit":"m","s_coor":"geo","t_coor":"geo",
            "s_v_elevation":"height","t_v_elevation":"height","s_x":"-117.2","s_y":"32.6",
            "s_z":"0","t_z":"-1.3","t_x":"-117.20001","t_y":"32.60001","uncertainty":"0.09",
            "s_v_geoid":"geoid18","t_v_geoid":"geoid18","epoch_in":"0","epoch_out":"0"}


class Tests(unittest.TestCase):
    def test_exact_line_proximity_keeps_classes_distinct(self):
        before,after=datasets([line(3),line(7,"Natural.Apparent.Marsh Or Swamp"),
                               line(9,"Man-made.Rip Rap","16")])
        idx,meta=m.build_lines(before,after,frame,15.)
        d,raw,pad,sens,ids=idx.proximity(np.array([1.,0]),np.array([8.,0]),6.,2.)
        self.assertAlmostEqual(d,3.)
        self.assertEqual(raw,{"explicit-mhw"})
        self.assertEqual(pad,{"explicit-mhw","apparent-marsh"})
        self.assertEqual(sens,{"explicit-mhw","apparent-marsh","man-made"})
        self.assertEqual(ids,{0,1,2})
        self.assertEqual(meta["features"],3)

    def test_source_attribute_and_vertex_loss_rejected(self):
        before,after=datasets([line(3)])
        after["features"][0]["properties"]["SRC_DATE"]="changed"
        with self.assertRaises(ValueError):m.build_lines(before,after,frame,15.)
        before,after=datasets([line(3)])
        after["features"][0]["geometry"]["coordinates"].append([12,3])
        with self.assertRaises(ValueError):m.build_lines(before,after,frame,15.)
        before,after=datasets([line(3,acc="0")])
        with self.assertRaises(ValueError):m.build_lines(before,after,frame,15.)

    def test_approximate_mhw_does_not_become_explicit(self):
        self.assertEqual(m.shore_class("Natural.Mean High Water.Approximate"),"approximate-mhw")
        self.assertEqual(m.shore_class("Natural.River Or Stream"),"other")
        self.assertEqual(m.shore_class("Jetty.Bare"),"man-made")

    def test_bridge_only_locator_exact_route_and_duplicate_check(self):
        layer={"geometryType":"esriGeometryPoint","hasZ":False}
        ids={"objectIdFieldName":"OBJECTID","objectIds":[1,2,3]}
        fs={"features":[bridge(1),bridge(2,"00005"),bridge(3,x=90)]}
        over=[(0,np.array([0.,0]),np.array([5.,0]))]
        summary,near=m.bridge_check(layer,{"count":3},ids,ids,fs,over,[{"reasons":["wetland-reference"]}],frame)
        self.assertEqual(summary["sr75RecordsInQuery"],2)
        self.assertEqual(summary["sr75NearReference"],1)
        self.assertFalse(summary["deckElevationAvailable"])
        self.assertEqual(near[0]["inventoryId"],"ID1")
        with self.assertRaises(ValueError):
            m.bridge_check(layer,{"count":3},ids,{**ids,"objectIds":[1,2,2,3]},fs,over,[{"reasons":[]}],frame)
        with self.assertRaises(ValueError):
            m.bridge_check({**layer,"hasZ":True},{"count":3},ids,ids,fs,over,[{"reasons":[]}],frame)

    def test_catalogue_bbox_not_complete_or_deck_evidence(self):
        item={"title":"USGS Lidar Point Cloud CA_SanDiegoCo_D24 test","sourceId":"id",
              "boundingBox":{"minX":1,"maxX":2,"minY":3,"maxY":4},
              "format":"LAZ","sizeInBytes":10,"publicationDate":"2026-09-10",
              "downloadURL":"https://example.invalid/x","vendorMetaUrl":""}
        doc={"items":[item],"errors":[],"total":2,"filteredOut":"one missing download URL"}
        self.assertEqual(len(m.catalog_candidates(doc,(1.5,3.5))),1)
        self.assertEqual(m.catalog_candidates(doc,(3,3.5)),[])
        with self.assertRaises(ValueError):m.catalog_candidates({**doc,"filteredOut":""},(1.5,3.5))

    def test_vdatum_sign_units_and_error_response(self):
        response=datum();xy=(-117.2,32.6)
        self.assertEqual(m.datum_value(response,xy,"MHW")["heightNAVD88M"],1.3)
        for change in ({"errorCode":412},{"t_h_frame":"NAD83_2011"},{"s_z":"1"},
                       {"s_x":"-117.1"},{"uncertainty":"nan"},{"t_z":"inf"},{"t_v_unit":"ft"}):
            with self.assertRaises(ValueError):m.datum_value({**response,**change},xy,"MHW")

    def test_station_without_navd88_is_relative_only(self):
        d={"units":"meters","epoch":"1983-2001","datums":[{"name":"MHW","value":2.0},{"name":"MSL","value":1.4}]}
        got=m.tide_compare({"id":"test"},d)
        self.assertIsNone(got["mhwNAVD88M"])
        self.assertAlmostEqual(got["relativeMhwMinusMslM"],.6)
        d["datums"].append({"name":"NAVD88","value":.7})
        with self.assertRaises(ValueError):m.tide_compare({"id":"test"},d)
        d["OrthometricDatum"]="NAVD88"
        self.assertAlmostEqual(m.tide_compare({"id":"test"},d)["mslNAVD88M"],.7)

    def test_policy_comparison_keeps_disagreement_and_fractional_tail(self):
        rows=[{"start":0,"end":2,"reasons":["coast-raw"],"cuspRaw":[],
               "cuspPadded":[],"cuspAccuracySensitivity":[],"wetlandRaw":[],"wetlandPadded":[]},
              {"start":2,"end":2.5,"reasons":[],"cuspRaw":["explicit-mhw"],
               "cuspPadded":["explicit-mhw"],"cuspAccuracySensitivity":["explicit-mhw"],
               "wetlandRaw":[],"wetlandPadded":[]}]
        s=m.group_summary(rows)
        self.assertEqual(s["priorRawCoastWithoutCuspRaw"]["lengthGameM"],2)
        self.assertEqual(s["cuspRawWithoutPriorRawCoast"]["lengthGameM"],.5)
        self.assertEqual(s["total"]["lengthGameM"],2.5)


if __name__=="__main__":
    unittest.main()

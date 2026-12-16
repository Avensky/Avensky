import importlib.util
from pathlib import Path
from types import SimpleNamespace
import unittest

import numpy as np

spec=importlib.util.spec_from_file_location(
    "east_dem",Path(__file__).with_name("review-sweetwater-eastern-dem.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


def raster(values,geometry,valid=None):
    v=np.array(values,dtype=np.float32)
    return SimpleNamespace(values=v,geometry=geometry,valid=np.isfinite(v) if valid is None else np.asarray(valid))


class Tests(unittest.TestCase):
    def setUp(self):
        self.frame=SimpleNamespace(project=lambda ll:np.asarray(ll),unproject=lambda xz:np.asarray(xz))

    def test_grid_plan_uses_integer_original_cells(self):
        plan=m.F.grid_plan([0,1,0,300,0,-1],[300,300],
                          {"studyXZ":[250,100,350,200]},self.frame)
        self.assertEqual(plan["originalGridCellBounds"],[172,98,352,202])
        self.assertEqual(plan["size"],[180,104])
        self.assertEqual(plan["bbox"],[172,98,352,202])
        for bad in ({"studyXZ":[250,100,290,200]},{"studyXZ":[250,-1,350,200]}):
            with self.assertRaises(ValueError):
                m.F.grid_plan([0,1,0,300,0,-1],[300,300],bad,self.frame)

    def test_actual_header_alignment_rejects_half_pixel_or_rescale(self):
        old=raster(np.zeros((4,5)),[0,1,0,4,0,-1])
        plan={"originalGridCellBounds":[3,1,7,4]}
        new=raster(np.zeros((3,4)),[3,1,0,3,0,-1])
        self.assertEqual(m.alignment(old,new,plan)["maxAbsoluteCornerDriftPixels"],0)
        for geometry in ([3.5,1,0,3,0,-1],[3,1.01,0,3,0,-1],[3,1,.01,3,0,-1]):
            new.geometry=geometry
            with self.assertRaises(ValueError):
                m.alignment(old,new,plan)

    def test_exact_source_overlap_and_distinct_center_step(self):
        old=raster([[1,2,3,4],[4,5,6,7],[7,8,9,10]],[0,1,0,3,0,-1])
        new=raster([[3,4,6,8],[6,7,9,11],[9,10,12,14]],[2,1,0,3,0,-1])
        plan={"originalGridCellBounds":[2,0,6,3]}
        q=m.overlap_evidence(old,new,plan)
        self.assertTrue(q["strictSourceOverlapGatePassed"])
        self.assertEqual(q["overlapPixels"]["exactNumericEqual"],6)
        self.assertEqual(q["priorEasternmostColumn"]["exactNumericEqual"],3)
        self.assertEqual(q["adjacentValidStepPairs"],3)
        self.assertEqual(q["newRasterAdjacentPixelCenterStepsAcrossOldExtentNAVD88RealM"],[2]*5)
        self.assertFalse(q["terrainMeshSeamVerified"])

    def test_height_disagreement_cannot_be_hidden_by_stencil_average(self):
        old=raster([[1,2,3,4],[4,5,6,7],[7,8,9,10]],[0,1,0,3,0,-1])
        new=raster([[4,3,6,8],[5,8,9,11],[9,10,12,14]],[2,1,0,3,0,-1])
        result=m.overlap_evidence(old,new,{"originalGridCellBounds":[2,0,6,3]})
        self.assertFalse(result["strictSourceOverlapGatePassed"])
        self.assertEqual(result["overlapPixels"]["absoluteDifferenceRealM"][-1],1)
        self.assertEqual(result["commonBilinearStencils"]["0.5/0.5"]["newMinusOldNAVD88RealM"][2],0)

    def test_one_float32_step_not_promoted_to_exact_edge_or_overlap(self):
        old=raster([[1,2,3,4],[4,5,6,7],[7,8,9,10]],[0,1,0,3,0,-1])
        new=raster([[2,3,4,6],[5,6,7,9],[8,9,10,12]],[1,1,0,3,0,-1])
        new.values[0,0]=np.nextafter(np.float32(2),np.float32(3))
        q=m.overlap_evidence(old,new,{"originalGridCellBounds":[1,0,5,3]})
        self.assertEqual(q["changedOverlapPixelEvidence"],
                         {"differentValidPixels":1,"oneFloat32RepresentableStep":1,
                          "minDistanceToPriorEastColumnPixels":2,"maxDistanceToPriorEastColumnPixels":2})
        self.assertTrue(q["priorEasternmostTwoColumns"]["strictAllValidExactSourceParity"])
        self.assertTrue(all(v["strictAllValidExactSourceParity"] for v in
                            q["priorEasternmostCommonBilinearStencils"].values()))
        self.assertFalse(q["strictSourceOverlapGatePassed"])

    def test_invalid_data_and_empty_overlap_held(self):
        a=np.array([1,2,np.nan]);b=np.array([1,np.nan,np.nan])
        q=m.delta_metrics(a,b,np.isfinite(a),np.isfinite(b))
        self.assertEqual(q["oldOnlyValid"],1)
        self.assertEqual(q["neitherValid"],1)
        self.assertFalse(q["strictAllValidExactSourceParity"])
        empty=np.empty((0,))
        self.assertFalse(m.delta_metrics(empty,empty,empty.astype(bool),empty.astype(bool))["strictAllValidExactSourceParity"])
        with self.assertRaises(ValueError):
            m.delta_metrics(a,b,np.ones(3,bool),np.isfinite(b))

    def test_matching_pixel_centers_no_interpolation_or_extrapolation(self):
        r=raster([[1,2],[3,np.nan]],[0,1,0,2,0,-1])
        coords=np.array([[.5,1.5],[1.5,.5],[2.5,.5],[-.5,1.5]])
        got=m.matching_pixels(r,self.frame,coords)
        np.testing.assert_array_equal(np.isfinite(got),[True,False,False,False])
        self.assertEqual(got[0],1)
        with self.assertRaises(ValueError):
            m.matching_pixels(r,self.frame,np.array([[.7,.5]]))
        q=m.support_counts(np.array([1,np.nan,np.nan]),np.array([1,2,np.nan]))
        self.assertEqual(q["previouslyMissingNowObserved"],1)
        self.assertEqual(q["unsupportedByEither"],1)
        self.assertTrue(q["noCompositeRasterOrSurfaceEmitted"])

    def test_catalog_rejects_mixed_datum_and_changed_id_set(self):
        plan={"bbox":[1,2,3,4]}
        item={"OBJECTID":1,"Source":"USGS","VerticalDatum":"North American Vertical Datum of 1988 (NAVD 88)","DEM_Type":1}
        def query(changed=False,mixed=False):
            ids=[]
            def get(url,params):
                if params.get("returnCountOnly"):return {"count":1}
                if params.get("returnIdsOnly"):
                    ids.append(1)
                    return {"objectIds":[2 if changed and len(ids)>1 else 1]}
                val=dict(item)
                if mixed:val["VerticalDatum"]="NGVD29"
                return {"features":[{"attributes":val}]}
            return get
        _,receipt=m.F.query_catalog(plan,query())
        self.assertEqual(receipt["count"],1)
        for q in (query(changed=True),query(mixed=True)):
            with self.assertRaises(ValueError):
                m.F.query_catalog(plan,q)

    def test_export_rejects_provider_shift_or_size_change(self):
        plan={"bbox":[0,0,10,10],"size":[10,10]}
        out={"width":10,"height":10,"extent":{"xmin":0,"ymin":0,"xmax":10,"ymax":10,"spatialReference":{"wkid":4326}}}
        params,_=m.F.fetch_image(plan,lambda u,p:out)
        self.assertEqual(params["interpolation"],"RSP_BilinearInterpolation")
        out["extent"]["xmin"]=.5
        with self.assertRaises(ValueError):
            m.F.fetch_image(plan,lambda u,p:out)


if __name__=="__main__":
    unittest.main()

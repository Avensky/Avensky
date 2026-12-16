import importlib.util
from pathlib import Path
from types import SimpleNamespace
import unittest

import numpy as np
from shapely.geometry import box, mapping

spec=importlib.util.spec_from_file_location(
    "reservoir_review",Path(__file__).with_name("review-sweetwater-reservoir.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


class Tests(unittest.TestCase):
    def setUp(self):
        self.frame=SimpleNamespace(project=lambda ll:np.asarray(ll),unproject=lambda xz:np.asarray(xz))

    def test_explicit_navd88_feet_only_and_correct_column(self):
        page="""Level                 Loveland                      Sweetwater
Spillway crest (100 percent) 1,000 ft / 10,000 af 242.6 ft / 28,000 af
Observed February 3, 1998 1,000 ft / 10,000 af 199.53 ft / 4,000 af
Observed August 3, 2026 (model start) 1,000 ft / 10,000 af 224.54 ft / 16,000 af
Elevations in NAVD 88.
"""
        stages=m.stage_receipt(page,.765)
        obs=stages["observed-2026-08-03"]
        self.assertEqual(obs["NAVD88RealM"],68.439792)
        self.assertAlmostEqual(obs["candidateNaturalYGameM"],(68.439792-.765)*.125)
        self.assertFalse(obs["dateMatchedToDEMOrPolygon"])
        for bad in (page.replace("NAVD 88","MSL"),page.replace("224.54 ft","224.54 m"),
                    page.replace("Loveland                      Sweetwater","Sweetwater     Loveland"),
                    page.replace("Observed August 3, 2026","Observed August 4, 2026")):
            with self.assertRaises(ValueError):
                m.stage_receipt(bad,.765)
        with self.assertRaises(ValueError):
            m.stage_receipt(page,0)

    def test_named_polygon_requires_exact_gnis_identity(self):
        g=box(0,0,10,15)
        a={"gnisid":273984,"gnisidlabel":"Sweetwater Reservoir"}
        data={"features":[{"properties":a,"geometry":mapping(g)}]}
        p=m.F.named_geometry(data,"current",self.frame)
        self.assertTrue(p.equals(g))
        a["gnisid"]=273985
        with self.assertRaises(ValueError):
            m.F.named_geometry(data,"current",self.frame)
        a["gnisid"]=273984;a["gnisidlabel"]="Unrelated lake"
        with self.assertRaises(ValueError):
            m.F.named_geometry(data,"current",self.frame)

    def test_named_query_rejects_changed_provider_ids(self):
        def fixture(changed=False):
            calls=[]
            def query(url,args):
                if not url.endswith("/query"):
                    return {"name":"Waterbody","geometryType":"esriGeometryPolygon",
                            "fields":[{"name":"OBJECTID","type":"esriFieldTypeOID"},
                                      {"name":"gnisid","type":"esriFieldTypeInteger"},
                                      {"name":"gnisidlabel","type":"esriFieldTypeString"}]}
                if args.get("returnCountOnly"):
                    return {"count":1}
                if args.get("returnIdsOnly"):
                    calls.append(1)
                    return {"objectIds":[2 if changed and len(calls)>1 else 1]}
                return {"type":"FeatureCollection","features":[{"properties":{"OBJECTID":1,
                        "gnisid":273984,"gnisidlabel":"Sweetwater Reservoir"},"geometry":mapping(box(0,0,1,1))}]}
            return query
        _,f,r=m.F.named_query("current",fixture())
        self.assertEqual(r["count"],1)
        self.assertEqual(f["features"][0]["properties"]["OBJECTID"],1)
        with self.assertRaises(ValueError):
            m.F.named_query("current",fixture(changed=True))

    def test_scope_uses_actual_extent_not_an_inferred_water_buffer(self):
        cfg=m.F.source_scope([box(0,0,10,20),box(8,0,22,18)])
        self.assertEqual(cfg["studyXZ"],[-64.,-64.,86.,84.])
        with self.assertRaises(ValueError):
            m.F.source_scope([box(0,0,900,20)])

    def test_pixel_grid_counts_unknown_extension_not_zero_values(self):
        t=SimpleNamespace(geometry=[0,1,0,2,0,-1],
            values=np.array([[10.,20.],[30.,40.]]),
            valid=np.array([[True,False],[True,True]]))
        xz,h,inside,shape=m.pixel_lattice(t,self.frame,box(-1,0,3,2))
        self.assertEqual(shape,(2,4))
        self.assertEqual(len(h),8)
        self.assertEqual(int(inside.sum()),4)
        self.assertEqual(int(np.isfinite(h).sum()),3)
        self.assertEqual(int((h==0).sum()),0)
        self.assertEqual(m.interpolation_extent(t,self.frame).bounds,(.5,.5,1.5,1.5))
        r=m.raster_regions(xz,h,inside,box(0,0,2,2),box(0,0,2,2),
                           {"observed":{"NAVD88RealM":25}})
        self.assertEqual(r["eitherPolygon"]["valid"],3)
        self.assertEqual(r["allStudy"]["outsideExistingRasterCenterGrid"],4)
        self.assertEqual(r["allStudy"]["unsupported"],5)
        self.assertEqual(r["bothPolygons"]["stageDiagnostics"]["observed"]["strictlyBelowStageSamples"],1)
        self.assertEqual(r["bothPolygons"]["modalExactStoredPixelCount"],1)
        self.assertTrue(r["bothPolygons"]["exactPixelRepetitionIsNotBedOrStageEvidence"])

    def test_boundary_uses_actual_ring_and_holds_ambiguous_pair(self):
        g=box(0,0,8,8)
        t=SimpleNamespace(sample=lambda ll:(float(ll[0]),None))
        r,xy,h=m.boundary_review(g,g,t,self.frame,{"stage":{"NAVD88RealM":4}})
        self.assertEqual(r["boundary"]["probes"],32)
        self.assertEqual(r["pairsWithBothValidInterpolatedDEM"],32)
        self.assertFalse(r["physicalShorelineStageVerified"])
        r,xy,h=m.boundary_review(g,g.buffer(10),t,self.frame,{"stage":{"NAVD88RealM":4}})
        self.assertEqual(r["unambiguousInsideOutsidePairs"],0)
        self.assertEqual(r["ambiguousSidePairsHeld"],32)
        self.assertIsNone(r["outsideMinusInsideDEM_NAVD88RealM"])

    def test_no_stage_pair_or_elevation_is_unsupported(self):
        r=m.heights_receipt([float("nan")],{"s":{"NAVD88RealM":67}})
        self.assertEqual(r["valid"],0)
        self.assertEqual(r["unsupported"],1)
        self.assertIsNone(r["DEM_NAVD88RealM"])
        self.assertIsNone(r["stageDiagnostics"]["s"]["DEMMinusStageNAVD88RealM"])
        self.assertTrue(r["stageDiagnostics"]["s"]["notAnInundationOrBathymetryModel"])

    def test_geometry_hold_for_source_mask_or_raster_gap(self):
        study=box(0,0,10,10);g=box(1,1,9,9)
        r=m.scope_gate(study,g,box(-20,-20,0,20),box(-20,-20,5,20))
        self.assertEqual(r["namedPolygonOutsidePublishedCoastalMaskDomainGameM2"],64)
        self.assertEqual(r["namedPolygonOutsideExistingDEMInterpolationFootprintGameM2"],32)
        self.assertFalse(r["terrainGeometryAdmitted"])
        self.assertFalse(r["waterGeometryAdmitted"])
        r=m.scope_gate(study,g,study,study)
        self.assertTrue(r["completePublishedMaskDomainCoversStudy"])
        self.assertTrue(r["completeDEMInterpolationFootprintCoversStudy"])
        self.assertFalse(r["terrainGeometryAdmitted"])  # domain coverage is not land authority

    def test_contact_remains_reference_not_access_or_deletion_permission(self):
        a={"props":{"segstat":"M","dedstat":"P"},"xz":np.array([[-1,2],[5,2]])}
        b={"props":{"segstat":"M"},"xz":np.array([[-1,8],[5,8]])}
        r,_=m.transport_receipt([a,b],[a],box(0,0,4,4),box(-2,-2,10,10))
        self.assertEqual(r["roads"]["sourcePathsInStudy"],2)
        self.assertEqual(r["roads"]["pathsContactingNamedPolygon"],1)
        self.assertEqual(r["roads"]["centerlineLengthWithinNamedPolygonGameM"],4)
        self.assertTrue(r["roads"]["noAccessOrDeletionPermissionInferred"])
        self.assertTrue(r["bikes"]["noAccessOrDeletionPermissionInferred"])


if __name__=="__main__":
    unittest.main()

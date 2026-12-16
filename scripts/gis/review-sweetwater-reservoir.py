#!/usr/bin/env python3
"""Inactive freshwater datum, real shoreline reference, terrain/support gate.

No bathymetry, inundation, dam/structure model, new water geometry, road
geometry or installed candidate is emitted. Every input/plot stays private.
"""
import argparse
from collections import Counter
from datetime import datetime, timezone
from decimal import Decimal
import importlib.util
import json
from pathlib import Path
import re
import subprocess

import numpy as np
import shapely as S
from shapely.geometry import LineString, box

spec = importlib.util.spec_from_file_location(
    "reservoir_fetch", Path(__file__).with_name("fetch-sweetwater-reservoir.py"))
F = importlib.util.module_from_spec(spec)
spec.loader.exec_module(F)
spec = importlib.util.spec_from_file_location(
    "crossing", Path(__file__).with_name("review-sweetwater-structure-crossing.py"))
C = importlib.util.module_from_spec(spec)
spec.loader.exec_module(C)
W, P, ROOT = C.W, C.P, C.ROOT
SOURCE_HASHES = {
    "edh-workunit-layer.json": "cbb31c5f1b1b890f077baa28bbfe5f8f4fa4a8b3d979f0cbefeb11b94333d4d3",
    "edh-workunit-query.json": "41a7b0074eb7ad9a1f9af353624f7c0e42c29711d38687e79a0b626a6d80af8e",
    "edh-workunit.geojson": "6d18edfe75b3149104038dcbca4d0096bbcb923f0f9fa4b49f4815344e75bb90",
    "flow-layer.json": "4a2a3c2f84d8f0bc4db96844eb259eeecb9f27002607dbe604dadcbcd9ebf221",
    "flow-query.json": "b7388cf1950a9fcb598065f3bb26c60c5c7463732aa9cd8f313336dc797a6ba8",
    "flow.geojson": "338b2329156e6252e4bfd59d896b95bdba0d7055207a62fa8f04a3c4f30a6a4c",
    "legacy-area-layer.json": "123cf42d22863cd76540825d0e867c69b4151638a7a54b680bc9c6abe466baac",
    "legacy-area-query.json": "8c6f50db9a0923569d65e7f0ea7d1b7a7316e23223b835e8a50df60b1cfb433e",
    "legacy-area.geojson": "49af2099b966c8ab521df77b9acbfcb652950a98c70d06ebcf9fe0d2381ff7e9",
    "legacy-flow-layer.json": "70e97ec280f9aa7a9977ea612be7b0625741b1c2344e6dd1a612c0d7afc62ec7",
    "legacy-flow-query.json": "d7bd9cd23f86d60a95be472ae6c410823d628ea70d27d0c5012834e574e9a149",
    "legacy-flow.geojson": "933b376dbffa4db739285647ac11f766f715c6f6c80a5042e38439f877f80b27",
    "legacy-water-layer.json": "189d5502bab6ce7f94f870ee11077987f18fd54dde294933bd27011b105fb4b2",
    "legacy-water-query.json": "9775f78f9595c920df37d1dee2e7a23b64534a8b1cad0bd87cc7efc068fa399a",
    "legacy-water.geojson": "6bac7f831cb9eee6a9bf5fa0bb2acd93f90dce6d584f201b56279c06a9bbac23",
    "named-current-features.json": "7b1fd8d4d0d8921e81935555f7d658a6232043359ba3f35991d9598f4d701337",
    "named-current-layer.json": "8ce82b88561937de8ea3630becba6fee9738b34ede6b137dadfec48b55026e8a",
    "named-current-query.json": "808bdb111425895d8ece45ec4de3d45a4a7e3c7d78ea26e460ade273564765aa",
    "named-legacy-features.json": "477620baccb8947718e88f8d3af9540c1f93ac00f6123e9068cc52e342507fb5",
    "named-legacy-layer.json": "189d5502bab6ce7f94f870ee11077987f18fd54dde294933bd27011b105fb4b2",
    "named-legacy-query.json": "c859bf86749ef09e40b9753ba460dc41f78f03e0adfd2d64e422d8074a8f536d",
    "scope.json": "96915c7d398e5f555de7cf62161cd49a4e69547b510e99e0908b7ede355923c7",
    "transport/bike-layer.json": "38729134ad6ac03d82902710b4ee0401eb6aaf900548465be7bb28cd22ccf0ab",
    "transport/bike-private.geojson": "686f0c6013c262046d52791098a72fe64fcf26c5364a75c4268a4d3f66d48d67",
    "transport/bike-query.json": "469ffee8dc69acbc9bc6e90245b932599f282e94806721d13f336ad7a2923177",
    "transport/roads-layer.json": "fdea74364c1fcd84a1b57fc34b0e6f96ce66b4835fc9b794f61915c20bfe86a3",
    "transport/roads-private.geojson": "a5eaecfe0324c81da9029a2c4fdb3cb3fd19863025c1d7d192f7785f8d2440ce",
    "transport/roads-query.json": "2c557221b7aa858f14dec7b79f010db0392ab23b6750d236508ec7fca999e143",
    "water-layer.json": "341a28b4da56e999cccc9adfd053b4e0d13767907c399909952b26c50fe6f3ea",
    "water-query.json": "6997f63f662145f19a81d74898cbd4946e2345c8784a571783471aa2f3b0e298",
    "water.geojson": "81df030d21561a99020d4975fdd5a9d58fe25fa6264f76d8638799bdb1e59211",
}
AUTHORITY_SHA = "26221654f135ffea4ea7ee21e8b1e81f230b8a9bf0b19a7a322d5d7d11df8dab"
AUTHORITY_BYTES = 4214564
AUTHORITY_URL = "https://www.sweetwater.org/DocumentCenter/View/4737/SWA-Dam-Safety-Assessment-and-Reservoir-Storm-Modeling?bidId="
STAGE_ROWS = {
    "spillway-reference-not-observed-stage": "Spillway crest (100 percent)",
    "observed-1998-02-03": "Observed February 3, 1998",
    "observed-2026-08-03": "Observed August 3, 2026 (model start)",
}
BOUNDARY_GAME_M = 1.
SIDE_GAME_M = 1.25
NEAR_SHORE_GAME_M = 8.


def stage_receipt(page, msl):
    """Parse only the reservoir elevation facts, not other report material."""
    if msl != .765 or "Elevations in NAVD 88." not in page or not re.search(
            r"Level\s+Loveland\s+Sweetwater", page):
        raise ValueError("Missing explicit NAVD88 datum, units or reservoir column")
    result = {}
    for label, marker in STAGE_ROWS.items():
        rows = [row for row in page.splitlines() if row.strip().startswith(marker)]
        if len(rows) != 1:
            raise ValueError("Missing or ambiguous dated stage observation")
        # Both column values explicitly carry ft; select Sweetwater (right).
        vals = re.findall(r"([\d,]+(?:\.\d+)?)\s*ft\s*/", rows[0])
        if len(vals) != 2:
            raise ValueError("Unexpected stage units/column count")
        feet = Decimal(vals[1].replace(",", ""))
        metres = float(feet*Decimal("0.3048"))
        if not 40 < metres < 100:
            raise ValueError("Unexpected reservoir stage value")
        result[label] = {"sourceUnit": "foot", "sourceDatum": "NAVD88",
                         "sourceFeet": float(feet), "NAVD88RealM": metres,
                         "candidateNaturalYGameM": (metres-msl)*C.SCALE,
                         "dateMatchedToDEMOrPolygon": False}
    return result


def authority_stages(pdf, msl):
    if pdf.stat().st_size != AUTHORITY_BYTES:
        raise ValueError("Incomplete source report")
    C.checked(pdf, AUTHORITY_SHA)
    page = subprocess.check_output(["pdftotext", "-f", "27", "-l", "27", "-layout",
                                    str(pdf), "-"]).decode("utf-8")
    return stage_receipt(page, msl)


def verified_named(sources, kind, frame):
    layer_key, id_field, name_field, where = F.NAMED[kind]
    server, idx, name, geometry = F.A.LAYERS[layer_key]
    meta = P.load(sources/f"named-{kind}-layer.json")
    data = P.load(sources/f"named-{kind}-features.json")
    receipt = P.load(sources/f"named-{kind}-query.json")
    spatial = P.load(sources/(layer_key+".geojson"))
    if (meta["name"] != name or meta["geometryType"] != geometry or
            receipt["provider"] != f"{server}/{idx}" or receipt["where"] != where or
            receipt["count"] != len(data["features"])):
        raise ValueError("Changed named source receipt")
    key = receipt["oid"]
    original = {r["properties"][key]: r for r in data["features"]}
    selected = {r["properties"][key]: r for r in spatial["features"]
                if r["properties"].get(name_field) == F.NAME}
    if len(original) != receipt["count"] or original != selected:
        raise ValueError("Named and bounded source queries no longer match exactly")
    g = F.named_geometry(data, kind, frame)
    props = [r["properties"] for r in data["features"]]
    if kind == "legacy" and any(a["FTYPE"] != 390 or a["FCODE"] != 39012 for a in props):
        raise ValueError("Changed legacy reservoir stage feature code")
    if kind == "current" and any(a["featuretypelabel"] != "Lake" for a in props):
        raise ValueError("Changed primary waterbody classification")
    date_field = "featuredate" if kind == "current" else "FDATE"
    result = {"features": len(props), "featureDateUTC": sorted({
        datetime.fromtimestamp(a[date_field]/1000, tz=timezone.utc).date().isoformat() for a in props}),
        "projectedAreaGameM2": g.area, "projectedBoundaryLengthGameM": g.length,
        "sourceReportedAreaSqKm": sum(a["areasqkm" if kind == "current" else "AREASQKM"] for a in props),
        "polygonMatchedToDatedAuthorityStage": False}
    if kind == "legacy":
        result.update(legacyFType=390, legacyFCode=39012,
                      legacyElevationFieldValues=[a["ELEVATION"] for a in props],
                      legacyElevationFieldUsedForY=False,
                      verifiedNumericElevationUnitAndDatumForThisField=False)
    else:
        result["workunits"] = dict(Counter(a["workunitid"] for a in props))
    return g, result


def heights_receipt(values, stages):
    v = np.asarray(values, dtype=float)
    good = v[np.isfinite(v)]
    return {"probes": len(v), "valid": len(good), "unsupported": len(v)-len(good),
            "DEM_NAVD88RealM": C.quantiles(good),
            "stageDiagnostics": {label: {
                "DEMMinusStageNAVD88RealM": C.quantiles(good-row["NAVD88RealM"]),
                "strictlyBelowStageSamples": int((good < row["NAVD88RealM"]).sum()),
                "notAnInundationOrBathymetryModel": True} for label,row in stages.items()}}


def pixel_lattice(terrain, frame, study):
    """Actual raster center lattice extended only for explicit missing counts."""
    west, dx, _, north, _, dy = terrain.geometry
    coords = frame.unproject(np.array([study.bounds[:2], study.bounds[2:]]))
    u = (coords[:,0]-west)/dx-.5
    v = (coords[:,1]-north)/dy-.5
    cols = np.arange(int(np.ceil(u.min())), int(np.floor(u.max()))+1)
    rows = np.arange(int(np.ceil(v.min())), int(np.floor(v.max()))+1)
    if len(cols)*len(rows) > 2_000_000:
        raise ValueError("Unbounded pixel study")
    cc, rr = np.meshgrid(cols,rows)
    c, r = cc.ravel(), rr.ravel()
    ll = np.column_stack((west+(c+.5)*dx, north+(r+.5)*dy))
    xz = frame.project(ll)
    inside = (c>=0)&(r>=0)&(c<terrain.values.shape[1])&(r<terrain.values.shape[0])
    valid = np.zeros(len(c), dtype=bool)
    valid[inside] = terrain.valid[r[inside], c[inside]]
    heights = np.full(len(c), np.nan)
    heights[valid] = terrain.values[r[valid], c[valid]]
    return xz, heights, inside, (len(rows),len(cols))


def interpolation_extent(terrain, frame):
    west, dx, _, north, _, dy = terrain.geometry
    h,w = terrain.values.shape
    bounds = frame.project(np.array([[west+.5*dx, north+.5*dy],
                     [west+(w-.5)*dx, north+(h-.5)*dy]]))
    return box(*bounds.min(axis=0), *bounds.max(axis=0))


def raster_regions(xz, heights, inside, current, legacy, stages):
    pts = S.points(xz[:,0], xz[:,1])
    cur, old = S.covers(current,pts), S.covers(legacy,pts)
    union = current.union(legacy)
    nearby = ~((cur|old)) & (S.distance(union,pts) <= NEAR_SHORE_GAME_M)
    masks = {"currentPolygon": cur, "legacyPolygon": old, "bothPolygons":cur&old,
             "eitherPolygon":cur|old, "outsideBothWithin8GameM":nearby,
             "allStudy":np.ones(len(xz),dtype=bool)}
    result={}
    for name,mask in masks.items():
        sampled=heights[mask]
        good=sampled[np.isfinite(sampled)]
        uniq,count=np.unique(good,return_counts=True)
        i=int(np.argmax(count)) if len(count) else None
        result[name]={**heights_receipt(sampled,stages),
            "outsideExistingRasterCenterGrid":int((mask&~inside).sum()),
            "modalExactStoredPixelNAVD88RealM":float(uniq[i]) if i is not None else None,
            "modalExactStoredPixelCount":int(count[i]) if i is not None else 0,
            "exactPixelRepetitionIsNotBedOrStageEvidence":True}
    return result


def ring_points(g):
    points, norms = [], []
    for poly in S.get_parts(g):
        for ring in (poly.exterior,*poly.interiors):
            line = LineString(ring.coords)
            n = max(1,int(np.ceil(line.length/BOUNDARY_GAME_M)))
            s = (np.arange(n)+.5)*line.length/n
            p = S.get_coordinates(S.line_interpolate_point(line,s))
            # Arclength midpoints, not every source vertex. Small chord
            # only determines the local side probe direction, not a fit.
            eps = np.minimum(.02,np.minimum(s,line.length-s)*.5)
            tangent = S.get_coordinates(S.line_interpolate_point(line,s+eps))-S.get_coordinates(
                S.line_interpolate_point(line,s-eps))
            mag = np.linalg.norm(tangent,axis=1)
            keep = mag>1e-10
            points.extend(p[keep])
            norms.extend(np.column_stack((-tangent[keep,1],tangent[keep,0]))/mag[keep,None])
    return np.asarray(points),np.asarray(norms)


def sample_heights(xz, terrain, frame):
    return np.asarray([h if h is not None else np.nan for h,_ in
                       (terrain.sample(ll) for ll in frame.unproject(xz))],dtype=float)


def boundary_review(current, legacy, terrain, frame, stages):
    xy, n = ring_points(current)
    plus, minus = xy+n*SIDE_GAME_M, xy-n*SIDE_GAME_M
    def makepts(p):
        return S.points(p[:,0],p[:,1])
    a,b = makepts(plus),makepts(minus)
    both = current.union(legacy)
    pa = S.contains(current,a)&S.disjoint(both,b)
    pb = S.contains(current,b)&S.disjoint(both,a)
    accepted = pa|pb
    inside = np.where(pa[accepted,None],plus[accepted],minus[accepted])
    outside = np.where(pa[accepted,None],minus[accepted],plus[accepted])
    h = sample_heights(xy,terrain,frame)
    hi,ho = sample_heights(inside,terrain,frame),sample_heights(outside,terrain,frame)
    valid = np.isfinite(hi)&np.isfinite(ho)
    result = {
        "nominalArclengthSpacingGameM": BOUNDARY_GAME_M,
        "sideOffsetGameM": SIDE_GAME_M,
        "boundary": heights_receipt(h,stages),
        "unambiguousInsideOutsidePairs":int(accepted.sum()),
        "ambiguousSidePairsHeld":int((~accepted).sum()),
        "pairsWithBothValidInterpolatedDEM":int(valid.sum()),
        "outsideMinusInsideDEM_NAVD88RealM":C.quantiles(ho[valid]-hi[valid]),
        "stageBracketingNotDateMatchedWaterline": {
            label: int((valid&(hi<row["NAVD88RealM"])&(ho>row["NAVD88RealM"])).sum())
            for label,row in stages.items()},
        "physicalShorelineStageVerified":False,
    }
    return result,xy,h


def scope_gate(study, named, coastal_domain, dem_domain):
    return {"studyAreaGameM2":study.area,
            "studyOutsidePublishedCoastalMaskDomainGameM2":study.difference(coastal_domain).area,
            "namedPolygonAreaGameM2":named.area,
            "namedPolygonOutsidePublishedCoastalMaskDomainGameM2":named.difference(coastal_domain).area,
            "namedPolygonOutsideExistingDEMInterpolationFootprintGameM2":named.difference(dem_domain).area,
            "studyOutsideExistingDEMInterpolationFootprintGameM2":study.difference(dem_domain).area,
            "completePublishedMaskDomainCoversStudy":coastal_domain.covers(study),
            "completeDEMInterpolationFootprintCoversStudy":dem_domain.covers(study),
            "domainCoverageNotValidLandOrStencils":True,
            "waterGeometryAdmitted":False, "terrainGeometryAdmitted":False}


def transport_receipt(roads,bikes,named,study):
    result={}
    lines={}
    for label,rows in (("roads",[r for r in roads if r["props"]["segstat"]=="M"]),
                       ("bikes",bikes)):
        gs=[LineString(r["xz"]).intersection(study) for r in rows]
        gs=[g for g in gs if not g.is_empty and g.length>0]
        union = S.union_all(gs)
        lines[label] = union
        result[label]={"sourcePathsInStudy":len(gs),"centerlineLengthGameM":union.length,
            "pathsContactingNamedPolygon":sum(g.intersects(named) for g in gs),
            "centerlineLengthWithinNamedPolygonGameM":union.intersection(named).length,
            "noAccessOrDeletionPermissionInferred":True}
    return result,lines


def plot(out,xz,h,current,legacy,study,dem_domain,coast_domain,hydro,lines,observed,bxy,bh):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    fig,axs=plt.subplots(1,2,figsize=(15,6.5),layout="constrained")
    good=np.isfinite(h)
    # Observed-date stage comparison is deliberately not a flood mask.
    sc=axs[0].scatter(xz[good,0],xz[good,1],c=h[good],s=2,cmap="terrain",rasterized=True)
    fig.colorbar(sc,ax=axs[0],shrink=.7,label="Existing DEM NAVD88 real m")
    ok=np.isfinite(bh)
    if ok.any():
        delta=bh[ok]-observed
        lim=max(1.,abs(delta).max())
        sc=axs[1].scatter(bxy[ok,0],bxy[ok,1],c=delta,s=5,cmap="coolwarm",
                          vmin=-lim,vmax=lim,rasterized=True,zorder=6)
        fig.colorbar(sc,ax=axs[1],shrink=.7,label="DEM minus dated stage, real m")
    axs[1].scatter(bxy[~ok,0],bxy[~ok,1],s=5,c="#666",zorder=6)
    for ax in axs:
        C.draw_lines(ax, hydro.primary_flow, study,color="#87a5bd",lw=.85,ls=":")
        if not hydro.legacy_marsh.is_empty:
            C.draw_lines(ax, hydro.legacy_marsh.boundary,study,color="#168454",lw=.85,ls="--")
        C.draw_lines(ax,current.boundary,study,color="#1e8dd8",lw=1.3)
        C.draw_lines(ax,legacy.boundary,study,color="#183b95",lw=1,ls="--")
        C.draw_lines(ax,dem_domain.boundary,study,color="#d02a49",lw=1.5,ls="--")
        C.draw_lines(ax,coast_domain.boundary,study,color="#cd8a13",lw=1.5,ls="--")
        C.draw_lines(ax,lines["roads"],study,color="#252525",lw=.6,alpha=.65)
        C.draw_lines(ax,lines["bikes"],study,color="#7a28b4",lw=.8)
        ax.set(xlim=(study.bounds[0],study.bounds[2]),ylim=(study.bounds[3],study.bounds[1]),
               aspect="equal",xlabel="Game X",ylabel="Game Z")
    axs[0].set_title("Existing raster coverage only — blank = unsupported")
    axs[1].set_title("Exact source boundary probes vs Aug 3 2026 stage\nnot a date-matched shore or inundation")
    fig.suptitle("Sweetwater Reservoir · private source review · no water or terrain geometry")
    fig.supxlabel("Current / legacy named shores blue · roads black · bike purple · DEM limit red · coastal mask domain amber · gray probe = unsupported",fontsize=9)
    fig.savefig(out,dpi=160)
    plt.close(fig)


def main():
    ap=argparse.ArgumentParser(description=__doc__)
    for k in ("frame","elevation-tool","dem","source","authority-pdf","coast","m1-summary","output"):
        ap.add_argument("--"+k,type=Path,required=True)
    a=ap.parse_args(); out=a.output.resolve()
    if out.exists() or out.is_relative_to(ROOT) or any(
            getattr(a,k).resolve().is_relative_to(ROOT) for k in ("dem","source","authority_pdf","coast","m1_summary")):
        ap.error("Require private inputs and fresh output outside checkout")
    for path,digest in ((a.frame,C.FRAME_SHA),(a.dem/"terrain.tif",W.M.DEM_SHA),
            (a.dem/"source-catalog.json",W.M.DEM_CATALOG_SHA),(a.dem/"noaa-datum.json",W.M.NOAA_DATUM_SHA),
            (a.m1_summary,W.M.M1_SHA)):
        C.checked(path,digest)
    m1=P.load(a.m1_summary)
    C.checked(a.coast,m1["privateInputs"]["coast"])
    files={p.relative_to(a.source).as_posix() for p in a.source.rglob("*") if p.is_file()}
    if files!=set(SOURCE_HASHES):
        raise ValueError("Incomplete or changed private source file inventory")
    for name,digest in SOURCE_HASHES.items():
        C.checked(a.source/name,digest)
    f=P.load(a.frame)
    et=P.module(a.elevation_tool,P.ELEVATION_TOOL_SHA)
    frame,terrain=et.Frame(f),et.Terrain(a.dem)
    if frame.horizontal!=C.SCALE or frame.vertical!=C.SCALE or terrain.noaa["mslM"]!=.765:
        raise ValueError("Changed GPS frame or ground datum")
    stages=authority_stages(a.authority_pdf,terrain.noaa["mslM"])
    current,cur=verified_named(a.source,"current",frame)
    legacy,old=verified_named(a.source,"legacy",frame)
    named=current.union(legacy)
    cfg=P.load(a.source/"scope.json")
    if cfg!=F.source_scope([current,legacy]):
        raise ValueError("Source-derived study scope changed")
    study=box(*cfg["studyXZ"])
    envelope=F.A.envelope(cfg,f)
    padded=study.buffer(F.A.PADDING,join_style=2)
    layers={k:W.checked_hydro(a.source,k,frame,padded,envelope) for k in F.A.LAYERS}
    hydro=W.Hydro(layers,study)
    def tload(key):
        return P.load(a.source/"transport"/key)
    if any(tload(k+"-query.json")["envelope"]!=envelope for k in ("roads","bike")):
        raise ValueError("Changed transport source envelope")
    roads=W.M.U.paths(tload("roads-private.geojson"),frame,tload("roads-layer.json"),tload("roads-query.json"))
    bikes=W.N.bikeways(tload("bike-private.geojson"),tload("bike-layer.json"),tload("bike-query.json"),frame)
    transportation,lines=transport_receipt(roads,bikes,named,study)
    coast=P.Mask(P.load(a.coast))
    coast_domain=box(*coast.domain)
    dem_domain=interpolation_extent(terrain,frame)
    gate=scope_gate(study,named,coast_domain,dem_domain)
    xz,h,inside,_=pixel_lattice(terrain,frame,study)
    raster=raster_regions(xz,h,inside,current,legacy,stages)
    boundary,bxy,bh=boundary_review(current,legacy,terrain,frame,stages)
    summary={
        "activation":"inactive","installed":False,"roadGeometryEmitted":False,
        "waterGeometryEmitted":False,"terrainGeometryEmitted":False,
        "sourceHashes":SOURCE_HASHES,"authorityStageReportSha256":AUTHORITY_SHA,
        "authorityStageReportPage":27,"authorityStageReport":AUTHORITY_URL,
        "horizontalScale":C.SCALE,"naturalVerticalScale":C.SCALE,
        "numericalLandDatum":terrain.noaa,"datedFreshwaterStages":stages,
        "legacyNHDStageCodeNotNumericDatum":True,"bathymetryAvailable":False,
        "datedStagePolygonMatchVerified":False,"stageDateDEMMatchVerified":False,
        "namedCurrent":cur,"namedLegacy":old,
        "namedCommonAreaGameM2":current.intersection(legacy).area,
        "namedSymmetricDifferenceGameM2":current.symmetric_difference(legacy).area,
        "hydroLayerCounts":{k:len(v) for k,v in layers.items()},"localHydro":hydro.metrics(),
        "rasterCenterLattice":raster,"boundaryArclengthProbes":boundary,
        "geometryAdmission":gate,"transport":transportation,
    }
    out.mkdir(mode=0o700,parents=True)
    plot(out/"private-reservoir-review.png",xz,h,current,legacy,study,dem_domain,
         coast_domain,hydro,lines,stages["observed-2026-08-03"]["NAVD88RealM"],bxy,bh)
    summary["plotSha256"]=P.sha(out/"private-reservoir-review.png")
    (out/"summary.json").write_text(json.dumps(summary,indent=2,allow_nan=False)+"\n")
    print(json.dumps(summary,indent=2,allow_nan=False))


if __name__=="__main__":
    main()

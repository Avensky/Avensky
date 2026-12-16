#!/usr/bin/env python3
"""Private, inactive Sweetwater hydrology/road/terrain intersection receipt.

A polygon reserve is NOT a surveyed river bank, elevation or permission to
expand water. A source node is NOT a driveable ramp. No installed outputs.
"""
import argparse
from collections import Counter
import json
import math
from pathlib import Path

import numpy as np
import shapely as S
from shapely.geometry import LineString, Point, Polygon, box, shape
from shapely.strtree import STRtree

import importlib.util
ROOT = Path(__file__).resolve().parents[2]


def load_tool(name, file):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).with_name(file))
    result = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(result)
    return result


M = load_tool("mixed", "review-coastal-mixed-terrain.py")
A = load_tool("sweetwater_fetch", "fetch-sweetwater-source.py")
P = M.P
N = M.N
M7_SHA = "a130df79fe1b3ca56c8cf241d482048b842971e139c1f636e7ce2ca6cef9d739"
FREEWAY_TOOL_SHA = "f7c425f6619c291a3c73d04f7de6c39b5284fb7ab7a33e69c9bbc3c7bf66e238"
AUTHORED_SHA = "d57cee523ed10101210890c0da9859829a09c879c96dde794f1dc641eedb9f94"
ROAD_SCALE_SHA = "575384b136f4e9ccaba0c836c3e444a5793f6d8b825fd335c3a672f8f24fead9"
ROAD_WIDTH = 4*3.65+6  # current roadScale.mjs nominal minimum; not a surveyed width
SIX_LANE_WIDTH = 6*3.65+6
FREEWAY_RESERVE = 16.0  # screening only; not construction or clearance
GEOMETRY_EPS = 1e-7
MAINLINES = ("I-5 NB", "I-5 SB", "I-805 NB", "I-805 SB", "SR-54 EB", "SR-54 WB")
WINDOW_SHA = "9b94c22b5d65ee856778b413950d197bbfffac392d00330ad278e952a2a1b23e"
INPUT_HASHES = {
    "datum-probe-meta.json": "dde82251112eb318adbf9d8a864bf55025f7abd15beff8bab6f65ca6e8b42af5",
    "edh-workunit-layer.json": "cbb31c5f1b1b890f077baa28bbfe5f8f4fa4a8b3d979f0cbefeb11b94333d4d3",
    "edh-workunit-query.json": "320fa56bbbe52b8f5d0eca2dc9904066a4d389c1692f87ed8edb28cb7baf426d",
    "edh-workunit.geojson": "6d18edfe75b3149104038dcbca4d0096bbcb923f0f9fa4b49f4815344e75bb90",
    "flow-layer.json": "c5714057c95e371197b5e5bc058c08ca37321c591a5ab3db4c19423d9fbc90df",
    "flow-query.json": "7235c9bb570cd03e57adb06e89d9b6722127649032ba66c7f45fc18d97861fa4",
    "flow.geojson": "86d7f2db957fc3f9932e59b5d9998bef7214c40543167b3948727c8d8b74f48d",
    "legacy-area-layer.json": "e827284a73828d8c3b0608bbf3eb99e1c5daf059f5397524e0a3aeafd7eae88a",
    "legacy-area-query.json": "fc7cea4ec5f5bd228ea704ff91b704ecd93a21ca860f7c7d5e78646adbff5683",
    "legacy-area.geojson": "efac1c18e951221098956e9e4831cc671ba173c0c9de3f4020afb1cad176fd7b",
    "legacy-flow-layer.json": "2c5a3eededf989045ce4ee94229fc84e9dc4c463eb0accf280ab7b516a20f1f9",
    "legacy-flow-query.json": "711ff708cdf0098ae097f8a010af243838cb36b7be9155b2b6c563335961ac49",
    "legacy-flow.geojson": "5035811f184587f5f1b241229113b0ec014f34c3681b0ff841f9f937b43c01b5",
    "legacy-water-layer.json": "4bbc4fce3263c7a26eb66de23807c4cc6ad645f20b2704efe7ca081cab6aa1a1",
    "legacy-water-query.json": "40497341d7bad68c2ffc7a271dcce31e625350cbcf1388b0644d6099cccf59ab",
    "legacy-water.geojson": "98f6e9e0df28f016aa5a7703d694418583bc6b70d51719f916acb59a4589c2ec",
    "scope.json": "0378f8c159f65c73b5e629fd858f2add07281122186a6596fa0348d9d3654c00",
    "transport/bike-layer.json": "38729134ad6ac03d82902710b4ee0401eb6aaf900548465be7bb28cd22ccf0ab",
    "transport/bike-private.geojson": "acc51afbeb320ef9fcc075c36b1d24b8d2a685ef3c35246a093758b14138e0cf",
    "transport/bike-query.json": "5e33f542476d8c6bba3ef501b44a121b41863f47ed987713cf1f1981fe616fa7",
    "transport/roads-layer.json": "fdea74364c1fcd84a1b57fc34b0e6f96ce66b4835fc9b794f61915c20bfe86a3",
    "transport/roads-private.geojson": "b74992570918f2a73cd46b9c2feeff0806b6065ca11dfb29cef3444b63670d09",
    "transport/roads-query.json": "d7cdf27b4be1d54b21988b36a8536fddee2061b3a789c189045a430a0a973c12",
    "vd-lower-reach-LMSL.json": "c98aebcbb6c11177493ae11f9fe9d5d83149dbe921f5d93c7f4413d5a3a96c06",
    "vd-lower-reach-MHW.json": "5e554d2759380d2526882e8c6735f83ead72ddc0cb61193fdea8f1501e851343",
    "vd-upper-reach-LMSL.json": "4dff6d69630fd6cd29ce6ed561cab554768ef2b8f6cc51578513d7057e46eb6a",
    "vd-upper-reach-MHW.json": "04805e5c69c6e6777b0f05213eba24bb19e8e73586fcc88b7fd5b5f718877b85",
    "water-layer.json": "341a28b4da56e999cccc9adfd053b4e0d13767907c399909952b26c50fe6f3ea",
    "water-query.json": "ded1167695b104f67ad027fe4583d8cec6d1e03b841b891805384bf67ea51aaa",
    "water.geojson": "63d2b1be624ff9ef69b1fb7bb304107146d51289f98a40448d80a8803e8a07af"
}


def datum_result(row, target, probe):
    """Distinguish NOAA no-coverage sentinel from a numerical datum shift."""
    if (row["region"]!="WESTCOAST" or row["s_h_frame"]!="NAD83_2011" or row["t_h_frame"]!="IGS14" or
        row["s_v_frame"]!="NAVD88" or row["t_v_frame"]!=target or row["s_v_unit"]!="m" or row["t_v_unit"]!="m" or
        float(row["s_z"])!=0 or max(abs(float(v)-c) for v,c in zip((row["s_x"],row["s_y"]),probe["nad83_2011"]))>1e-9):
        raise ValueError("VDatum probe identity changed")
    if float(row["t_z"])==-999999 and row["uncertainty"]=="":
        return {"status":"unsupported-no-coverage","NAVD88RealM":None,"reportedUncertaintyRealM":None}
    h=-float(row["t_z"]);unc=float(row["uncertainty"])
    if not math.isfinite(h) or not math.isfinite(unc) or not 0<h<4 or not 0<unc<1:
        raise ValueError("Unexpected datum transform")
    return {"status":"reported-conversion","NAVD88RealM":h,"reportedUncertaintyRealM":unc}


def reconcile_datum(sources,cfg,frame,prior):
    meta=P.load(sources/"datum-probe-meta.json")
    if meta!=A.datum_probe_metadata(cfg,frame,P.load(sources/"flow.geojson")):
        raise ValueError("Source river probe selection or transform changed")
    results={k:{target:datum_result(P.load(sources/f"vd-{k}-{target}.json"),target,probe)
                for target in ("MHW","LMSL")} for k,probe in meta.items()}
    lower=results["lower-reach"]
    if any(v["status"]!="reported-conversion" for v in lower.values()) or lower["MHW"]["NAVD88RealM"]<=lower["LMSL"]["NAVD88RealM"]:
        raise ValueError("Unreconciled lower reach datum")
    # Upper reach is diagnostic only, even if a future API gives a
    # number. Tidal datums are not a physical freshwater stage inland.
    upper=max(prior,lower["MHW"]["NAVD88RealM"]+lower["MHW"]["reportedUncertaintyRealM"])
    return upper,results


def checked_hydro(sources, key, frame, scope, envelope):
    data = P.load(sources/(key+".geojson"))
    receipt = P.load(sources/(key+"-query.json"))
    meta = P.load(sources/(key+"-layer.json"))
    server,index,name,geometry = A.LAYERS[key]
    if (meta["name"]!=name or meta["geometryType"]!=geometry or receipt["provider"]!=f"{server}/{index}" or
        receipt["envelope"]!=envelope or receipt["count"]!=len(data["features"])):
        raise ValueError("Hydrographic source scope changed")
    seen = set()
    result = []
    for f in data["features"]:
        attrs=f["properties"]
        oid=attrs[receipt["oid"]]
        if oid in seen:
            raise ValueError("Duplicate hydrographic feature")
        seen.add(oid)
        g=shape(f["geometry"])
        expected=("Polygon","MultiPolygon") if geometry=="esriGeometryPolygon" else ("LineString","MultiLineString")
        if g.geom_type not in expected or g.is_empty or not g.is_valid or g.has_z:
            raise ValueError("Unverified hydrographic source geometry")
        projected=S.transform(g,frame.project)
        if not projected.is_valid or not np.isfinite(projected.bounds).all():
            raise ValueError("Invalid projected hydrographic geometry")
        # Complete source features are retained privately; only diagnostic
        # computations clip to the exact padded study envelope.
        clipped=projected.intersection(scope)
        if not clipped.is_empty:
            result.append((attrs,clipped))
    return result


def union(rows):
    return S.union_all([g for _,g in rows])


def counts(rows,key):
    return dict(Counter(str(a.get(key)) for a,_ in rows))


class Hydro:
    def __init__(self, layers, study):
        self.primary=union(layers["water"])
        legacy=layers["legacy-area"]+layers["legacy-water"]
        self.legacy=union(legacy)
        self.legacy_marsh=union([(a,g) for a,g in legacy if a.get("FTYPE")==466])
        self.legacy_nonmarsh=union([(a,g) for a,g in legacy if a.get("FTYPE")!=466])
        self.primary_flow=union(layers["flow"])
        self.legacy_flow=union(layers["legacy-flow"])
        # Keep BOTH observations or references; do not fill, choose one
        # shoreline arbitrarily, infer depth, or buffer a line into water.
        self.polygons=S.union_all([self.primary,self.legacy])
        self.lines=S.union_all([self.primary_flow,self.legacy_flow])
        self.study=study
        self.layers=layers

    def reasons(self, bounds, margin):
        cell=box(*bounds)
        result=[]
        if self.polygons.distance(cell)<=margin:
            result.append("hydrographic-polygon-reserve")
        if self.lines.distance(cell)<=margin:
            result.append("hydrographic-flowline-reserve")
        return result

    def metrics(self):
        a,b=self.primary.intersection(self.study),self.legacy.intersection(self.study)
        f,g=self.primary_flow.intersection(self.study),self.legacy_flow.intersection(self.study)
        marsh=self.legacy_marsh.intersection(self.study)
        nonmarsh=self.legacy_nonmarsh.intersection(self.study)
        return {"primaryAreaGameM2":a.area,"legacyAreaGameM2":b.area,"commonAreaGameM2":a.intersection(b).area,
                "legacyMarshAreaGameM2":marsh.area,"legacyMarshOnlyAgainstPrimaryGameM2":marsh.difference(a).area,
                "legacyNonmarshOnlyAgainstPrimaryGameM2":nonmarsh.difference(a).area,
                "primaryOnlyAreaGameM2":a.difference(b).area,"legacyOnlyAreaGameM2":b.difference(a).area,
                "unionAreaGameM2":a.union(b).area,"primaryFlowGameM":f.length,"legacyFlowGameM":g.length,
                "exactCommonFlowGameM":f.intersection(g).length,
                "primaryFlowWithinHalfGameMOfLegacyGameM":f.intersection(g.buffer(.5)).length,
                "legacyFlowWithinHalfGameMOfPrimaryGameM":g.intersection(f.buffer(.5)).length,
                "primaryFlowWithinHundredthGameMOfLegacyGameM":f.intersection(g.buffer(.01)).length,
                "flowUnionIsReferenceNotWaterWidth":True}

    def road_metrics(self, line):
        return {"polygonCenterlineContactGameM":line.intersection(self.polygons).length,
                "primaryCenterlineContactGameM":line.intersection(self.primary).length,
                "legacyCenterlineContactGameM":line.intersection(self.legacy).length,
                "legacyMarshCenterlineContactGameM":line.intersection(self.legacy_marsh).length,
                "flowlineContact":bool(line.intersects(self.lines))}


class Screen:
    """Evaluate original land gates and new inland water gates separately."""
    def __init__(self, baseline, hydro, roads, bikes, structures):
        self.baseline=baseline
        self.hydro=hydro
        self.roads=roads
        self.bikes=bikes
        self.structures=structures
        self.margin=baseline.g.margin
        self.tallies=Counter()
        self.new_holds=[]

    def reasons(self,bounds):
        old=self.baseline.reasons(bounds)
        water=self.hydro.reasons(bounds,self.margin)
        transit=[]
        if self.roads.hits(bounds):transit.append("road-source-proximity")
        if self.bikes.hits(bounds):transit.append("bikeway-source-proximity")
        if self.structures.hits(bounds):transit.append("structure-locator-proximity")
        if not old:
            self.tallies["priorCoastDatumClear"]+=1
            if water:self.tallies["newHydroHoldOfPriorClear"]+=1
        if not old and not transit:
            self.tallies["priorAllClear"]+=1
            if water:
                self.tallies["newHydroHoldOfPriorAllClear"]+=1
                for reason in water:self.tallies["priorAllClearNew:"+reason]+=1
                self.new_holds.append({"boundsXZ":list(bounds),"reasons":water})
        reason=old+water+transit
        return reason

    def height(self,xz):
        return self.baseline.height(xz)


def route_edges(record, edges):
    result=[]
    for e in record["edges"]:
        key=(e["id"],tuple(e["from"]),tuple(e["to"]))
        if key not in edges or edges[key].name!=e["name"]:
            raise ValueError("Directed source identity changed")
        result.append(edges[key])
    if any(x.v!=y.u or math.dist(x.points[-1],y.points[0])>.05 for x,y in zip(result,result[1:])):
        raise ValueError("Unsupported source junction")
    return result


def fresh_edge_matches(edge,fresh):
    """Same provider segment, direction, relative endpoints and full geometry."""
    r=fresh.get(edge.id)
    if r is None:return False
    attrs=r["props"];p=r["xz"]
    a=(attrs["fnode"],attrs["f_level"]);b=(attrs["tnode"],attrs["t_level"])
    forward=edge.u==a and edge.v==b and attrs["oneway"] in ("F","B")
    reverse=edge.u==b and edge.v==a and attrs["oneway"] in ("T","B")
    ramp=attrs["segclass"] in ("8","9") or attrs["rd20name"].endswith((" ON"," OFF"))
    if not (forward or reverse) or attrs["segstat"]!="M" or attrs["rd20name"]!=edge.name or ramp!=edge.ramp:return False
    if not forward:p=p[::-1]
    xy=np.asarray(edge.points)
    return p.shape==xy.shape and float(np.max(np.linalg.norm(p-xy,axis=1)))<=GEOMETRY_EPS


def centerline_edges(edges,study):
    """Union complete original-edge segments; no invented connector chord."""
    return S.union_all([LineString(e.points).intersection(study) for e in edges])


def topological_contact(e,f,p,tol=.05):
    for node,a in ((e.u,e.points[0]),(e.v,e.points[-1])):
        for other,b in ((f.u,f.points[0]),(f.v,f.points[-1])):
            if node==other and math.dist(a,b)<=tol and p.distance(Point(a))<=GEOMETRY_EPS and p.distance(Point(b))<=GEOMETRY_EPS:
                return True
    return False


def intersection_points(geom):
    if geom.is_empty:return []
    if geom.geom_type=="Point":return [geom]
    if geom.geom_type in ("MultiPoint","GeometryCollection"):
        return [p for g in geom.geoms for p in intersection_points(g)]
    return []


def crossing_review(edges,study):
    """Each unique physical feature pair once; no link from a planar crossing."""
    items=list({e.id:e for e in edges}.values())
    lines=[LineString(e.points).intersection(study) for e in items]
    tree=STRtree(lines)
    tally=Counter()
    for i,line in enumerate(lines):
        for j in tree.query(line,predicate="intersects"):
            if j<=i:continue
            common=line.intersection(lines[j])
            if common.length>GEOMETRY_EPS:tally["overlappingDistinctFeaturePairs"]+=1
            for p in intersection_points(common):
                if topological_contact(items[i],items[j],p):
                    tally["coincidentSameNodeLevelContacts"]+=1
                else:tally["nonJoinPlanCrossings"]+=1
    return dict(tally)


def continuous_runs(edges):
    """Break at unequal source endpoints; no bridging tolerated gaps."""
    run=[]
    for e in edges:
        if run and tuple(run[-1])!=tuple(e.points[0]):
            yield run
            run=[]
        run.extend(e.points[1:] if run else e.points)
    if run:yield run


def ribbon_plan(points,width):
    """Diagnostic only: current crossSections formula at original XZ vertices.

    Removes only consecutive duplicate coordinates (no location change);
    does not resolve invalid winding or turn this plan into physical road.
    """
    coords=np.asarray(points,dtype=float)
    keep=np.r_[True,np.linalg.norm(np.diff(coords,axis=0),axis=1)>0.]
    dropped=int((~keep).sum())
    coords=coords[keep]
    if len(coords)<2:raise ValueError("Degenerate road plan")
    _,normals=N.cross_sections(coords)
    plus=coords+normals*width/2
    minus=coords-normals*width/2
    triangles=[]
    invalid=[]
    for i in range(len(coords)-1):
        for t in (np.array([plus[i],plus[i+1],minus[i]]),np.array([minus[i],plus[i+1],minus[i+1]])):
            a,b,c=t
            winding=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
            poly=Polygon(t)
            # This crossSections strip has clockwise XZ orientation for +Y.
            if winding>=-GEOMETRY_EPS or not poly.is_valid or poly.area<=GEOMETRY_EPS:
                invalid.append(poly)
            else:triangles.append(poly)
    # Invalid faces remain a hold, not part of the supported plan; report
    # separately and do not mistake missing area for clearance.
    return S.union_all(triangles),invalid,dropped


def audit_freeway(freeway, old_edges, fresh_rows, hydro, bikes, structures, study):
    by_key={(e.id,e.u,e.v):e for e in old_edges}
    fresh={}
    for r in fresh_rows:
        k=r["props"]["roadsegid"]
        if k in fresh:raise ValueError("Duplicate road segment identity")
        fresh[k]=r
    summaries={}; path_geoms={}; shared=Counter(); used=[]
    for name,record in freeway["rampMovements"].items():
        if "SR-54" not in name or not any(k in name for k in ("I-5 ","I-805 ")):continue
        if record is None:
            summaries[name]={"status":"held-no-published-directed-path"}
            continue
        es=route_edges(record,by_key)
        if any(not study.covers(LineString(e.points)) for e in es):
            raise ValueError("Bounded interchange scope missed a published ramp path")
        line=centerline_edges(es, study)
        for e in es:shared[(e.id,e.u,e.v)]+=1
        used.extend(es)
        verified=[fresh_edge_matches(e,fresh) for e in es]
        drift=[math.dist(e.points[-1],f.points[0]) for e,f in zip(es,es[1:])]
        summaries[name]={"status":"source-path-only-held-for-physical-fit","edges":len(es),
            "freshMatchedEdges":sum(verified),"centerlineGameM":line.length,
            "maxEndpointGapGameM":max(drift,default=0.),
            "relativeLevelChangingEdges":sum(e.u[1]!=e.v[1] for e in es),
            "bikePlanContact":bool(line.intersects(bikes)),
            "structureLocatorsWithin20GameM":sum(p.distance(line)<=20. for p in structures),
            **hydro.road_metrics(line)}
        path_geoms[name]=line
    centerlines={}; plans={}; main_summary={}
    for name in MAINLINES:
        es=[];pieces=[];bad=0;duplicate=0;split_count=0
        for r in freeway["corridors"][name]:
            route=route_edges(r,by_key)
            es.extend(e for e in route if LineString(e.points).intersects(study))
            runs=list(continuous_runs(route))
            split_count+=len(runs)-1
            for run in runs:
                if not LineString(run).intersects(study.buffer(20)):continue
                p,invalid,removed=ribbon_plan(run,ROAD_WIDTH)
                pieces.append(p.intersection(study))
                bad+=sum(t.intersects(study) for t in invalid)
                duplicate+=removed
        es=list({(e.id,e.u,e.v):e for e in es}.values())
        line=centerline_edges(es,study)
        p=S.union_all(pieces)
        centerlines[name]=line;plans[name]=p
        main_summary[name]={"uniqueSourceEdgesInScope":len({e.id for e in es}),
            "freshMatchedEdgesInScope":sum(fresh_edge_matches(e,fresh) for e in es),
            "centerlineGameM":line.length,"nominalPlanAreaGameM2":p.area,
            "invalidPlanFacesInScope":bad,"zeroLengthVertexRepeatsRemovedInWholeRuns":duplicate,
            "noncoincidentSourceBoundariesSplitInWholeRuns":split_count,
            "nominalPlanPolygonOverlapGameM2":p.intersection(hydro.polygons).area,
            "nominalPlanMarshOverlapGameM2":p.intersection(hydro.legacy_marsh).area,
            "nominalPlanBikeLineContactGameM":p.intersection(bikes).length,
            **hydro.road_metrics(line)}
        used.extend(es)
    for name in ("I-5","I-805","SR-54"):
        a,b=(name+" NB",name+" SB") if name!="SR-54" else (name+" EB",name+" WB")
        overlap=plans[a].intersection(plans[b]).area
        main_summary[a]["opposingNominalPlanOverlapGameM2"]=overlap
        main_summary[b]["opposingNominalPlanOverlapGameM2"]=overlap
    return {"ramps":summaries,"mainlines":main_summary,
            "rampDistinctDirectedEdges":len(shared),"rampSharedDirectedEdges":sum(n>1 for n in shared.values()),
            "rampPathEdgeOccurrences":sum(shared.values()),"crossings":crossing_review(used,study),
            "roadWidthNominalGameM":ROAD_WIDTH,"sixLaneNominalGameM":SIX_LANE_WIDTH,
            "admittedRoadGeometry":False},centerlines,path_geoms,plans


def reserve_roads(rows,margin):
    a=[];b=[];pad=[]
    for row in rows:
        pts=row["xz"];n=len(pts)-1
        a.extend(pts[:-1]);b.extend(pts[1:])
        width=FREEWAY_RESERVE if row["props"]["segclass"] in ("1","2","8","9") else M.TRANSPORT_EXCLUSION
        pad.extend([width+margin]*n)
    return M.LineReserve(a,b,pad)


def plot(path,study,hydro,main,ramps,plans,roads,bike_lines,structures,tiles,new_holds):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from matplotlib.patches import Rectangle
    from matplotlib.lines import Line2D
    def lines(ax,geom,color,lw,alpha=1):
        if geom.is_empty:return
        if geom.geom_type=="LineString":
            x,z=np.array(geom.coords).T;ax.plot(x,z,color=color,lw=lw,alpha=alpha)
        elif geom.geom_type=="Polygon":
            x,z=np.array(geom.exterior.coords).T;ax.plot(x,z,color=color,lw=lw,alpha=alpha)
            for r in geom.interiors:
                x,z=np.array(r.coords).T;ax.plot(x,z,color=color,lw=lw,alpha=alpha)
        elif hasattr(geom,"geoms"):
            for g in geom.geoms:lines(ax,g,color,lw,alpha)
    fig,axs=plt.subplots(1,2,figsize=(15,7),layout="constrained")
    for ax in axs:
        lines(ax,hydro.legacy.intersection(study),"#129eb0",1.3)
        lines(ax,hydro.primary.intersection(study),"#12507d",.9)
        lines(ax,hydro.lines.intersection(study),"#55acc4",.7)
        for g in main.values():lines(ax,g,"#cf5b30",1.1)
        for g in ramps.values():lines(ax,g,"#931e62",1.0)
        lines(ax,bike_lines,"#3746a2",.65,.75)
        ax.scatter([p.x for p in structures if study.covers(p)],[p.y for p in structures if study.covers(p)],s=8,c="#262626",marker="x")
        ax.set(xlim=(study.bounds[0],study.bounds[2]),ylim=(study.bounds[3],study.bounds[1]),aspect="equal",xlabel="Game X",ylabel="Game Z")
    for p in plans.values():lines(axs[0],p,"#dc8d40",.45,.55)
    axs[0].set_title("Hydrology and topology; nominal plan edges, not roads")
    for row in roads:
        p=row["xz"];g=LineString(p).intersection(study)
        lines(axs[1],g,"#a06f52",.35,.45)
    for key,t in tiles.items():
        x,z=np.array(key)*M.SIZE
        axs[1].add_patch(Rectangle((x,z),M.SIZE,M.SIZE,fc="none",ec="#999999",lw=.5))
        s=t["step"]
        for (i,j),reasons in t["held"].items():
            if any(r.startswith("hydrographic") for r in reasons):
                axs[1].add_patch(Rectangle((i,j),s,s,fc="#41a7c5",ec="none",alpha=.15))
        for i,j in t["cells"]:axs[1].add_patch(Rectangle((i,j),s,s,fc="#29934b",ec="none",alpha=.85))
    for row in new_holds:
        a,b,c,d=row["boundsXZ"]
        axs[1].add_patch(Rectangle((a,b),c-a,d-b,fc="none",ec="#f1a20a",lw=1.8))
        axs[1].scatter([(a+c)/2],[(b+d)/2],s=52,marker="o",facecolors="none",edgecolors="#f1a20a",linewidths=1.4)
    axs[1].set_title("Green inactive land; blue hydro holds; amber new hold")
    fig.legend(handles=[Line2D([0],[0],color=c,label=l) for c,l in (("#12507d","3DHP polygons"),("#129eb0","Legacy polygons incl. marsh"),("#55acc4","Flowline reserve references"),("#cf5b30","Mainline centerlines"),("#931e62","Directed ramp references"),("#3746a2","Bikeway lines"),("#262626","Structure locators"))],loc="outside lower center",ncol=4,fontsize=9)
    fig.suptitle("PRIVATE — Sweetwater source topology, freshwater references, held physical fit")
    fig.savefig(path,dpi=135)
    plt.close(fig)


def main():
    ap=argparse.ArgumentParser(description=__doc__)
    for k in ("frame","coast","elevation","freeway","freeway-source","freeway-tool","elevation-tool","m1-summary","m3-summary","m7-summary","prior-sources","dem","sources","windows","output"):
        ap.add_argument("--"+k,type=Path,required=True)
    a=ap.parse_args()
    out=a.output.resolve()
    if out.exists() or out.is_relative_to(ROOT) or any(getattr(a,k).resolve().is_relative_to(ROOT) for k in
        ("coast","elevation","freeway","freeway_source","m1_summary","m3_summary","m7_summary","prior_sources","dem","sources","windows")):
        ap.error("Private inputs and a new private output outside checkout required")
    checked=M.U.S.checked
    for path,digest in ((a.frame,A.T.FRAME_SHA),(a.m1_summary,M.M1_SHA),(a.m3_summary,M.U.S.M3_SHA),(a.m7_summary,M7_SHA),
                        (a.windows,WINDOW_SHA),(a.dem/"terrain.tif",M.DEM_SHA),(a.dem/"source-catalog.json",M.DEM_CATALOG_SHA),(a.dem/"noaa-datum.json",M.NOAA_DATUM_SHA),
                        (ROOT/"frontend/src/worldBuilder/generation/southBayCorridors.json",AUTHORED_SHA),
                        (ROOT/"frontend/src/worldBuilder/generation/roadScale.mjs",ROAD_SCALE_SHA)):
        checked(path,digest)
    m1=P.load(a.m1_summary);m3=P.load(a.m3_summary);m7=P.load(a.m7_summary)
    for key in ("coast","elevation","freeway"):checked(getattr(a,key),m1["privateInputs"][key])
    for name,digest in INPUT_HASHES.items():checked(a.sources/name,digest)
    for name in ("cusp-native-nad83.geojson","cusp-wgs84.geojson","bridge-private.geojson"):
        checked(a.prior_sources/name,m3["sourceHashes"][name])
    freeway=P.load(a.freeway)
    f=P.load(a.frame)
    if freeway["frame"]!=f or freeway["activation"]!="inactive" or freeway["sourceSHA256"]!=m1["directedFreewaySource"]:
        raise ValueError("Changed directed source schema")
    for name,digest in freeway["sourceSHA256"].items():checked(a.freeway_source/name,digest)
    ft=P.module(a.freeway_tool,FREEWAY_TOOL_SHA)
    old_edges,_,_=ft.source_edges([(name,P.load(a.freeway_source/name)) for name in ft.FILES],f)
    et=P.module(a.elevation_tool,P.ELEVATION_TOOL_SHA)
    frame=et.Frame(f);terrain=et.Terrain(a.dem)
    if terrain.noaa!=m7["localDatum"] or frame.horizontal!=.125 or frame.vertical!=.125:
        raise ValueError("Changed source datum or natural frame")
    study_cfg=P.load(a.sources/"scope.json")
    study=box(*study_cfg["studyXZ"])
    sensitivity,local_probes=reconcile_datum(a.sources,study_cfg,frame,m7["datumSensitivityMHWNAVD88RealM"])
    envelope=A.envelope(study_cfg,f)
    padded=study.buffer(A.PADDING,join_style=2)
    layers={k:checked_hydro(a.sources,k,frame,padded,envelope) for k in A.LAYERS}
    hydro=Hydro(layers,study)
    cfg=P.load(a.windows)
    points=M.A.window_points(cfg)
    if not study.covers(box(*points.min(axis=0),*points.max(axis=0))):
        raise ValueError("Tile scope is outside complete source query")
    def tload(key):return P.load(a.sources/"transport"/key)
    if any(tload(k+"-query.json")["envelope"]!=envelope for k in ("roads","bike")):
        raise ValueError("Transport query scope changed")
    roads=M.U.paths(tload("roads-private.geojson"),frame,tload("roads-layer.json"),tload("roads-query.json"))
    bikes=N.bikeways(tload("bike-private.geojson"),tload("bike-layer.json"),tload("bike-query.json"),frame)
    bike_lines=S.union_all([LineString(r["xz"]).intersection(study) for r in bikes])
    cusp,_=M.U.S.M.build_lines(P.load(a.prior_sources/"cusp-native-nad83.geojson"),P.load(a.prior_sources/"cusp-wgs84.geojson"),frame,20.)
    locators=frame.project(np.asarray([r["geometry"]["coordinates"] for r in P.load(a.prior_sources/"bridge-private.geojson")["features"]]))
    structures=[Point(p) for p in locators]
    ground=P.Ground(terrain,frame,P.Mask(P.load(a.coast)))
    empty=M.LineReserve(np.empty((0,2)),np.empty((0,2)),0.)
    baseline=M.Screen(ground,M.LineReserve(cusp.a,cusp.b,ground.margin+cusp.accuracy),empty,empty,empty,sensitivity)
    screen=Screen(baseline,hydro,reserve_roads(roads,ground.margin),M.LineReserve.from_rows(bikes,M.TRANSPORT_EXCLUSION+ground.margin),
                  M.LineReserve(locators,locators,M.STRUCTURE_EXCLUSION))
    print("building private terrain",flush=True)
    tiles,seams,details=M.build(screen,cfg)
    print("screening directed road reference",flush=True)
    road_result,main,ramps,plans=audit_freeway(freeway,old_edges,roads,hydro,bike_lines,structures,study)
    labels={tuple(t["index"]):t["area"] for t in cfg["tiles"]}
    summary={"activation":"inactive","worldSourceRevision":P.PIN,"priorM7Sha256":M7_SHA,
        "sourceHashes":INPUT_HASHES,"windowsSha256":WINDOW_SHA,"localDatum":terrain.noaa,
        "horizontalScale":.125,"candidateNaturalVerticalScale":.125,"datumSensitivityNAVD88M":sensitivity,"localVDatumProbes":local_probes,
        "hydroLayerCounts":{k:len(v) for k,v in layers.items()},"hydroPrimaryFlowTypes":counts(layers["flow"],"featuretypelabel"),
        "hydroPrimaryWaterTypes":counts(layers["water"],"featuretypelabel"),"hydroPrimaryFlowWorkunits":counts(layers["flow"],"workunitid"),
        "hydroPrimaryWaterWorkunits":counts(layers["water"],"workunitid"),
        "legacyAreaTypes":counts(layers["legacy-area"],"FTYPE"),"legacyWaterTypes":counts(layers["legacy-water"],"FTYPE"),
        "hydro":hydro.metrics(),"roads":len(roads),"bikes":len(bikes),"roadScreen":road_result,
        "terrain":M.metrics(list(tiles.values())),"terrainByArea":{n:M.metrics([t for k,t in tiles.items() if labels[k]==n]) for n in sorted(set(labels.values()))},
        "terrainHydroGate":dict(screen.tallies),"seams":seams,"installed":False,"waterGeometryEmitted":False,"roadGeometryEmitted":False}
    out.mkdir(mode=0o700,parents=True)
    mesh=out/"private-land-mesh.json"
    mesh.write_text(json.dumps(M.mesh_receipt(tiles),separators=(",",":"),allow_nan=False)+"\n")
    summary["meshSha256"]=P.sha(mesh)
    payload=P.load(mesh)
    summary["meshReadback"]=M.verify_mesh(payload,tiles)
    summary["privateMixedSeamDetailProduced"]=M.plot_seam_detail(out/"private-seam-detail.png",payload)
    (out/"private-new-hydro-holds.json").write_text(json.dumps(screen.new_holds,indent=2)+"\n")
    (out/"private-seams.json").write_text(json.dumps(details,indent=2)+"\n")
    plot(out/"private-overlay.png",study,hydro,main,ramps,plans,roads,bike_lines,structures,tiles,screen.new_holds)
    (out/"summary.json").write_text(json.dumps(summary,indent=2,allow_nan=False)+"\n")
    print(json.dumps(summary,indent=2,allow_nan=False))


if __name__=="__main__":
    main()

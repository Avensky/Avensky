#!/usr/bin/env python3
"""Private reference-to-source identity and independent transport footprint screen.

Only a plan diagnostic of the existing 12 m crossSections ribbon. No
geometry for installation, deck elevation, traffic, collision or save output.
"""
import argparse
from collections import Counter, defaultdict
import importlib.util
import json
from pathlib import Path
import numpy as np

ROOT=Path(__file__).resolve().parents[2]
spec=importlib.util.spec_from_file_location("fetch_neighbors",Path(__file__).with_name("fetch-strand-transport-neighbors.py"))
F=importlib.util.module_from_spec(spec);spec.loader.exec_module(F)
U=F.U;P=U.P;W=U.S.W
M5_SHA="75103f2df6d6b5dea7637e69541a5ebbfd5566421de61aabdb8bd4cf930878fe"
CROSS_SHA="27fc6e9d05fddf7139f8deb95ab177f14771a90528b7d3bb0e2ef233f49664e7"
SOURCE_HASHES={
    "roads-layer.json":"fdea74364c1fcd84a1b57fc34b0e6f96ce66b4835fc9b794f61915c20bfe86a3",
    "roads-private.geojson":"fefe1a33ed9cefe298fe9c6b63cfe5ee1c1b3ed3fd1bd72a1e8c1587a96e4d89",
    "roads-query.json":"d4aae767c0d37a29a1cf501035c6fff1b9b848e0ba1bffe0feb309fa6532b046",
    "bike-layer.json":"38729134ad6ac03d82902710b4ee0401eb6aaf900548465be7bb28cd22ccf0ab",
    "bike-private.geojson":"ab9b843883f7283915a9566bf2328b362944af1d5835abe763c612085e37951e",
    "bike-query.json":"f29b99f44f39f3207ecba1fd6362a22447407416df9eec73b12098d761c3a0d9",
}
MATCH=.1  # old connectedReference snap; not source/survey accuracy
STEP=2.
HALF=6.


class Edges:
    def __init__(self,rows):
        self.a=np.concatenate([r["xz"][:-1] for r in rows])
        self.b=np.concatenate([r["xz"][1:] for r in rows])
        self.row=np.repeat(np.arange(len(rows)),[len(r["xz"])-1 for r in rows])
        self.lo=np.minimum(self.a,self.b);self.hi=np.maximum(self.a,self.b)
        self.rows=rows

    def nearby(self,a,b,pad):
        return np.flatnonzero(np.all(self.lo<=np.maximum(a,b)+pad,axis=1)&
                              np.all(self.hi>=np.minimum(a,b)-pad,axis=1))

    def distances(self,a,b,ids):
        return W.segment_distance(a,b,self.a[ids],self.b[ids])

    def matches(self,a,b):
        ids=self.nearby(a,b,MATCH)
        ids=np.asarray([i for i in ids if self.rows[self.row[i]]["props"]["segclass"]=="2"],dtype=int)
        if not len(ids):return ids
        # Both endpoints must project onto the same complete source edge.
        # A crossing or a nearest single vertex is not identity.
        d=np.maximum(W.point_segment(a,self.a[ids],self.b[ids]),W.point_segment(b,self.a[ids],self.b[ids]))
        return ids[d<=MATCH+W.EPS]


def bikeways(data,layer,query,frame):
    if layer["name"]!="Bikeways" or layer["objectIdField"]!="objectid" or query["count"]!=len(data["features"]):
        raise ValueError("Changed bikeway metadata")
    classes={1:"Multi-Use Path",2:"Bike Lane",3:"Bike Route",4:"Separated Bikeway",5:"Bike Boulevard"}
    rows=[];seen=set()
    for f in data["features"]:
        a=f["properties"];g=f["geometry"]
        if a["objectid"] in seen or classes.get(a["bike_class"])!=a["class_name"] or g["type"]!="LineString":
            raise ValueError("Unsupported bike feature or classification")
        seen.add(a["objectid"])
        xyz=np.asarray(g["coordinates"],dtype=float)
        if xyz.ndim!=2 or len(xyz)<2 or xyz.shape[1]<2 or not np.isfinite(xyz[:,:2]).all():
            raise ValueError("Malformed bikeway path")
        rows.append({"props":a,"xz":frame.project(xyz[:,:2])})
    return rows


def cross_sections(points):
    """Plan-only exact pinned crossSections normals, no smoothing or shifts."""
    v=np.diff(points,axis=0);length=np.linalg.norm(v,axis=1)
    if np.any(length<=W.EPS):raise ValueError("Degenerate route segment")
    n=np.column_stack((-v[:,1],v[:,0]))/length[:,None]
    before=np.vstack((n[0],n));after=np.vstack((n,n[-1]))
    normals=(before+after)/np.maximum(.65,1+np.sum(before*after,axis=1))[:,None]
    return np.r_[0.,np.cumsum(length)],normals


def ribbon_piece(a,b,start,end,stations,normals):
    j=min(len(stations)-2,np.searchsorted(stations,(start+end)/2,side="right")-1)
    n1,n2=normals[j:j+2];h=stations[j+1]-stations[j]
    na=n1+(n2-n1)*(start-stations[j])/h
    nb=n1+(n2-n1)*(end-stations[j])/h
    # Original grid topology: a,b,a+1 and a+1,b,b+1.
    x,y,z,w=a+HALF*na,b+HALF*nb,a-HALF*na,b-HALF*nb
    return np.array([[x,y,z],[z,y,w]])


def triangle_hits(t,a,b):
    """Closed 2D triangles, exact crossing or entirely contained segment."""
    if abs(W.cross(t[1]-t[0],t[2]-t[0]))<=W.EPS:
        return np.ones(len(a),dtype=bool)  # degenerate geometry is held, not silently accepted
    edges=list(zip(t,np.roll(t,-1,axis=0)))
    def inside(p):
        signs=np.stack([W.cross(y-x,p-x) for x,y in edges],axis=1)
        return np.all(signs>=-W.EPS,axis=1)|np.all(signs<=W.EPS,axis=1)
    result=inside(a)|inside(b)
    for x,y in edges:result|=W.segment_distance(x,y,a,b)<=W.EPS
    return result


def shared_endpoint(left,right,p):
    """Exact source node+relative level and coincident endpoint, no XY-only join."""
    def at(row):
        a=row["props"]
        return {(a[k+"node"],a[k+"_level"]) for k,j in (("f",0),("t",-1))
                if np.linalg.norm(row["xz"][j]-p)<=MATCH+W.EPS and a[k+"node"] is not None}
    return bool(at(left)&at(right))


def audit(points,roads,bikes,prior,margin,locators):
    road=Edges(roads);bike=Edges(bikes)
    pieces=list(W.pieces(points,STEP));stations,normals=cross_sections(points)
    mapped=set();matches=[]
    for _,_,_,a,b in pieces:
        ids=road.matches(a,b);rs=set(road.row[ids])
        matches.append(rs)
        if len(rs)==1:mapped.update(ids)
    rows=[dict(start=r["start"],end=r["end"],priorReasons=r["reasons"],cuspPadded=bool(r["cuspPadded"]),
               roadReasons=set(),bikeClasses=set(),bikeMiterClasses=set(),bikeRawClasses=set(),
               minimumBikeDistanceGameM=20.,minimumSeparatedBikeDistanceGameM=20.,
               sourceFeatures=set(),neighborFeatures=set(),locatorProximity=False,folded=False) for r in prior]
    overlays=[];last=None;last_bin=None
    # Check the uncut original mesh rows in the published grid winding.
    original_bad=0
    for j,(a,b) in enumerate(zip(points,points[1:])):
        tris=ribbon_piece(a,b,stations[j],stations[j+1],stations,normals)
        original_bad+=sum(W.cross(t[1]-t[0],t[2]-t[0])>=-W.EPS for t in tris)
    for (idx,start,end,a,b),match in zip(pieces,matches):
        r=rows[idx]
        if not r["start"]-W.EPS<=start<end<=r["end"]+W.EPS:raise ValueError("Prior bin partition mismatch")
        if not match:r["roadReasons"].add("source-edge-unmatched")
        if len(match)>1:r["roadReasons"].add("source-feature-ambiguous")
        if len(match)==1 and last is not None and len(last)==1 and last!=match:
            x,y=next(iter(last)),next(iter(match))
            if not shared_endpoint(roads[x],roads[y],a):
                r["roadReasons"].add("source-node-discontinuous")
                rows[last_bin]["roadReasons"].add("source-node-discontinuous")
        last=match;last_bin=idx
        for k in match:
            attr=roads[k]["props"];r["sourceFeatures"].add(attr["objectid"])
            if attr["oneway"]!="B":r["roadReasons"].add("single-direction-source")
            if attr["f_level"]!=1 or attr["t_level"]!=1:r["roadReasons"].add("relative-level-not-one")
            if attr["segstat"]!="M" or attr["dedstat"]!="D":r["roadReasons"].add("source-status-or-dedication")
        # Keep every non-matched source edge, including parallel/opposite highway
        # and private/military/access roads. This is a competing-footprint screen.
        ids=road.nearby(a,b,HALF+margin)
        ids=np.asarray([i for i in ids if i not in mapped],dtype=int)
        for k in set(road.row[ids[road.distances(a,b,ids)<=HALF+margin+W.EPS]]):
            attr=roads[k]["props"];r["neighborFeatures"].add(attr["objectid"])
            r["roadReasons"].add("neighbor-class-"+attr["segclass"])
        tris=ribbon_piece(a,b,start,end,stations,normals)
        signs=[W.cross(t[1]-t[0],t[2]-t[0]) for t in tris]
        if any(s>=-W.EPS for s in signs):
            r["folded"]=True;r["roadReasons"].add("ribbon-fold-or-collapse")
        ids=bike.nearby(a,b,20.)
        if len(ids):
            d=bike.distances(a,b,ids)
            r["minimumBikeDistanceGameM"]=min(r["minimumBikeDistanceGameM"],float(d.min()))
            classes=np.array([bikes[k]["props"]["bike_class"] for k in bike.row[ids]])
            separated=np.isin(classes,[1,4])
            if separated.any():r["minimumSeparatedBikeDistanceGameM"]=min(r["minimumSeparatedBikeDistanceGameM"],float(d[separated].min()))
            r["bikeClasses"].update(map(int,classes[d<=HALF+margin+W.EPS]))
            r["bikeRawClasses"].update(map(int,classes[d<=HALF+W.EPS]))
            hit=np.logical_or.reduce([triangle_hits(t,bike.a[ids],bike.b[ids]) for t in tris])
            r["bikeMiterClasses"].update(map(int,classes[hit]))
        r["locatorProximity"]|=bool(any(W.point_segment(np.asarray(x["xz"]),a,b)<=20.+W.EPS for x in locators))
        overlays.append((idx,a,b,tris))
    max_miter=float(np.linalg.norm(normals,axis=1).max()*HALF)
    for r in rows:
        for k in ("roadReasons","bikeClasses","bikeMiterClasses","bikeRawClasses","sourceFeatures","neighborFeatures"):
            r[k]=sorted(r[k])
        r["priorClear"]=not r["priorReasons"] and not r["cuspPadded"]
        r["neighborScreenClear"]=not r["roadReasons"]
        r["candidateHeld"]=bool(not r["priorClear"] or r["roadReasons"] or r["bikeClasses"] or
                                r["bikeMiterClasses"] or r["locatorProximity"])
    return rows,overlays,{"sourcePieces":len(pieces),"unmatchedPieces":sum(not x for x in matches),
                          "ambiguousPieces":sum(len(x)>1 for x in matches),"mappedSourceEdges":len(mapped),
                          "maxMiterHalfExtentGameM":max_miter,"originalPlanTriangles":2*(len(points)-1),
                          "originalNonUpwardOrCollapsedPlanTriangles":int(original_bad)}


def counts(rows):
    return {"bins":len(rows),"lengthGameM":sum(r["end"]-r["start"] for r in rows),
            "neighborClearBins":sum(r["neighborScreenClear"] for r in rows),
            "bikePaddedBins":sum(bool(r["bikeClasses"]) for r in rows),
            "bikeRawBins":sum(bool(r["bikeRawClasses"]) for r in rows),
            "bikeMiterBins":sum(bool(r["bikeMiterClasses"]) for r in rows),
            "separatedMiterBins":sum(bool(set(r["bikeMiterClasses"])&{1,4}) for r in rows),
            "structureLocatorProximityBins":sum(r["locatorProximity"] for r in rows),
            "heldBins":sum(r["candidateHeld"] for r in rows),
            "roadReasonBins":dict(Counter(k for r in rows for k in r["roadReasons"])),
            "bikeMiterClassBins":dict(Counter(k for r in rows for k in r["bikeMiterClasses"]))}


def runs(rows,predicate=lambda r:r["priorClear"]):
    result=[];current=[]
    for r in rows:
        if predicate(r):current.append(r)
        elif current:result.append(current);current=[]
    if current:result.append(current)
    return result


def plot(path,rows,pieces,roads,bikes):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from matplotlib.collections import PolyCollection,LineCollection
    fig,(ax,detail)=plt.subplots(1,2,figsize=(14,8),gridspec_kw={"width_ratios":[1,1.4]})
    for a in (ax,detail):
        a.add_collection(LineCollection([r["xz"] for r in roads],colors="#b9b6ad",linewidths=.35,alpha=.6))
        a.add_collection(LineCollection([r["xz"] for r in bikes],colors="#216ac1",linewidths=1.0,alpha=.9,label="bikeway source"))
        ts=[t for i,x,y,tri in pieces if rows[i]["priorClear"] for t in tri]
        a.add_collection(PolyCollection(ts,facecolors="#f6b35e",edgecolors="none",alpha=.55,label="prior ground-clear 12 m ribbon"))
        a.add_collection(LineCollection([np.array([x,y]) for i,x,y,tri in pieces],colors="#252525",linewidths=.55,alpha=.9,label="SR75 source path"))
        a.set_aspect("equal");a.invert_yaxis();a.autoscale();a.set(xlabel="Game X",ylabel="Game Z")
    # The longest all-land run with no other road centerline hold; no street admission.
    candidates=runs(rows,lambda r:r["priorClear"] and r["neighborScreenClear"])
    chosen=max(candidates,key=lambda r:sum(x["end"]-x["start"] for x in r)) if candidates else max(runs(rows),key=len)
    lo,hi=chosen[0]["start"],chosen[-1]["end"]
    pts=np.array([p for i,a,b,tri in pieces if lo<=rows[i]["start"]<hi for p in (a,b)])
    x,z=pts.min(axis=0)-12;xx,zz=pts.max(axis=0)+12
    detail.set(xlim=(x,xx),ylim=(zz,z),title="Ground/road-centerline clear run: bikeway remains")
    ax.set_title("Whole connected route: independent source neighbors")
    detail.legend(loc="best",fontsize=8)
    fig.suptitle("PRIVATE — 12 m plan diagnostic, source trails not relocated; no road or terrain installation")
    fig.tight_layout();fig.savefig(path,dpi=140);plt.close(fig)


def main():
    p=argparse.ArgumentParser(description=__doc__)
    for k in ("frame","strand","m2-summary","m3-summary","m3-detail","m5-summary","cross-sections","elevation-tool","sources","output"):
        p.add_argument("--"+k,type=Path,required=True)
    a=p.parse_args();out=a.output.resolve()
    if out.exists() or out.is_relative_to(ROOT) or any(x.resolve().is_relative_to(ROOT) for x in
        (a.sources,a.strand,a.m2_summary,a.m3_summary,a.m3_detail,a.m5_summary)):
        p.error("Private inputs and new output outside checkout required")
    for path,digest in ((a.frame,F.FRAME_SHA),(a.strand,F.STRAND_SHA),(a.m2_summary,U.S.M.M2),
        (a.m3_summary,U.S.M3_SHA),(a.m3_detail,U.S.M3_DETAIL_SHA),(a.m5_summary,M5_SHA),(a.cross_sections,CROSS_SHA)):
        U.S.checked(path,digest)
    U.S.checked(ROOT/"frontend/src/worldBuilder/generation/regionalExpansion.ts",W.ROAD_CONTRACT_SHA)
    for name,digest in SOURCE_HASHES.items():U.S.checked(a.sources/name,digest)
    load=lambda name:P.load(a.sources/name)
    et=P.module(a.elevation_tool,P.ELEVATION_TOOL_SHA);frame=et.Frame(P.load(a.frame))
    f=P.load(a.frame);points=np.asarray(P.load(a.strand)["connectedReference"]["points"])
    if F.envelope(points,f)!=load("roads-query.json")["envelope"] or F.envelope(points,f)!=load("bike-query.json")["envelope"]:
        raise ValueError("Source query mismatch")
    roads=U.paths(load("roads-private.geojson"),frame,load("roads-layer.json"),load("roads-query.json"))
    bikes=bikeways(load("bike-private.geojson"),load("bike-layer.json"),load("bike-query.json"),frame)
    prior=P.load(a.m3_detail);width=P.load(a.m2_summary)
    margin=width["marginGameM"]
    if width["ribbonWidthGameM"]!=12. or margin!=P.load(a.m3_summary)["marginGameM"]:raise ValueError("Prior envelope mismatch")
    rows,pieces,metrics=audit(points,roads,bikes,prior["bins"],margin,prior["nearLocator"])
    clear=[r for r in rows if r["priorClear"]];independent=[r for r in clear if r["neighborScreenClear"]]
    summary={"activation":"inactive","worldSourceRevision":P.PIN,"priorM3Sha256":U.S.M3_SHA,"priorM5Sha256":M5_SHA,
             "roadContractSha256":W.ROAD_CONTRACT_SHA,"crossSectionsSha256":CROSS_SHA,"sourceHashes":SOURCE_HASHES,
             "roadFeatureCount":len(roads),"bikeFeatureCount":len(bikes),"bikeClasses":dict(Counter(x["props"]["bike_class"] for x in bikes)),
             "sourceMatchToleranceGameM":MATCH,"reportingStepGameM":STEP,"widthGameM":2*HALF,"marginGameM":margin,**metrics,
             "all":counts(rows),"priorGroundAndCuspClear":counts(clear),"priorClearAndRoadNeighborClear":counts(independent),
             "longestPreviouslyClearRoadNeighborClearGameM":max((r[-1]["end"]-r[0]["start"] for r in runs(rows,lambda r:r["priorClear"] and r["neighborScreenClear"])),default=0.),
             "priorClearRuns":[dict(start=r[0]["start"],end=r[-1]["end"],**counts(r),
                  minBikeDistanceGameM=min(x["minimumBikeDistanceGameM"] for x in r),
                  maxBinMinBikeDistanceGameM=max(x["minimumBikeDistanceGameM"] for x in r)) for r in runs(rows)],
             "roadGeometryAssigned":False,"clearanceVerified":False,"raceAccessApproved":False,"stableIdsChanged":False}
    out.mkdir(mode=0o700,parents=True)
    plot(out/"private-overlay.png",rows,pieces,roads,bikes)
    (out/"private-intervals.json").write_text(json.dumps(rows,indent=2,allow_nan=False)+"\n")
    (out/"summary.json").write_text(json.dumps(summary,indent=2,allow_nan=False)+"\n")
    print(json.dumps(summary,indent=2,allow_nan=False))


if __name__=="__main__":main()

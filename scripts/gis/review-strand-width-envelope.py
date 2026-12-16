#!/usr/bin/env python3
"""Private continuous, center-fixed SR-75 geographic envelope audit.

A union of round capsules over *every original source edge* (split only for
reporting bins) is a review shape, not a proposed road. No offset, width
change, deck height, physical clearance, or game asset is generated.
"""
import argparse
from collections import Counter, defaultdict
import importlib.util
import json
import math
from pathlib import Path
import sys

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
PREVIOUS_RECEIPT = "098063b615a9ebe90557e2bed77d5132199ef229d7ef9f45d1f83bf267272c15"
ROAD_CONTRACT_SHA = "e0a14edb1628128d781a417490aa91bd82febd26e13a367b05fb07c379333d9a"
WIDTH = 12.
# Sensitivity thresholds only; the existing two-way ribbon stays 12 m.
THRESHOLDS = (8., 10., WIDTH)
EPS = 1e-8


def parent_module():
    p = Path(__file__).with_name("review-coastal-terrain-seams.py")
    spec = importlib.util.spec_from_file_location("seam_review", p)
    m = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = m
    spec.loader.exec_module(m)
    return m


def cross(a, b):
    return a[..., 0]*b[..., 1]-a[..., 1]*b[..., 0]


def point_segment(p, a, b):
    d=b-a
    norm=np.sum(d*d, axis=-1)
    # Degenerate boundary vertices are still valid point obstacles.
    t=np.clip(np.sum((p-a)*d,axis=-1)/np.where(norm>0,norm,1.),0,1)
    return np.linalg.norm(p-a-t[...,None]*d,axis=-1)


def segment_distance(a,b,c,d):
    """Distances from closed segment a/b to vectorized closed segments c/d."""
    u=b-a; v=d-c
    denominator=cross(u,v)
    nonparallel=denominator!=0
    t=np.divide(cross(c-a,v),denominator,out=np.zeros_like(denominator),where=nonparallel)
    w=np.divide(cross(c-a,u),denominator,out=np.zeros_like(denominator),where=nonparallel)
    crosses=nonparallel & (t>=0) & (t<=1) & (w>=0) & (w<=1)
    distance=np.minimum.reduce([point_segment(a,c,d),point_segment(b,c,d),
                                point_segment(c,a,b),point_segment(d,a,b)])
    return np.where(crosses,0.,distance)


class Boundaries:
    """Cache exact source edges whose bounds intersect a padded query tile."""
    def __init__(self,edges,limit):
        array=np.asarray(edges,dtype=float)
        if array.ndim!=3 or array.shape[1:]!=(2,2) or not np.isfinite(array).all():
            raise ValueError("Invalid source boundaries")
        self.a,self.b=array[:,0],array[:,1]
        self.lo,self.hi=np.minimum(self.a,self.b),np.maximum(self.a,self.b)
        self.limit=limit
        self.cache={}

    def distance(self,a,b):
        # Query every tile intersecting the expanded segment bounding box;
        # no edge simplification and no omission of boundary crossings.
        lo=np.minimum(a,b)-self.limit; hi=np.maximum(a,b)+self.limit
        tile=32.
        key=tuple(np.floor(np.concatenate((lo,hi))/tile).astype(int))
        if key not in self.cache:
            x0,z0,x1,z1=key
            lower=np.array([x0,z0])*tile
            upper=(np.array([x1,z1])+1)*tile
            self.cache[key]=np.flatnonzero(np.all(self.lo<=upper,axis=1) &
                                           np.all(self.hi>=lower,axis=1))
        ids=self.cache[key]
        if not len(ids):
            return self.limit
        return min(self.limit,float(np.min(segment_distance(a,b,self.a[ids],self.b[ids]))))


def coast_edges(coast):
    """Interior land/water edges plus horizontal source and domain edges."""
    x0,z0,x1,z1=coast["domain"]
    result=[((x0,z0),(x0,z1)),((x1,z0),(x1,z1)),
            ((x0,z0),(x1,z0)),((x0,z1),(x1,z1))]
    for band in coast["bands"]:
        spans=band["spans"]
        if (not spans or spans[0][0]!=x0 or spans[0][2]!=x0 or
            spans[-1][1]!=x1 or spans[-1][3]!=x1):
            raise ValueError("Coastal span bounds incomplete")
        if any(span[4] not in ("land","water") or span[0]>span[1]+EPS or span[2]>span[3]+EPS for span in spans):
            raise ValueError("Invalid coastal span")
        for a,b in zip(spans,spans[1:]):
            if a[1]!=b[0] or a[3]!=b[2] or a[4]==b[4] or a[4] not in ("land","water") or b[4] not in ("land","water"):
                raise ValueError("Coastal span adjacency unresolved")
            result.append(((a[1],band["z0"]),(a[3],band["z1"])))
    result.extend(((a,z),(b,z)) for a,b,z in coast["horizontalEdges"])
    return result


class Reserved:
    """Polygon interiors and closed boundaries; holes stay holes."""
    def __init__(self,items,prepared,limit):
        self.prepared=prepared
        self.bounds=np.asarray([p["bounds"] for p in items],dtype=float).reshape(-1,4)
        edges=[(a,b) for item in items for ring in item["rings"] for a,b in zip(ring,ring[1:])]
        self.boundary=Boundaries(edges,limit) if edges else None
        self.limit=limit

    def occupied(self,p):
        x,z=p
        ids=np.flatnonzero((self.bounds[:,0]<=x)&(self.bounds[:,2]>=x)&
                           (self.bounds[:,1]<=z)&(self.bounds[:,3]>=z))
        return any(self.prepared[i].hits((x,z,x,z)) for i in ids)

    def distance(self,a,b):
        if self.occupied(a) or self.occupied(b):
            return 0.
        return self.boundary.distance(a,b) if self.boundary else self.limit


def pieces(points,step):
    """Split original edges at arclength-bin boundaries, never chord over bends."""
    if not math.isfinite(step) or step<=0 or len(points)<2:
        raise ValueError("Invalid reference path or reporting step")
    station=0.
    for a,b in zip(points,points[1:]):
        a,b=np.asarray(a,dtype=float),np.asarray(b,dtype=float)
        if a.shape!=(2,) or b.shape!=(2,) or not np.isfinite([a,b]).all():
            raise ValueError("Invalid source vertex")
        length=float(np.linalg.norm(b-a))
        if length==0:
            continue
        end=station+length; start=station
        while start<end:
            idx=math.floor((start+EPS)/step)
            stop=min(end,(idx+1)*step)
            if stop<=start:
                raise ValueError("Invalid station partition")
            yield idx,start,stop,a+(b-a)*((start-station)/length),a+(b-a)*((stop-station)/length)
            start=stop
        station=end


def dem_reason(terrain,frame,a,b,radius):
    """All bilinear stencil pixels of a conservative capsule bounding box."""
    lo=np.minimum(a,b)-radius; hi=np.maximum(a,b)+radius
    west,dx,_,north,_,dy=terrain.geometry
    lon0,lat0=frame.unproject(lo)
    lon1,lat1=frame.unproject(hi)
    cols=sorted(math.floor((lon-west)/dx-.5) for lon in (lon0,lon1))
    rows=sorted(math.floor((lat-north)/dy-.5) for lat in (lat0,lat1))
    c0,c1=cols; r0,r1=rows
    if min(c0,r0)<0 or r1+1>=terrain.values.shape[0] or c1+1>=terrain.values.shape[1]:
        return "outside-dem"
    sl=(slice(r0,r1+2),slice(c0,c1+2))
    if not terrain.valid[sl].all():
        return "invalid-dem"
    if (terrain.values[sl]<=terrain.mhw).any():
        return "below-local-high-water"
    return None


def classify(clearances,margin,dem):
    coast,bay,wetland=clearances
    radius=WIDTH/2
    reasons=set()
    if coast<=radius+EPS:
        reasons.add("coast-raw")
    elif coast<=radius+margin+EPS:
        reasons.add("coast-margin-only")
    if bay<=radius+margin+EPS:
        reasons.add("bay-reference")
    if wetland<=radius+margin+EPS:
        reasons.add("wetland-reference")
    if dem:
        reasons.add(dem)
    return reasons


def groups(bins):
    """Maximal adjacent held/clear intervals. Reasons may overlap within runs."""
    runs=[]
    for row in bins:
        if row["end"]<=row["start"] or (runs and abs(runs[-1]["end"]-row["start"])>EPS):
            raise ValueError("Non-contiguous reporting bins")
        if runs and runs[-1]["held"]==bool(row["reasons"]):
            run=runs[-1]
            run["end"]=row["end"]
            run["reasons"]=sorted(set(run["reasons"])|set(row["reasons"]))
            run["count"]+=1
        else:
            runs.append({"start":row["start"],"end":row["end"],"held":bool(row["reasons"]),
                         "reasons":row["reasons"],"count":1})
    return runs


def audit(points,coast,terrain,frame,mask,step):
    parent=parent_module()
    margin=float(parent.Ground(terrain,frame,mask).margin)
    # Cap distance at 12 m beyond the margin, not an inferred shore width.
    limit=12.+margin
    coastline=Boundaries(coast_edges(coast),limit)
    bay=Reserved(coast["bayLabels"],mask.bays,limit)
    wetland=Reserved(coast["wetlands"],mask.wetlands,limit)
    bins={}; piece_count=0; overlays=[]
    for idx,start,end,a,b in pieces(points,step):
        if not all(mask.land((p[0],p[1],p[0],p[1])) for p in (a,b)):
            coastal=0.
        else:
            coastal=coastline.distance(a,b)
        distances=(coastal,bay.distance(a,b),wetland.distance(a,b))
        dem=dem_reason(terrain,frame,a,b,WIDTH/2)
        reasons=classify(distances,margin,dem)
        row=bins.setdefault(idx,{"start":start,"end":end,"clearances":list(distances),
                                "reasons":set(),"demReasons":set()})
        if abs(row["end"]-start)>EPS and row["end"]!=end:
            raise ValueError("Discontinuous bin")
        row["end"]=end
        row["clearances"]=[min(x,y) for x,y in zip(row["clearances"],distances)]
        row["reasons"].update(reasons)
        if dem:
            row["demReasons"].add(dem)
        overlays.append((idx,a.tolist(),b.tolist()))
        piece_count+=1
    rows=[]
    for i,row in sorted(bins.items()):
        row["reasons"]=sorted(row["reasons"]); row["demReasons"]=sorted(row["demReasons"])
        # Geometric width cap at the fixed source center; excludes DEM.
        row["centeredWidthCap"]=max(0.,2*(min(row["clearances"])-margin))
        rows.append(row)
    if not rows:
        raise ValueError("Empty route")
    runs=groups(rows)
    def length(r):return r["end"]-r["start"]
    reason_lengths=defaultdict(float); reason_bins=Counter()
    for row in rows:
        for reason in row["reasons"]:
            reason_lengths[reason]+=length(row); reason_bins[reason]+=1
    clear=[r for r in rows if not r["reasons"]]
    held=[r for r in rows if r["reasons"]]
    summary={"activation":"inactive","stepGameM":step,"ribbonWidthGameM":WIDTH,
             "sourceLengthGameM":rows[-1]["end"],"sourcePieces":piece_count,
             "binCount":len(rows),"marginGameM":margin,"distanceCapGameM":limit,
             "clearGroundBins":len(clear),"heldBins":len(held),
             "clearGroundLengthGameM":sum(map(length,clear)),"heldLengthGameM":sum(map(length,held)),
             "reasonBins":dict(reason_bins),"reasonLengthGameM":dict(reason_lengths),
             "heldRuns":sum(r["held"] for r in runs),"clearRuns":sum(not r["held"] for r in runs),
             "longestHeldRunGameM":max((length(r) for r in runs if r["held"]),default=0.),
             "longestClearRunGameM":max((length(r) for r in runs if not r["held"]),default=0.),
             "rawCoastClearLengthGameM":sum(length(r) for r in rows if r["clearances"][0]>WIDTH/2+EPS),
             "geographicWidthSensitivityNotRoadApproval":{
                 str(w):{"centeredMaskClearBins":sum(bool(min(r["clearances"])>w/2+margin+EPS) for r in rows),
                         "centeredMaskClearLengthGameM":sum(length(r) for r in rows if min(r["clearances"])>w/2+margin+EPS)}
                 for w in THRESHOLDS},
             "holds":["Structure and source-direction fit remain unknown, even on ground-clear intervals",
                      "No surveyed deck, pavement, physical vehicle clearance, or build approval",
                      "No lateral shift, width change, water fill, or road/junction changes"]}
    return summary,rows,runs,overlays


def plot(path,rows,runs,overlays,coast,summary):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from matplotlib.collections import LineCollection,PolyCollection
    fig,(ax,profile)=plt.subplots(1,2,figsize=(13,8),gridspec_kw={"width_ratios":[1,1.25]})
    # Private visualization of original source only, never a candidate road.
    patches=[]
    for b in coast["bands"]:
        for l0,r0,l1,r1,k in b["spans"]:
            if k=="land":
                patches.append([(l0,b["z0"]),(r0,b["z0"]),(r1,b["z1"]),(l1,b["z1"])])
    ax.set_facecolor("#4b788e")
    ax.add_collection(PolyCollection(patches,facecolor="#dce0ca",edgecolor="none",antialiased=False))
    segments=[(a,b) for _,a,b in overlays]
    colors=["#c84829" if rows[i]["reasons"] else "#167749" for i,_,_ in overlays]
    ax.add_collection(LineCollection(segments,colors=colors,lw=1.5))
    points=np.asarray(segments).reshape(-1,2); lo,hi=points.min(axis=0),points.max(axis=0)
    ax.set(xlim=(lo[0]-100,hi[0]+100),ylim=(hi[1]+60,lo[1]-60),aspect="equal",
           title="Source path: green ground-clear / red held",xlabel="Game X",ylabel="Game Z")
    x=[(r["start"]+r["end"])/2 for r in rows]
    profile.plot(x,[r["centeredWidthCap"] for r in rows],lw=1,color="#21546b",label="Centered geographic width cap")
    profile.axhline(WIDTH,color="#222",ls="--",label="Existing 12 m two-way ribbon")
    for run in runs:
        if run["held"]:
            profile.axvspan(run["start"],run["end"],color="#c84829",alpha=.15,lw=0)
    profile.set(xlim=(0,summary["sourceLengthGameM"]),ylim=(0,26),xlabel="Source arclength (game m)",
                ylabel="Centered width cap (game m)",title="Mask + margin sensitivity (not pavement width)")
    profile.legend(loc="upper right")
    fig.suptitle("PRIVATE — inactive SR-75 source capsule review; no road geometry or deck")
    fig.tight_layout()
    fig.savefig(path,dpi=145)
    plt.close(fig)


def main():
    p=argparse.ArgumentParser(description=__doc__)
    for name in ("frame","strand","coast","elevation","receipt","dem","elevation-tool","output"):
        p.add_argument("--"+name,type=Path,required=True)
    p.add_argument("--step",type=float,choices=(1.,2.),default=2.)
    a=p.parse_args()
    out=a.output.resolve()
    if out.exists() or out.is_relative_to(ROOT):
        p.error("Use a new private directory outside the checkout")
    parent=parent_module()
    contract=ROOT/"frontend/src/worldBuilder/generation/regionalExpansion.ts"
    if parent.sha(contract)!=ROAD_CONTRACT_SHA:
        raise ValueError("Old two-way road contract changed; re-review width")
    if parent.sha(a.receipt)!=PREVIOUS_RECEIPT:
        raise ValueError("Previous joint receipt mismatch; re-review inputs")
    receipt=parent.load(a.receipt)
    for name in ("frame","strand","coast","elevation"):
        if parent.sha(getattr(a,name))!=receipt["privateInputs"][name]:
            raise ValueError("Prior joint input mismatch: "+name)
    frame,strand,coast,elev=map(parent.load,(a.frame,a.strand,a.coast,a.elevation))
    if (frame!=parent.FRAME or coast["frame"]!=frame or strand["sourceRevision"]!=parent.PIN or
        coast["frameRevision"]!=parent.PIN or any(x["activation"]!="inactive" for x in (coast,strand,receipt))):
        raise ValueError("Incompatible active/source frame")
    et=parent.module(a.elevation_tool,parent.ELEVATION_TOOL_SHA)
    terrain=et.Terrain(a.dem)
    if terrain.source_digest!=elev["source"]["rasterSha256"] or terrain.noaa!=elev["source"]["noaa"]:
        raise ValueError("DEM or datum receipt mismatch")
    mask=parent.Mask(coast)
    summary,rows,runs,overlays=audit(strand["connectedReference"]["points"],coast,terrain,et.Frame(frame),mask,a.step)
    if abs(summary["sourceLengthGameM"]-strand["connectedReference"]["lengthM"])>1e-6:
        raise ValueError("Source route coverage mismatch")
    summary.update({"priorReceiptSha256":PREVIOUS_RECEIPT,"sourceRevision":parent.PIN,
                    "roadContractSha256":ROAD_CONTRACT_SHA,
                    "inputSha256":{k:parent.sha(getattr(a,k)) for k in ("frame","strand","coast","elevation")},
                    "sourceAmbiguousCuts":len(strand["unresolvedCandidateZ"]),
                    "candidateNaturalVerticalScale":.125,"localDatum":terrain.noaa})
    out.mkdir(mode=0o700,parents=True)
    (out/"summary.json").write_text(json.dumps(summary,indent=2,allow_nan=False)+"\n")
    (out/"private-intervals.json").write_text(json.dumps({"activation":"inactive","bins":rows,"runs":runs},allow_nan=False))
    plot(out/"private-envelope.png",rows,runs,overlays,coast,summary)
    print(json.dumps(summary,indent=2))


if __name__=="__main__":
    main()

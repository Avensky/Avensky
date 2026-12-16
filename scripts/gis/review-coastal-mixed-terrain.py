#!/usr/bin/env python3
"""Private source-bound mixed 2/4 m ground tiles; offline seam geometry only.

No native LOD/streaming, roadway, bathymetry, fill, structures, navigation,
collision or installed-game mutation. Source-derived mesh stays private.
"""
import argparse
from collections import Counter,defaultdict
import importlib.util
import json
import math
from pathlib import Path
import numpy as np

ROOT=Path(__file__).resolve().parents[2]
def module(name,file):
    spec=importlib.util.spec_from_file_location(name,Path(__file__).with_name(file))
    m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
A=module("coastal_fetch","fetch-coastal-terrain-neighbors.py")
N=module("transport_review","review-strand-transport-neighbors.py")
U=A.U;P=U.P;W=U.S.W
M1_SHA="098063b615a9ebe90557e2bed77d5132199ef229d7ef9f45d1f83bf267272c15"
M6_SHA="87bf3226d2656bf8f710799facc5f41707dc400728deccdba6e9b6dd916e071b"
DEM_SHA="16c1db537973767df78171d6ec6a80d180b33cb146eb49ad3865830fb2c88e45"
DEM_CATALOG_SHA="be304092d02bbdb2c8ce60a31799ccfd97caeaaf7df7a67c5e4d7974ce40d2a3"
NOAA_DATUM_SHA="ad9cffd78510911ac7b495974872d5b3c22a3b60634231b32ceabbb6a27e5131"
INPUT_HASHES={
    "windows.json":"6c77b4fe2841cd83de94111d343eaad9cfc89b1c849bb8270c4f5784ea84d309",
    "transport/roads-layer.json":"fdea74364c1fcd84a1b57fc34b0e6f96ce66b4835fc9b794f61915c20bfe86a3",
    "transport/roads-private.geojson":"755274506dbdf1a0c26e67ce0dd04182359e218806caffe9f56562c98764de6f",
    "transport/roads-query.json":"20c8608367d8a4e83e89efeb24fb29ca56adf16ee96f6b76d3c6e92b0c4cff38",
    "transport/bike-layer.json":"38729134ad6ac03d82902710b4ee0401eb6aaf900548465be7bb28cd22ccf0ab",
    "transport/bike-private.geojson":"3d04ddfc7cfd0742d59dd65b31b2815decf8047f10ae5b4f47e54f0bf54dccae",
    "transport/bike-query.json":"00d99d84f8bcf493f2afd9b6dd4985d37ffdab7454d63420826fd3b6d2d03a40",
    "datum-probe-meta.json":"2e535178e839d44187587fce66ca209f4067ca5e06458c022e2fac8e59a1bf00",
    "vd-point-loma-MHW.json":"be250e39f1e1060da5d502746e09e975113957e74130df0733f840508989084b",
    "vd-point-loma-LMSL.json":"9d1b3fa672234144bc8fc396acf556d6de6952fef501316f4fdcf2fbbff87285",
    "vd-coronado-shore-MHW.json":"025bb361af7e423b2f20433459aa6f34045cf738cbb48e739dcb10c80003e0c3",
    "vd-coronado-shore-LMSL.json":"041381259b12dbdecc767e1cb84cbbe1669be6f97eb4c0c181699557f864840d",
}
SIZE=32
TRANSPORT_EXCLUSION=12. # screening distance only, not road width or clearance
STRUCTURE_EXCLUSION=20.


def datum_sensitivity(meta,sources,prior,station):
    pairs={}
    for area,p in meta.items():
        result={}
        for label in ("MHW","LMSL"):
            d=P.load(sources/f"vd-{area}-{label}.json")
            if (d["region"]!="WESTCOAST" or d["s_h_frame"]!="NAD83_2011" or d["t_h_frame"]!="IGS14" or
                d["s_v_frame"]!="NAVD88" or d["t_v_frame"]!=label or d["s_v_unit"]!="m" or d["t_v_unit"]!="m" or
                float(d["s_z"])!=0 or max(abs(float(v)-c) for v,c in zip((d["s_x"],d["s_y"]),p["nad83_2011"]))>1e-9):
                raise ValueError("VDatum source identity changed")
            h=-float(d["t_z"]);unc=float(d["uncertainty"])
            if not math.isfinite(h) or not math.isfinite(unc) or not .0<h<4. or not 0.<unc<1.:
                raise ValueError("Invalid local datum probe")
            result[label]={"NAVD88RealM":h,"reportedUncertaintyRealM":unc}
        if result["MHW"]["NAVD88RealM"]<=result["LMSL"]["NAVD88RealM"]:
            raise ValueError("Invalid tidal ordering")
        pairs[area]=result
    old=prior["datum"]["MHW"]
    sensitivity=max(station,old["heightNAVD88RangeM"][1]+old["reportedUncertaintyRangeM"][1],
          *(r["MHW"]["NAVD88RealM"]+r["MHW"]["reportedUncertaintyRealM"] for r in pairs.values()))
    return sensitivity,pairs


class LineReserve:
    """Closed rectangle contact by complete source edges, no decimation."""
    def __init__(self,a,b,padding):
        self.a=np.asarray(a);self.b=np.asarray(b)
        self.pad=np.broadcast_to(padding,(len(self.a),)).astype(float)
        if self.a.shape!=self.b.shape or self.a.ndim!=2 or self.a.shape[1]!=2 or not np.isfinite(self.a).all() or not np.isfinite(self.b).all() or not np.isfinite(self.pad).all() or (self.pad<0).any():
            raise ValueError("Invalid source reserve")
        self.lo=np.minimum(self.a,self.b)-self.pad[:,None]
        self.hi=np.maximum(self.a,self.b)+self.pad[:,None]

    @classmethod
    def from_rows(cls,rows,padding):
        e=N.Edges(rows)
        return cls(e.a,e.b,padding)

    def hits(self,box):
        lo=np.asarray(box[:2]);hi=np.asarray(box[2:])
        ids=np.flatnonzero(np.all(self.lo<=hi,axis=1)&np.all(self.hi>=lo,axis=1))
        return any(P.segment_hits_box(self.a[i],self.b[i],(*tuple(lo-self.pad[i]),*tuple(hi+self.pad[i]))) for i in ids)


def stencil_min(ground,box):
    t,f=ground.terrain,ground.frame
    west,dx,_,north,_,dy=t.geometry
    lon0,lat0=f.unproject(box[:2]);lon1,lat1=f.unproject(box[2:])
    c0,c1=sorted(math.floor((v-west)/dx-.5) for v in (lon0,lon1))
    r0,r1=sorted(math.floor((v-north)/dy-.5) for v in (lat0,lat1))
    if not (0<=r0 and r1+1<t.values.shape[0] and 0<=c0 and c1+1<t.values.shape[1]):
        raise ValueError("Invalid stencil after ground screen")
    sl=(slice(r0,r1+2),slice(c0,c1+2))
    if not t.valid[sl].all():raise ValueError("Invalid stencil after ground screen")
    return float(t.values[sl].min())


class Screen:
    def __init__(self,ground,cusp,roads,bikes,structures,threshold):
        self.g=ground;self.cusp=cusp;self.roads=roads;self.bikes=bikes
        self.structures=structures;self.threshold=threshold

    def reasons(self,box):
        reason=self.g.screen(box)
        if reason:return [reason]
        result=[]
        if stencil_min(self.g,box)<=self.threshold:result.append("datum-sensitivity")
        if self.cusp.hits(box):result.append("CUSP-margin-and-reported-accuracy-sensitivity")
        if self.roads.hits(box):result.append("road-source-proximity")
        if self.bikes.hits(box):result.append("bikeway-source-proximity")
        if self.structures.hits(box):result.append("structure-locator-proximity")
        return result

    def height(self,xz):return self.g.height(xz)


def piece_triangles(x,z,step,split):
    """Clockwise XZ two-triangle cell or midpoint-split perimeter fan."""
    a=(x,z);b=(x+step,z);c=(x,z+step);d=(x+step,z+step)
    if not any(split):return [(a,c,b),(b,c,d)]
    corners=(a,c,d,b);perimeter=[]
    for j,p in enumerate(corners):
        perimeter.append(p)
        if split[j]:
            q=corners[(j+1)%4];perimeter.append(((p[0]+q[0])//2,(p[1]+q[1])//2))
    center=(x+step//2,z+step//2)
    return [(center,p,q) for p,q in zip(perimeter,perimeter[1:]+perimeter[:1])]


def triangle_area(t):
    a,b,c=map(np.asarray,t)
    return -float(W.cross(b-a,c-a))/2


def edge_key(a,b):return tuple(sorted((a,b)))


def tile(screen,key,step,steps):
    tx,tz=key;x0,z0=tx*SIZE,tz*SIZE
    vertices={};faces=[];cells=set();held={};reason_counts=Counter();edges=Counter()
    centroid_errors=[]
    for x in range(x0,x0+SIZE,step):
        for z in range(z0,z0+SIZE,step):
            reasons=screen.reasons((x,z,x+step,z+step))
            if reasons:
                held[(x,z)]=reasons;reason_counts.update(reasons);continue
            cells.add((x,z))
            boundary=(x==x0,z+step==z0+SIZE,x+step==x0+SIZE,z==z0)
            nbrs=((tx-1,tz),(tx,tz+1),(tx+1,tz),(tx,tz-1))
            split=[at and steps.get(n)==step//2 for at,n in zip(boundary,nbrs)]
            triangles=piece_triangles(x,z,step,split)
            areas=[triangle_area(t) for t in triangles]
            if min(areas)<=0 or abs(sum(areas)-step*step)>1e-9:raise ValueError("Invalid tessellation area/winding")
            for t in triangles:
                for p in t:
                    if p not in vertices:
                        height=screen.height(p)
                        if not math.isfinite(height):raise ValueError("Nonfinite ground Y")
                        vertices[p]=height
                faces.append(t)
                edges.update(edge_key(a,b) for a,b in zip(t,t[1:]+t[:1]))
                mid=np.mean(t,axis=0)
                centroid_errors.append(abs(screen.height(mid)-sum(vertices[p] for p in t)/3))
    if max(edges.values(),default=0)>2:raise ValueError("Nonmanifold local edge")
    return {"key":key,"step":step,"vertices":vertices,"faces":faces,"cells":cells,"held":held,
            "reasons":reason_counts,"edges":edges,"centroidErrors":centroid_errors}


def boundary_cell(t,axis,high,station):
    x0,z0=np.array(t["key"])*SIZE;s=t["step"]
    if axis==0:return (x0+SIZE-s if high else x0,z0+math.floor((station-z0)/s)*s)
    return (x0+math.floor((station-x0)/s)*s,z0+SIZE-s if high else z0)


def seams(tiles):
    counts=Counter();delta=0.;naive=[];seen=set();by_pair=[]
    for key,t in tiles.items():
        tx,tz=key
        for axis,next_key in enumerate(((tx+1,tz),(tx,tz+1))):
            if next_key not in tiles:continue
            u=tiles[next_key];s=min(t["step"],u["step"])
            pair=Counter()
            fixed=(key[axis]+1)*SIZE
            start=key[1-axis]*SIZE
            for k in range(start,start+SIZE,s):
                p=(fixed,k) if axis==0 else (k,fixed)
                q=(fixed,k+s) if axis==0 else (k+s,fixed)
                edge=edge_key(p,q)
                a=boundary_cell(t,axis,True,k+s/2) in t["cells"]
                b=boundary_cell(u,axis,False,k+s/2) in u["cells"]
                if (t["edges"].get(edge,0)!=int(a) or u["edges"].get(edge,0)!=int(b)):
                    raise ValueError("Unexpected missing or extra seam edge")
                if a and b:
                    pair["joined"]+=1
                    for v in (p,q):delta=max(delta,abs(t["vertices"][v]-u["vertices"][v]))
                    if t["step"]!=u["step"]:
                        pair["mixedJoined"]+=1
                        coarse=t if t["step"]>u["step"] else u
                        cs=coarse["step"];k0=start+((k-start)//cs)*cs
                        k1=k0+cs;km=(k0+k1)//2
                        knots=[(fixed,j) if axis==0 else (j,fixed) for j in (k0,km,k1)]
                        ck=(tuple(coarse["key"]),axis,fixed,k0)
                        if ck not in seen:
                            seen.add(ck);v=coarse["vertices"]
                            naive.append(abs(v[knots[1]]-(v[knots[0]]+v[knots[2]])/2))
                else:pair["held"]+=1;pair["oneSided" if a!=b else "bothHeld"]+=1
            counts.update(pair);by_pair.append(dict(tile=key,neighbor=next_key,**pair))
    if delta>1e-9:raise ValueError("Independent mixed-grid seam heights differ")
    return {**counts,"pairs":len(by_pair),"maxExactSeamDeltaGameM":delta,
            "naiveMidpointCount":len(naive),"naiveMidpointMaxErrorGameM":max(naive,default=0.),
            "naiveMidpointMedianErrorGameM":float(np.median(naive)) if naive else 0.},by_pair


def ground_only_control(screen,tiles):
    """Numerical source-surface control; never emits held terrain geometry."""
    transport_only={"road-source-proximity","bikeway-source-proximity","structure-locator-proximity"}
    def supported(t,cell):
        return cell in t["cells"] or (cell in t["held"] and set(t["held"][cell])<=transport_only)
    opportunities=0;seen=set();errors=[]
    for key,t in tiles.items():
        tx,tz=key
        for axis,neighbor in enumerate(((tx+1,tz),(tx,tz+1))):
            if neighbor not in tiles:continue
            u=tiles[neighbor]
            if t["step"]==u["step"]:continue
            s=min(t["step"],u["step"]);cs=max(t["step"],u["step"])
            fixed=(key[axis]+1)*SIZE;start=key[1-axis]*SIZE
            for k in range(start,start+SIZE,s):
                if not (supported(t,boundary_cell(t,axis,True,k+s/2)) and
                        supported(u,boundary_cell(u,axis,False,k+s/2))):continue
                opportunities+=1;k0=start+((k-start)//cs)*cs
                ck=(key,axis,k0)
                if ck in seen:continue
                seen.add(ck)
                coords=[(fixed,j) if axis==0 else (j,fixed) for j in (k0,k0+cs//2,k0+cs)]
                a,mid,b=[screen.height(p) for p in coords]
                errors.append(abs(mid-(a+b)/2))
    ground_cells=sum(len(t["cells"])+sum(set(r)<=transport_only for r in t["held"].values()) for t in tiles.values())
    return {"geometryEmitted":False,"groundOnlySupportedCells":ground_cells,
            "groundOnlyMixedSeamHalfEdges":opportunities,"coarseMidpointProbes":len(errors),
            "naiveMedianErrorGameM":float(np.median(errors)) if errors else None,
            "naiveP95ErrorGameM":float(np.quantile(errors,.95)) if errors else None,
            "naiveMaxErrorGameM":max(errors,default=0.)}


def build(screen,cfg):
    steps={tuple(r["index"]):r["step"] for r in cfg["tiles"]}
    tiles={key:tile(screen,key,step,steps) for key,step in steps.items()}
    metrics,details=seams(tiles)
    global_edges=Counter()
    for t in tiles.values():global_edges.update(t["edges"])
    if max(global_edges.values(),default=0)>2:raise ValueError("Non-manifold cross-tile edge")
    return tiles,metrics,details


def metrics(tiles):
    ys=[y for t in tiles for y in t["vertices"].values()]
    return {"yRangeGameM":[min(ys),max(ys)] if ys else None,"tiles":len(tiles),"tilesWithGeometry":sum(bool(t["faces"]) for t in tiles),
            "cells":sum(len(t["cells"])+len(t["held"]) for t in tiles),
            "eligibleCells":sum(len(t["cells"]) for t in tiles),"heldCells":sum(len(t["held"]) for t in tiles),
            "eligibleAreaGameM2":sum(len(t["cells"])*t["step"]**2 for t in tiles),
            "heldAreaGameM2":sum(len(t["held"])*t["step"]**2 for t in tiles),
            "triangles":sum(len(t["faces"]) for t in tiles),
            "reasonCells":dict(sum((t["reasons"] for t in tiles),Counter())),
            "centroidErrorMaxGameM":max((e for t in tiles for e in t["centroidErrors"]),default=0.),
            "centroidErrorMedianGameM":float(np.median([e for t in tiles for e in t["centroidErrors"]])) if any(t["faces"] for t in tiles) else None}


def mesh_receipt(tiles):
    result=[]
    for key,t in tiles.items():
        nodes=sorted(t["vertices"]);ids={p:i for i,p in enumerate(nodes)}
        result.append({"tile":key,"step":t["step"],"vertices":[[x,t["vertices"][x,z],z] for x,z in nodes],
                       "faces":[[ids[p] for p in f] for f in t["faces"]]})
    return {"activation":"inactive","tiles":result}


def verify_mesh(payload,tiles):
    """Readback check of saved private mesh, not a runtime terrain/collider API."""
    if payload.get("activation")!="inactive" or len(payload.get("tiles",[]))!=len(tiles):
        raise ValueError("Private mesh scope mismatch")
    seen=set();global_vertices={};edges=Counter();face_count=0;area=0.
    for r in payload["tiles"]:
        key=tuple(r["tile"])
        if key in seen or key not in tiles or r["step"]!=tiles[key]["step"]:
            raise ValueError("Private mesh tile mismatch")
        seen.add(key);t=tiles[key]
        expected=t["vertices"]
        v=np.asarray(r["vertices"],dtype=float).reshape(-1,3)
        if not np.isfinite(v).all() or len(v)!=len(expected):raise ValueError("Invalid mesh vertices")
        by_xz={(float(x),float(z)):float(y) for x,y,z in v}
        if by_xz!=expected:raise ValueError("Serialized mesh vertex mismatch")
        for k,h in by_xz.items():
            if k in global_vertices and global_vertices[k]!=h:raise ValueError("Serialized seam vertex disagreement")
            global_vertices[k]=h
        tile_area=0.
        if len(r["faces"])!=len(t["faces"]):raise ValueError("Serialized face count mismatch")
        for face,expected_face in zip(r["faces"],t["faces"]):
            if len(face)!=3 or any(type(i)!=int or i<0 or i>=len(v) for i in face) or len(set(face))!=3:
                raise ValueError("Invalid saved face")
            actual=v[face];xz=tuple((float(x),float(z)) for x,y,z in actual)
            if xz!=expected_face:raise ValueError("Serialized face identity changed")
            normal=np.cross(actual[1]-actual[0],actual[2]-actual[0])
            if normal[1]<=0:raise ValueError("Non-upward saved face")
            tile_area+=normal[1]/2
            edges.update(edge_key(a,b) for a,b in zip(xz,xz[1:]+xz[:1]))
            face_count+=1
        if abs(tile_area-len(t["cells"])*t["step"]**2)>1e-9:raise ValueError("Saved tile area mismatch")
        area+=tile_area
    if max(edges.values(),default=0)>2:raise ValueError("Nonmanifold saved mesh")
    return {"trianglesReadBack":face_count,"projectedAreaGameM2":area,"distinctXZVertices":len(global_vertices),
            "maxSerializedEdgeIncidence":max(edges.values(),default=0)}


def plot(path,cfg,tiles,cusp,roads,bikes,coast):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from matplotlib.collections import PolyCollection,LineCollection
    def plot_area(r):return "Point Loma" if r["area"].startswith("Point Loma") else r["area"]
    areas=list(dict.fromkeys(plot_area(r) for r in cfg["tiles"]));fig,axs=plt.subplots(1,len(areas),figsize=(15,5.6))
    values=[y for t in tiles.values() for y in t["vertices"].values()]
    if not values:raise ValueError("No eligible terrain geometry")
    artist=None
    for ax,area in zip(axs,areas):
        ts=[tiles[tuple(t["index"])] for t in cfg["tiles"] if plot_area(t)==area]
        polygons=[];ys=[];held=[]
        for t in ts:
            polygons.extend(t["faces"]);ys.extend(sum(t["vertices"][p] for p in f)/3 for f in t["faces"])
            s=t["step"];held.extend([((x,z),(x+s,z),(x+s,z+s),(x,z+s)) for x,z in t["held"]])
        ax.add_collection(PolyCollection(held,facecolors="#ddd7cf",edgecolors="#f4f1ed",linewidths=.22,alpha=.6))
        artist=PolyCollection(polygons,array=np.asarray(ys),cmap="terrain",clim=(min(values),max(values)),edgecolors="#263842",linewidths=.15)
        ax.add_collection(artist)
        ax.add_collection(LineCollection([r["xz"] for r in roads],colors="#a8483d",linewidths=.55,alpha=.7))
        ax.add_collection(LineCollection([r["xz"] for r in bikes],colors="#285ab8",linewidths=.65,alpha=.8))
        ax.add_collection(LineCollection(np.stack((cusp.a,cusp.b),axis=1),colors="#1aa2b0",linewidths=.7,alpha=.8))
        ax.add_collection(LineCollection(W.coast_edges(coast),colors="#345977",linewidths=.65,alpha=.75))
        x0,z0=np.min([t["key"] for t in ts],axis=0)*SIZE;x1,z1=(np.max([t["key"] for t in ts],axis=0)+1)*SIZE
        ax.set(xlim=(x0-3,x1+3),ylim=(z1+3,z0-3),aspect="equal",title=area,xlabel="Game X",ylabel="Game Z")
    fig.suptitle("PRIVATE — independent 2/4 m natural terrain (gray held); road, bike and shore references unchanged")
    fig.subplots_adjust(top=.86,right=.91,wspace=.32,bottom=.12)
    fig.colorbar(artist,cax=fig.add_axes([.925,.2,.018,.53]),label="Candidate Y (game m; local MSL anchor)")
    fig.savefig(path,dpi=150);plt.close(fig)


def plot_seam_detail(path,payload):
    """Private readback detail of an actual common mixed-resolution edge."""
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from matplotlib.collections import PolyCollection
    rows={}
    for r in payload["tiles"]:
        v={(x,z):y for x,y,z in r["vertices"]}
        faces=[tuple((r["vertices"][i][0],r["vertices"][i][2]) for i in f) for f in r["faces"]]
        edges=Counter(edge_key(a,b) for f in faces for a,b in zip(f,f[1:]+f[:1]))
        rows[tuple(r["tile"])]=(r["step"],v,faces,edges)
    selected=None
    for key,a in rows.items():
        for axis,nbr in enumerate(((key[0]+1,key[1]),(key[0],key[1]+1))):
            b=rows.get(nbr)
            if b is None or a[0]==b[0]:continue
            fixed=(key[axis]+1)*SIZE;fine=min(a[0],b[0]);cs=max(a[0],b[0])
            start=key[1-axis]*SIZE
            for k in range(start,start+SIZE,fine):
                p=(fixed,k) if axis==0 else (k,fixed)
                q=(fixed,k+fine) if axis==0 else (k+fine,fixed)
                if a[3].get(edge_key(p,q))==b[3].get(edge_key(p,q))==1:
                    selected=(a,b,axis,fixed,k,p,q,cs,start);break
            if selected:break
        if selected:break
    if selected is None:return False
    a,b,axis,fixed,k,p,q,cs,start=selected
    coarse=a if a[0]>b[0] else b
    k0=start+((k-start)//cs)*cs;knots=[k0,k0+cs/2,k0+cs]
    xz=[(fixed,j) if axis==0 else (j,fixed) for j in knots]
    ys=[coarse[1][v] for v in xz]
    fig,(plan,height)=plt.subplots(1,2,figsize=(10.5,4.8))
    center=(np.asarray(p)+np.asarray(q))/2
    for r,color in ((a,"#e6a654" if a[0]==cs else "#69a9d4"),(b,"#e6a654" if b[0]==cs else "#69a9d4")):
        fs=[f for f in r[2] if np.linalg.norm(np.mean(f,axis=0)-center)<12]
        plan.add_collection(PolyCollection(fs,facecolors=color,edgecolors="#253536",linewidths=.55,label=f"{r[0]} game-m grid"))
    plan.plot(*np.array([p,q]).T,c="#177342",lw=3,label="Admitted exact seam half-edge")
    plan.set(xlim=(center[0]-8,center[0]+8),ylim=(center[1]+8,center[1]-8),aspect="equal",xlabel="Game X",ylabel="Game Z",title="Readback mesh; absent cells held")
    plan.legend(loc="best",fontsize=7)
    station=np.asarray(knots)-k0
    height.plot(station,ys,"o-",c="#177342",label="Coarse boundary source knots")
    height.plot([0,cs],[ys[0],ys[-1]],"--",c="#aa4032",label="Naive coarse interpolation")
    height.axvspan(k-k0,k-k0+min(a[0],b[0]),alpha=.15,color="#177342",label="Both sides eligible")
    error=abs(ys[1]-(ys[0]+ys[2])/2)
    height.set(xlabel="Along seam (game m)",ylabel="Candidate Y (game m)",title=f"Naive midpoint error {error:.3f} game m")
    height.legend(loc="best",fontsize=7)
    fig.suptitle("PRIVATE — actual mixed-grid seam; no native LOD or collision claim")
    fig.tight_layout();fig.savefig(path,dpi=150);plt.close(fig)
    return True


def main():
    p=argparse.ArgumentParser(description=__doc__)
    for k in ("frame","coast","elevation","m1-summary","m3-summary","m6-summary","dem","elevation-tool","prior-sources","sources","output"):
        p.add_argument("--"+k,type=Path,required=True)
    a=p.parse_args();out=a.output.resolve()
    if out.exists() or out.is_relative_to(ROOT) or any(x.resolve().is_relative_to(ROOT) for x in
        (a.coast,a.elevation,a.m1_summary,a.m3_summary,a.m6_summary,a.dem,a.prior_sources,a.sources)):
        p.error("Use private inputs and a new private output outside checkout")
    for path,sha in ((a.frame,A.F.FRAME_SHA),(a.m1_summary,M1_SHA),(a.m3_summary,U.S.M3_SHA),(a.m6_summary,M6_SHA)):
        U.S.checked(path,sha)
    prev=P.load(a.m1_summary);m3=P.load(a.m3_summary)
    for name,path in (("coast",a.coast),("elevation",a.elevation)):
        U.S.checked(path,prev["privateInputs"][name])
    for name,digest in INPUT_HASHES.items():U.S.checked(a.sources/name,digest)
    for name in ("cusp-native-nad83.geojson","cusp-wgs84.geojson","bridge-private.geojson"):
        U.S.checked(a.prior_sources/name,m3["sourceHashes"][name])
    U.S.checked(a.dem/"terrain.tif",DEM_SHA)
    U.S.checked(a.dem/"source-catalog.json",DEM_CATALOG_SHA)
    U.S.checked(a.dem/"noaa-datum.json",NOAA_DATUM_SHA)
    et=P.module(a.elevation_tool,P.ELEVATION_TOOL_SHA);f=P.load(a.frame);frame=et.Frame(f);terrain=et.Terrain(a.dem)
    if terrain.source_digest!=DEM_SHA or terrain.noaa!=prev["localDatum"] or frame.horizontal!=.125 or frame.vertical!=.125:
        raise ValueError("DEM/datum/frame changed")
    coast=P.load(a.coast);ground=P.Ground(terrain,frame,P.Mask(coast))
    cfg=P.load(a.sources/"windows.json");points=A.window_points(cfg)
    A.F.MARGIN=A.QUERY_PADDING
    env=A.F.envelope(points,f)
    rload=lambda n:P.load(a.sources/"transport"/n)
    if any(rload(k+"-query.json")["envelope"]!=env for k in ("roads","bike")):raise ValueError("Source query scope changed")
    roads=U.paths(rload("roads-private.geojson"),frame,rload("roads-layer.json"),rload("roads-query.json"))
    bikes=N.bikeways(rload("bike-private.geojson"),rload("bike-layer.json"),rload("bike-query.json"),frame)
    cusp,cmeta=U.S.M.build_lines(P.load(a.prior_sources/"cusp-native-nad83.geojson"),P.load(a.prior_sources/"cusp-wgs84.geojson"),frame,20.)
    upper,pairs=datum_sensitivity(P.load(a.sources/"datum-probe-meta.json"),a.sources,m3,terrain.mhw)
    bp=P.load(a.prior_sources/"bridge-private.geojson")
    structures=frame.project(np.asarray([r["geometry"]["coordinates"] for r in bp["features"]],dtype=float))
    screen=Screen(ground,LineReserve(cusp.a,cusp.b,ground.margin+cusp.accuracy),
          LineReserve.from_rows(roads,TRANSPORT_EXCLUSION+ground.margin),LineReserve.from_rows(bikes,TRANSPORT_EXCLUSION+ground.margin),
          LineReserve(structures,structures,STRUCTURE_EXCLUSION),upper)
    tiles,seam,details=build(screen,cfg)
    labels={tuple(t["index"]):t["area"] for t in cfg["tiles"]}
    areas={name:metrics([t for k,t in tiles.items() if labels[k]==name]) for name in dict.fromkeys(labels.values())}
    summary={"activation":"inactive","worldSourceRevision":P.PIN,"priorM1Sha256":M1_SHA,"priorM3Sha256":U.S.M3_SHA,"priorM6Sha256":M6_SHA,
             "sourceHashes":INPUT_HASHES,"demSha256":DEM_SHA,"demCatalogueSha256":DEM_CATALOG_SHA,"noaaDatumSha256":NOAA_DATUM_SHA,"horizontalScale":.125,"candidateNaturalVerticalScale":.125,
             "localDatum":terrain.noaa,"localVDatumProbes":pairs,"datumSensitivityMHWNAVD88RealM":upper,
             "maskMarginGameM":ground.margin,"transportProximityGameM":TRANSPORT_EXCLUSION+ground.margin,
             "structureLocatorProximityGameM":STRUCTURE_EXCLUSION,"roadFeatureCount":len(roads),"bikeFeatureCount":len(bikes),
             "groundOnlyNumericalControl":ground_only_control(screen,tiles),
             "metrics":metrics(list(tiles.values())),"areas":areas,
             "resolutions":{str(step):metrics([t for t in tiles.values() if t["step"]==step]) for step in (2,4)},"seams":seam,"installed":False,
             "roadOrStructureAssigned":False,"nativeStreamingValidated":False}
    out.mkdir(mode=0o700,parents=True)
    mesh=out/"private-mixed-land-mesh.json";mesh.write_text(json.dumps(mesh_receipt(tiles),separators=(",",":"),allow_nan=False)+"\n")
    summary["privateMeshSha256"]=P.sha(mesh)
    payload=P.load(mesh)
    summary["meshReadback"]=verify_mesh(payload,tiles)
    summary["privateMixedSeamDetailProduced"]=plot_seam_detail(out/"private-seam-detail.png",payload)
    (out/"private-seams.json").write_text(json.dumps(details,indent=2)+"\n")
    plot(out/"private-overlay.png",cfg,tiles,cusp,roads,bikes,coast)
    (out/"summary.json").write_text(json.dumps(summary,indent=2,allow_nan=False)+"\n")
    print(json.dumps(summary,indent=2,allow_nan=False))


if __name__=="__main__":main()

#!/usr/bin/env python3
"""Private geography-only integration: exact coastline mask, NAVD88 terrain,
road footprint diagnostics and independently tessellated dry-land tiles.

No road deck, structure, native collision, water bed, layout or save is emitted.
Outputs must be outside the checkout. Excluded cells are holes, not sea level.
"""
import argparse
from bisect import bisect_right
from collections import Counter, defaultdict
import hashlib
import importlib.util
import json
import math
from pathlib import Path
import sys

import numpy as np


ROOT = Path(__file__).resolve().parents[2]
PIN = "8936913b77ce71f693213561c2d261402719a2d1"
FRAME = {"bounds": [-117.43, 31.795, -116.475, 33.255],
         "origin": [-117.163, 32.716], "horizontalScale": .125, "verticalScale": .28}
ELEVATION_TOOL_SHA = "fc3fcc9a29161e21f148fc9c8074ad3f522b1861ca84db0048312cfbde667f5b"
STREET_TOOL_SHA = "e4fccfe2dd01e7e7c13edda07c79ea1be6acb2751980a39f24aecf44da49c08c"


def load(path):
    return json.loads(path.read_bytes())


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def module(path, digest):
    if sha(path) != digest:
        raise ValueError("Unreviewed child tool version")
    spec = importlib.util.spec_from_file_location("review_child_" + digest[:8], path)
    result = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = result
    spec.loader.exec_module(result)
    return result


def validate(frame_path, strand_path, coast, elevation, freeway, freeway_source):
    frame, strand = load(frame_path), load(strand_path)
    if frame != FRAME or coast["frame"] != frame or freeway["frame"] != frame:
        raise ValueError("Frame mismatch")
    if strand["sourceRevision"] != PIN or coast["frameRevision"] != PIN:
        raise ValueError("Shared world revision mismatch")
    if strand["worldScale"] != .125 or any(v.get("activation") != "inactive" for v in (strand, coast, freeway)):
        raise ValueError("Only inactive source references may be used")
    if coast["sourceSha256"]["frame"] != sha(frame_path):
        raise ValueError("Coast frame bytes mismatch")
    eframe, source = elevation["frame"], elevation["source"]
    if (eframe["origin"] != frame["origin"] or eframe["horizontalScale"] != .125 or
        eframe["candidateVerticalScale"] != .125 or eframe["existingVerticalScale"] != .28 or
        source["datum"] != "NAVD88" or source["noaa"]["station"] != "9410170" or
        source["noaa"]["datum"] != "NAVD88" or elevation["status"] != "review-only-not-installed"):
        raise ValueError("Unverified elevation scale or datum")
    digests = source["inputSha256"]
    if digests["frame"] != sha(frame_path) or digests["strand_audit"] != sha(strand_path):
        raise ValueError("Elevation receipt is stale")
    for name in ("coast", "bays"):
        if not coast["sourceSha256"][name] == digests[name] == strand["sourceSha256"][name]:
            raise ValueError("Shared coastal source mismatch")
    if digests["freeway"] != strand["sourceSha256"]["freeways"]:
        raise ValueError("Elevation audit freeway source mismatch")
    # The directed graph has a different acquisition schema than the older
    # centerline audit. Never equate their feature IDs or digests.
    expected = {"Roads_Freeway.geojson", "Roads_Highway.geojson",
                "Roads_Freeway_Ramp.geojson", "Roads_Freeway_Transition.geojson"}
    if set(freeway["sourceSHA256"]) != expected or not freeway["widthDiagnostics"]:
        raise ValueError("Incomplete directed freeway schema")
    if any(sha(freeway_source / name) != digest for name, digest in freeway["sourceSHA256"].items()):
        raise ValueError("Directed freeway source bytes mismatch")
    native_path = ROOT / "frontend/src/worldBuilder/generation/southBayNativeTerrain.json"
    if elevation["nativeTerrainReview"]["sourceSha256"] != sha(native_path):
        raise ValueError("Native tile review is not bound to this checkout")
    return frame, strand


def overlap(a, b):
    return a[0] <= b[2] and b[0] <= a[2] and a[1] <= b[3] and b[1] <= a[3]


def inside(p, ring):
    x, z = p
    return sum(min(a[1], b[1]) <= z < max(a[1], b[1]) and
               x < a[0] + (z-a[1])*(b[0]-a[0])/(b[1]-a[1])
               for a, b in zip(ring, ring[1:])) % 2 == 1


def segment_hits_box(a, b, box):
    """Closed segment vs closed axis-aligned box (including touch)."""
    lo, hi = 0., 1.
    for j in range(2):
        d = b[j]-a[j]
        if d == 0:
            if not box[j] <= a[j] <= box[j+2]:
                return False
            continue
        p, q = sorted(((box[j]-a[j])/d, (box[j+2]-a[j])/d))
        lo, hi = max(lo,p), min(hi,q)
        if lo > hi:
            return False
    return True


def polygon_hits_box(item, box):
    if not overlap(item["bounds"], box):
        return False
    rings = item["rings"]
    if any(segment_hits_box(a,b,box) for r in rings for a,b in zip(r,r[1:])):
        return True
    # With no boundary hit, connected rectangle is wholly inside or outside.
    p = box[:2]
    return inside(p,rings[0]) and not any(inside(p,r) for r in rings[1:])


class PreparedPolygon:
    """Vectorized bounding-box rejection, exact segment/rectangle test."""
    def __init__(self, item):
        self.item=item
        self.rings=[np.asarray(r,dtype=float) for r in item["rings"]]
        self.a=np.concatenate([r[:-1] for r in self.rings])
        self.b=np.concatenate([r[1:] for r in self.rings])
        self.lo=np.minimum(self.a,self.b)
        self.hi=np.maximum(self.a,self.b)

    def hits(self, box):
        if not overlap(self.item["bounds"],box):
            return False
        indices=np.flatnonzero((self.lo[:,0]<=box[2]) & (self.hi[:,0]>=box[0]) &
                               (self.lo[:,1]<=box[3]) & (self.hi[:,1]>=box[1]))
        if any(segment_hits_box(self.a[i],self.b[i],box) for i in indices):
            return True
        x,z=box[:2]
        def in_ring(r):
            a,b=r[:-1],r[1:]
            hit=(np.minimum(a[:,1],b[:,1])<=z)&(z<np.maximum(a[:,1],b[:,1]))
            a,b=a[hit],b[hit]
            return bool(np.count_nonzero(x<a[:,0]+(z-a[:,1])*(b[:,0]-a[:,0])/(b[:,1]-a[:,1]))%2)
        return in_ring(self.rings[0]) and not any(in_ring(r) for r in self.rings[1:])


class Mask:
    def __init__(self, coast):
        self.domain = coast["domain"]
        self.bands = coast["bands"]
        self.ends = [b["z1"] for b in self.bands]
        if (not self.bands or self.bands[0]["z0"] != self.domain[1] or
            self.ends[-1] != self.domain[3] or
            any(b["z0"] >= b["z1"] for b in self.bands) or
            any(a["z1"] != b["z0"] for a,b in zip(self.bands,self.bands[1:]))):
            raise ValueError("Non-contiguous coast bands")
        self.horizontal = coast["horizontalEdges"]
        self.bays = [PreparedPolygon(r) for r in coast["bayLabels"]]
        self.wetlands = [PreparedPolygon(r) for r in coast["wetlands"]]

    def land(self, box):
        x0,z0,x1,z1 = box
        a,b,c,d = self.domain
        if not (a < x0 <= x1 < c and b < z0 <= z1 < d):
            return False
        first = max(0,bisect_right(self.ends,z0)-1)
        for band in self.bands[first:]:
            if band["z0"] > z1:
                break
            if band["z1"] < z0:
                continue
            ts = [(z-band["z0"])/(band["z1"]-band["z0"])
                  for z in (max(z0,band["z0"]),min(z1,band["z1"]))]
            # An affine span reaches its extrema at the interval endpoints.
            if not any(kind == "land" and all(l0+(l1-l0)*t < x0 <= x1 < r0+(r1-r0)*t
                                                for t in ts)
                       for l0,r0,l1,r1,kind in band["spans"]):
                return False
        return not any(z0 <= z <= z1 and x0 <= right and left <= x1
                       for left,right,z in self.horizontal)

    def reason(self, box):
        if not self.land(box):
            return "coast-or-outside"
        if any(item.hits(box) for item in self.bays):
            return "bay-reference"
        if any(item.hits(box) for item in self.wetlands):
            return "wetland-reference"
        return None


class Ground:
    """Candidate height is local MSL relative, never interpreted as deck Y."""
    def __init__(self, terrain, frame, mask):
        self.terrain, self.frame, self.mask = terrain, frame, mask
        # The full bilinear stencil can extend one source pixel from a sample.
        self.margin = 1.25 + max(abs(terrain.geometry[1]*frame.factor[0]),
                                 abs(terrain.geometry[5]*frame.factor[1]))

    def screen(self, box):
        t, f = self.terrain,self.frame
        x0,z0,x1,z1 = box
        reason = self.mask.reason((x0-self.margin,z0-self.margin,x1+self.margin,z1+self.margin))
        if reason:
            return reason
        west,dx,_,north,_,dy = t.geometry
        lon0,lat0 = f.unproject((x0,z0))
        lon1,lat1 = f.unproject((x1,z1))
        col0,col1 = [math.floor((lon-west)/dx-.5) for lon in sorted((lon0,lon1))]
        row0,row1 = sorted(math.floor((lat-north)/dy-.5) for lat in (lat0,lat1))
        if min(col0,row0)<0 or row1+1>=t.values.shape[0] or col1+1>=t.values.shape[1]:
            return "outside-dem"
        sl = (slice(row0,row1+2),slice(col0,col1+2))
        if not t.valid[sl].all():
            return "invalid-dem"
        if (t.values[sl] <= t.mhw).any():
            return "below-local-high-water"
        return None

    def height(self, p):
        raw,_ = self.terrain.sample(self.frame.unproject(p))
        if raw is None:
            raise ValueError("Missing height after screen")
        return (raw-self.terrain.msl)*.125


def tile(ground, tx, tz, size, step):
    """Independent tile mesh with integer global lattice keys. No hole bridging."""
    n = size//step
    vertices, faces, cells, held = {}, [], set(), Counter()
    for iz in range(tz*n,(tz+1)*n):
        for ix in range(tx*n,(tx+1)*n):
            x,z = ix*step,iz*step
            reason = ground.screen((x,z,x+step,z+step))
            if reason:
                held[reason]+=1
                continue
            keys = [(ix,iz),(ix+1,iz),(ix,iz+1),(ix+1,iz+1)]
            for key in keys:
                if key not in vertices:
                    p = tuple(v*step for v in key)
                    height=ground.height(p)
                    if not math.isfinite(height):
                        raise ValueError("Non-finite candidate terrain height")
                    vertices[key] = height
            a,b,c,d = keys
            faces.extend([(a,c,b),(b,c,d)])
            cells.add((ix,iz))
    return vertices,faces,cells,held


def shared_seams(tiles, n):
    count, delta, held = 0,0.,0
    for (tx,tz),(v,_,c,_) in tiles.items():
        for axis,neighbour in enumerate(((tx+1,tz),(tx,tz+1))):
            if neighbour not in tiles:
                continue
            w,_,d,_ = tiles[neighbour]
            for i in range(n):
                a = ((tx+1)*n-1,tz*n+i) if axis==0 else (tx*n+i,(tz+1)*n-1)
                b = (a[0]+(axis==0),a[1]+(axis==1))
                if a not in c or b not in d:
                    held+=1
                    continue
                keys = [b,(b[0]+(axis==1),b[1]+(axis==0))]
                for k in keys:
                    delta=max(delta,abs(v[k]-w[k]))
                count+=1
    if delta>1e-9:
        raise ValueError("Candidate shared seam mismatch")
    return {"joinedCellEdges":count,"heldCellEdges":held,"maxYDeltaGameM":delta}


def native_nodes(elevation, mask):
    groups=defaultdict(list)
    for records in elevation["nativeTerrainReview"]["tiles"].values():
        for r in records:
            groups[tuple(r["xz"])].append(r)
    repeated=[v for v in groups.values() if len(v)>1]
    deltas=[]; held=0
    for records in repeated:
        x,z=records[0]["xz"]
        if mask.reason((x,z,x,z)) or any(r["status"]!="bare-earth-review" for r in records):
            held+=1
            continue
        vals=[r["uniformY"] for r in records]
        deltas.append(max(vals)-min(vals))
    if max(deltas,default=0.)>1e-9:
        raise ValueError("Native sample plan duplicate mismatch")
    return {"uniqueNodes":len(groups),"repeatedNodes":len(repeated),
            "comparableRepeatedNodes":len(deltas),"heldRepeatedNodes":held,
            "maxYDeltaGameM":max(deltas,default=None)}


def road_screen(ground, lines, width):
    # Reuse the parent arclength sampler. Probe ground only, never infer a deck.
    sampler=module(ROOT/"scripts/gis/review-coastal-road-footprints.py",
                   sha(ROOT/"scripts/gis/review-coastal-road-footprints.py"))
    cnt=Counter()
    for line in lines:
        for x,z,nx,nz in sampler.sample(line,step=2.):
            cnt["stations"]+=1
            reasons=[]
            for k in (-width/2,0,width/2):
                a,b=x+k*nx,z+k*nz
                reasons.append(ground.screen((a,b,a,b)))
            if not any(reasons):
                cnt["allThreeDryGround"]+=1
            else:
                cnt["held"]+=1
                for reason in set(reasons)-{None}:
                    cnt[reason]+=1
    return dict(cnt)


def overlay(path, coast, strand, circuit, freeway, tiles, size, step):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from matplotlib.collections import PolyCollection
    fig,ax=plt.subplots(figsize=(12,10))
    polygons=[]
    for b in coast["bands"]:
        for l0,r0,l1,r1,kind in b["spans"]:
            if kind=="land":
                polygons.append([(l0,b["z0"]),(r0,b["z0"]),(r1,b["z1"]),(l1,b["z1"])])
    ax.set_facecolor("#396777")
    ax.add_collection(PolyCollection(polygons,facecolors="#dedfc5",edgecolors="none",antialiased=False))
    for name,runs in freeway["corridors"].items():
        for r in runs:
            ax.plot(*zip(*r["pointsXZ"]),color="#7450ab",lw=.7)
    ax.plot(*zip(*strand["connectedReference"]["points"]),color="#bd522b",lw=1.1,label="SR-75 reference")
    ax.plot(*zip(*circuit),color="#1f7b52",lw=1,label="Street circuit reference")
    from matplotlib.colors import Normalize
    heights=[v for verts,_,_,_ in tiles.values() for v in verts.values()]
    norm=Normalize(vmin=min(heights,default=0),vmax=max(heights,default=1))
    col=None
    for (tx,tz),(vertices,faces,cells,_) in tiles.items():
        if cells:
            col=PolyCollection([[(ix*step,iz*step) for ix,iz in face] for face in faces],
                               array=np.asarray([sum(vertices[k] for k in face)/3 for face in faces]),
                               cmap="viridis",norm=norm,edgecolors="none",antialiased=False)
            ax.add_collection(col)
        ax.add_patch(plt.Rectangle((tx*size,tz*size),size,size,fill=False,ec="#101010",lw=.95))
    x0,z0,x1,z1=coast["domain"]
    ax.set(xlim=(x0,x1),ylim=(z1,z0),aspect="equal",xlabel="Game X (m)",ylabel="Game Z (m)")
    ax.set_title("Private, inactive geography review | purple: freeway reference; black: land-test tiles")
    if col is not None:
        fig.colorbar(col,ax=ax,shrink=.65,label="Candidate bare-earth Y (game m, local MSL anchor)")
    ax.legend(loc="lower left")
    fig.savefig(path,dpi=140,bbox_inches="tight")
    plt.close(fig)


def main():
    p=argparse.ArgumentParser(description=__doc__)
    for name in ("frame","strand","coast","elevation","freeway","dem","elevation-tool",
                 "street-tool","street-source","street-spec","freeway-source","windows","output"):
        p.add_argument("--"+name,type=Path,required=True)
    a=p.parse_args()
    out=a.output.resolve()
    if out.is_relative_to(ROOT) or out.exists():
        p.error("Use a new private output directory outside the checkout")
    coast,elev,freeway=map(load,(a.coast,a.elevation,a.freeway))
    frame,strand=validate(a.frame,a.strand,coast,elev,freeway,a.freeway_source)
    et=module(a.elevation_tool,ELEVATION_TOOL_SHA)
    terrain=et.Terrain(a.dem)
    if terrain.source_digest!=elev["source"]["rasterSha256"] or terrain.noaa!=elev["source"]["noaa"]:
        raise ValueError("Raw DEM or NOAA datum does not match elevation review")
    st=module(a.street_tool,STREET_TOOL_SHA)
    spec=load(a.street_spec)
    street=st.run(load(a.street_source),frame,spec["checkpoints"],
                  spec.get("protectedIds",[]),spec.get("accessJunctions",[]))
    sampler=module(ROOT/"scripts/gis/review-coastal-road-footprints.py",
                   sha(ROOT/"scripts/gis/review-coastal-road-footprints.py"))
    circuit=sampler.connected_circuit(street)
    mask=Mask(coast); ground=Ground(terrain,et.Frame(frame),mask)
    cfg=load(a.windows)
    size,step=cfg["tileSize"],cfg["step"]
    if type(size)!=int or type(step)!=int or not 1<=step<=size<=128 or size%step:
        raise ValueError("Invalid lattice")
    coords={tuple(t) for t in cfg["tiles"]}
    if not coords or len(coords)>64 or any(len(t)!=2 or any(type(x)!=int for x in t) for t in coords):
        raise ValueError("Invalid private tile list")
    tiles={t:tile(ground,*t,size,step) for t in sorted(coords)}
    held=Counter()
    for v,f,c,h in tiles.values():
        held.update(h)
    roads={"strand":road_screen(ground,[strand["connectedReference"]["points"]],12),
           "circuit":road_screen(ground,[circuit],8)}
    for name,runs in freeway["corridors"].items():
        # Mainline width varies; use each existing section's width only where
        # mapped. Other corridors/ramps remain source references in overlay.
        fits=[r for r in freeway["authoredSectionFits"] if r["status"]=="reference-only"
              and r["id"].startswith(name.split()[0].lower().replace("-","")+"-")
              and r["id"].split("-")[1]=={"NB":"north","SB":"south","EB":"east","WB":"west"}.get(name.split()[-1])]
        if fits:
            counts=Counter()
            for r in fits:
                counts.update(road_screen(ground,[r["pointsXZ"]],r["width"]))
            roads[name]=dict(counts)
    elevations=[y for v,_,_,_ in tiles.values() for y in v.values()]
    if not elevations:
        raise ValueError("No supported terrain cells; retain all holds")
    summary={"activation":"inactive","sourceRevision":PIN,"frame":frame,
             "candidateNaturalVerticalScale":.125,"localDatum":terrain.noaa,
             "privateInputs":{k:sha(getattr(a,k)) for k in
                              ("frame","strand","coast","elevation","freeway","street_source","street_spec","windows")},
             "directedFreewaySource":freeway["sourceSHA256"],
             "nativeDuplicateNodes":native_nodes(elev,mask),"roads":roads,
             "tileCount":len(tiles),"cellStepGameM":step,
             "tileCells":sum(len(c) for _,_,c,_ in tiles.values()),
             "triangles":sum(len(f) for _,f,_,_ in tiles.values()),
             "candidateYRangeGameM":[min(elevations),max(elevations)],
             "heldCells":dict(held),"seams":shared_seams(tiles,size//step),
             "holds":["No surveyed road decks, bridge/tunnel clearance or ramp fitting",
                      "No spatial tidal transform or bathymetry; shore gaps intentionally held",
                      "No native registry, collision, road, traffic, streaming, save or installed-world edits"]}
    out.mkdir(mode=0o700,parents=True)
    mesh=[]
    for t,(v,f,c,h) in tiles.items():
        keys=sorted(v); ids={k:i for i,k in enumerate(keys)}
        mesh.append({"tile":t,"vertices":[[k[0]*step,v[k],k[1]*step] for k in keys],
                     "triangles":[[ids[k] for k in face] for face in f],"held":dict(h)})
    (out/"land-test-tiles.json").write_text(json.dumps({"activation":"inactive","tiles":mesh},allow_nan=False))
    (out/"summary.json").write_text(json.dumps(summary,indent=2,allow_nan=False)+"\n")
    overlay(out/"overlay.png",coast,strand,circuit,freeway,tiles,size,step)
    print(json.dumps(summary,indent=2))


if __name__=="__main__":
    main()

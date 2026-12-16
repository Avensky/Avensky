#!/usr/bin/env python3
"""Read-only geographic cross-section audit. No source-data redistribution or world write."""
import argparse
import hashlib
import heapq
from collections import defaultdict
import json
import math
from pathlib import Path
import re
import statistics
import subprocess

PIN = "8936913b77ce71f693213561c2d261402719a2d1"
FILES = {"highways": "Roads_Highway.geojson", "freeways": "Roads_Freeway.geojson",
         "bays": "sd-bays.geojson", "coast": "sd-nhd-coast.geojson"}

def project(point, frame):
    lon, lat = frame["origin"]
    scale = frame["horizontalScale"]
    return ((point[0]-lon)*111320*math.cos(math.radians(lat))*scale,
            (lat-point[1])*110574*scale)

def line_features(data, frame, names=None):
    lines = []
    for feature in data["features"]:
        if names is not None and feature["properties"]["rd20name"] not in names:
            continue
        geom = feature["geometry"]
        if geom is None:
            continue
        assert geom["type"] in ("LineString", "MultiLineString"), geom["type"]
        segments = [geom["coordinates"]] if geom["type"] == "LineString" else geom["coordinates"]
        lines.extend([[project(p, frame) for p in line] for line in segments if len(line)>1])
    return lines

def crossings(lines, z):
    """Half-open crossings avoid counting a shared vertex twice."""
    return sorted({round(a[0]+(b[0]-a[0])*(z-a[1])/(b[1]-a[1]), 5)
                   for line in lines for a,b in zip(line,line[1:])
                   if min(a[1],b[1]) <= z < max(a[1],b[1])})

def center(cuts, max_spread=8):
    """Reject split/missing corridors instead of silently selecting a branch."""
    if not cuts or cuts[-1]-cuts[0] > max_spread:
        return None
    return statistics.mean(cuts)

def connected_route(lines, snap=.1):
    """Route over actual source edges only; no synthetic gap-bridging."""
    nodes={}; edges=defaultdict(list)
    for line in lines:
        keys=[]
        for p in line:
            key=tuple(round(v/snap) for v in p)
            nodes.setdefault(key,p)
            keys.append(key)
        for a,b in zip(keys,keys[1:]):
            if a==b: continue
            cost=math.dist(nodes[a],nodes[b])
            edges[a].append((cost,b));edges[b].append((cost,a))
    if not nodes: raise ValueError("Missing source road")
    start=min(nodes,key=lambda k:nodes[k][1])
    end=max(nodes,key=lambda k:nodes[k][1])
    distances={start:0}; predecessor={}; queue=[(0,start)]
    while queue:
        distance,u=heapq.heappop(queue)
        if distance!=distances[u]: continue
        if u==end: break
        for cost,v in edges[u]:
            new=distance+cost
            if new<distances.get(v,math.inf):
                distances[v]=new;predecessor[v]=u
                heapq.heappush(queue,(new,v))
    if end not in distances:
        raise ValueError("Disconnected reference; do not invent a link")
    path=[end]
    while path[-1]!=start: path.append(predecessor[path[-1]])
    return {"lengthM":distances[end],"snapM":snap,"points":[nodes[k] for k in reversed(path)]}

def authored_lines(world, pattern):
    out=[]
    for item in world["authored_layout"]["objects"]:
        if not re.fullmatch(pattern,item["id"]):
            continue
        mesh=item.get("terrain") or {}
        if not mesh.get("traffic"):
            continue
        assert item["solid"] and item["yaw"] == 0
        cols=mesh["columns"]
        assert cols>=2 and len(mesh["points"])%cols==0
        line=[]
        for i in range(0,len(mesh["points"]),cols):
            row=mesh["points"][i:i+cols]
            line.append(tuple(item["position"][k]+item["size"][k]*statistics.mean(p[k] for p in row)
                              for k in (0,2)))
        out.append(line)
    if not out:
        raise ValueError("Missing authored corridor: "+pattern)
    return out

def reference(frame, sources):
    h, f = sources["highways"], sources["freeways"]
    return {
        "SR75":line_features(h,frame,{"SILVER STRAND","SR-75","ORANGE"}),
        "Bridge":line_features(h,frame,{"CORONADO BAY NB","CORONADO BAY SB","SR-75 NB","SR-75 SB"}),
        "I5":line_features(f,frame,{"I-5 NB","I-5 SB"}),
        "I805":line_features(f,frame,{"I-805 NB","I-805 SB"}),
        "SR54":line_features(f,frame,{"SR-54 EB","SR-54 WB"}),
        "Coast":line_features(sources["coast"],frame),
    }

def audit(frame, world, sources):
    assert frame["horizontalScale"] == .125, "Re-review all references before changing world scale"
    actual = reference(frame,sources)
    old = {
        "SR75":authored_lines(world,r"bay-strand-\d+"),
        "I5":authored_lines(world,r"south-bay-i5-(?:north|south)-.+"),
        "I805":authored_lines(world,r"south-bay-i805-(?:north|south)-.+"),
    }
    sections=[]
    for z in range(510,1821,10):
        src={key:crossings(actual[key],z) for key in old}
        built={key:crossings(old[key],z) for key in old}
        # The reference roadway with two carriageways is narrow relative to
        # map scale. Separate authored game lanes have a wider physical envelope.
        ref_center={key:center(cuts) for key,cuts in src.items()}
        old_center={key:center(cuts,max_spread=65) for key,cuts in built.items()}
        section={"z":z,"referenceX":ref_center,"draftX":old_center,
                 "referenceIntersections":src,"draftIntersections":built,
                 "deltaX":{key:None if ref_center[key] is None or old_center[key] is None else
                           ref_center[key]-old_center[key] for key in old}}
        sections.append(section)
    result={"status":"geography-correction-required","activation":"inactive",
            "worldScale":frame["horizontalScale"],"sourceRevision":PIN,
            "sections":sections,"maxStrandDeviationGameM":max(abs(s["deltaX"]["SR75"]) for s in sections
                 if s["deltaX"]["SR75"] is not None)}
    # The candidate is a reference cross-section path, NOT a fitted road mesh.
    # Refuse to fabricate missing or split sections.
    result["candidateRuns"]=[]
    run=[]
    for section in sections:
        if section["referenceX"]["SR75"] is None:
            if run: result["candidateRuns"].append(run)
            run=[]
        else: run.append([section["referenceX"]["SR75"], section["z"]])
    if run: result["candidateRuns"].append(run)
    result["unresolvedCandidateZ"]=[s["z"] for s in sections if s["referenceX"]["SR75"] is None]
    # The continuous SR-75 reference follows existing source edges without
    # inventing a link across the ambiguous cross-section. This is one route
    # through the source graph, not yet a dual-carriageway physical fit.
    result["connectedReference"]=connected_route(line_features(sources["highways"],frame,{"SILVER STRAND","SR-75"}))
    return result, actual, old

def git_json(revision,path):
    return json.loads(subprocess.check_output(["git","show",revision+":"+path]))

def draw(result, frame, sources, actual, old, output):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from matplotlib.patches import Polygon
    import numpy as np
    # Same origin, axes, orientation and physical scale on both panels.
    xlim=(-1350,1750); zlim=(-260,1920)
    fig, axes=plt.subplots(1,2,figsize=(15.5,8.4),facecolor="#101e26")
    fig.subplots_adjust(left=.045,right=.98,top=.86,bottom=.115,wspace=.10)
    fig.text(.045,.96,"SILVER STRAND  /  GPS ALIGNMENT REVIEW",color="#f1f7f5",fontsize=23,weight="bold")
    fig.text(.045,.91,"Real coastal geography, projected into the unchanged Avensky 1:8 horizontal frame",color="#a4cbd1",fontsize=12)
    bay=next(f for f in sources["bays"]["features"] if f["properties"]["name"]=="SAN DIEGO BAY")
    assert bay["geometry"]["type"]=="Polygon"
    polygon=[project(p,frame) for p in bay["geometry"]["coordinates"][0]]
    # The open Pacific is west of all coastline crossings. Toggle land/water
    # at successive crossings; this preserves the ocean on BOTH sides of
    # Point Loma and the ocean side of North Island. Rows without crossings
    # remain unknown rather than creating a fictitious land connection.
    zs=np.arange(zlim[0],zlim[1]+1,2)
    xs=np.arange(xlim[0],xlim[1]+1,2)
    from matplotlib.colors import ListedColormap
    mask=np.array([np.searchsorted(crossings(actual["Coast"],z),xs,side="right")%2
                   if crossings(actual["Coast"],z) else np.full(len(xs),2) for z in zs])
    for ax in axes:
        ax.set_facecolor("#b9c5a2")
        ax.imshow(mask,extent=(xlim[0],xlim[1],zlim[1],zlim[0]),origin="upper",
                  cmap=ListedColormap(["#1f5366","#b9c5a2","#86969b"]),vmin=0,vmax=2,
                  interpolation="nearest",zorder=0)
        ax.add_patch(Polygon(polygon,closed=True,facecolor="#1f5366",edgecolor="none",zorder=1))
        for hole in bay["geometry"]["coordinates"][1:]:
            ax.add_patch(Polygon([project(p,frame) for p in hole],closed=True,facecolor="#b9c5a2",edgecolor="none",zorder=2))
        for line in actual["Coast"]:
            ax.plot(*zip(*line),color="#cee3cc",lw=.65,zorder=3)
        ax.set(xlim=xlim,ylim=zlim[::-1],aspect="equal")
        ax.tick_params(colors="#829da4",labelsize=8)
        for spine in ax.spines.values():spine.set_color("#476774")
        ax.set_xlabel("Game east / X (m)",color="#a4cbd1")
        ax.grid(color="#e7efe3",alpha=.1)
        ax.annotate("N",xy=(.04,.93),xycoords="axes fraction",xytext=(.04,.85),ha="center",color="#f2f4ef",
                    arrowprops=dict(arrowstyle="-|>",color="#f2f4ef"),fontsize=11,weight="bold")
        ax.plot([-1240,-990],[1810,1810],color="#f2f4ef",lw=3)
        ax.text(-1115,1853,"250 game m",ha="center",color="#f2f4ef",fontsize=8)
    for key,color in [("SR75","#cf6954"),("I5","#ec8d65"),("I805","#ec8d65")]:
        for line in old[key]:
            axes[0].plot(*zip(*line),c=color,lw=2.1,zorder=5)
    for key,color in [("SR75","#ffd25f"),("Bridge","#ffd25f"),("I5","#f6efe2"),("I805","#f6efe2"),("SR54","#88e2c2")]:
        for line in actual[key]:
            axes[1].plot(*zip(*line),c=color,lw=1.6,zorder=5)
    axes[0].set_title("A   Current draft roads over real coastline",loc="left",color="#f1f7f5",fontsize=13,pad=12,weight="bold")
    axes[1].set_title("B   GPS target roads over the same coastline",loc="left",color="#f1f7f5",fontsize=13,pad=12,weight="bold")
    route=result["connectedReference"]["points"]
    axes[1].plot(*zip(*route),c="#ffd25f",lw=2.1,zorder=6)
    for a in axes:
        for text,x,z in [("Point Loma",-916,110),("Coronado",-225,260),("SAN DIEGO BAY",120,610),
                         ("National City",790,390),("Chula Vista",1110,1250),("Imperial Beach",240,1870)]:
            a.text(x,z,text,color="#f4f6e9" if "BAY" in text else "#263f40",fontsize=9,
                   weight="bold",ha="center",zorder=7,bbox=dict(boxstyle="round,pad=.22",fc="#1f5366" if "BAY" in text else "#d4dcc7",ec="none",alpha=.9))
    section=next(s for s in result["sections"] if s["z"]==1500)
    x0,x1=section["draftX"]["SR75"],section["referenceX"]["SR75"]
    for a in axes:
        a.annotate("",xy=(x1,1500),xytext=(x0,1500),arrowprops=dict(arrowstyle="<->",color="#fff",lw=1.6),zorder=9)
        a.text((x0+x1)/2,1460,f"{abs(x1-x0):.0f} m offset",ha="center",color="#fff",fontsize=10,weight="bold",
               bbox=dict(boxstyle="round,pad=.3",fc="#263a44",ec="none"),zorder=9)
    fig.text(.045,.043,"Reference geometry: GIS data processed from SanGIS/SANDAG road and USGS NHD coastline/bay data. Cartographic review, not surveyed pavement or navigation.",color="#afc3c5",fontsize=9)
    fig.text(.045,.019,"Red: existing game roads   •   Gold: SR-75 target   •   White: I-5 / I-805 target   •   Green: SR-54 target   |   Neither panel shows a newly installed game map.",color="#afc3c5",fontsize=9)
    fig.savefig(output,dpi=150,facecolor=fig.get_facecolor())
    plt.close(fig)

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("reference_dir",type=Path)
    parser.add_argument("--output",type=Path,required=True)
    parser.add_argument("--preview",type=Path)
    args=parser.parse_args()
    sources={}; digests={}
    for name,file in FILES.items():
        raw=(args.reference_dir/file).read_bytes()
        sources[name]=json.loads(raw)
        assert sources[name]["type"]=="FeatureCollection" and sources[name]["features"], name
        digests[name]=hashlib.sha256(raw).hexdigest()
    frame=git_json(PIN,"frontend/src/worldBuilder/generation/binationalFrame.json")
    world=git_json(PIN,"avenlab-server/src/assets/blocks/binational_practice_colliders.json")
    result,actual,old=audit(frame,world,sources)
    result["sourceSha256"]=digests
    args.output.write_text(json.dumps(result,indent=2)+"\n")
    if args.preview:draw(result,frame,sources,actual,old,args.preview)
    print(json.dumps({k:result[k] for k in ("status","activation","worldScale","maxStrandDeviationGameM","unresolvedCandidateZ")},indent=2))

if __name__=="__main__":main()

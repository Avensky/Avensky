#!/usr/bin/env python3
"""Private fourth SR75 locator review: source node/level and lidar observations.

A shared XY or bare-earth/deck return is not a driveable join or clearance.
This tool does not build or activate geometry and never publishes GIS.
"""
import argparse
from collections import defaultdict
import importlib.util
import json
from pathlib import Path
import xml.etree.ElementTree as ET
import numpy as np

ROOT=Path(__file__).resolve().parents[2]
spec=importlib.util.spec_from_file_location("structure_review",Path(__file__).with_name("review-strand-structure-tile.py"))
S=importlib.util.module_from_spec(spec);spec.loader.exec_module(S)
P=S.P
TILE_SOURCE_ID="6aa354b91ba49ba2943a7fdf"
TILE_BYTES=34925785
TILE_META_SHA="8c660039a17e29898c8d8cb6d151023c55cfa956eaa18bdfd6627b9ff2d55d11"
ROADS_SHA="cc51d7bb1d6d0a59178ccd587fecf9afdbec8c066323691bd139b9eb0f434583"
LAYER_SHA="fdea74364c1fcd84a1b57fc34b0e6f96ce66b4835fc9b794f61915c20bfe86a3"
QUERY_SHA="44a376917a9ca3eb6ff9f1d96be8c706f67876b6107d5c50c53d714530f5fff6"
# Checked from the exact downloaded tile and byte count, not the catalogue bounds.
TILE_SHA="eefda3f6609b40e8feb10098d978ec9ddaf3041eb968867624dff54c692fa6d6"
RADIUS=S.LOCAL_RADIUS_REAL_M*.125
END_EPS=1e-5


def locator(detail,bridge,title):
    chosen=[r for r in detail["nearLocator"] if not r["nearestBinHeld"]]
    if len(chosen)!=1:raise ValueError("Expected one distinct previously unscreened structure locator")
    r=chosen[0]
    c=next(x for x in detail["lidarCatalog"] if x["featureId"]==r["featureId"])
    if not any(t["sourceId"]==TILE_SOURCE_ID and t["title"]==title and t["sizeInBytes"]==TILE_BYTES for t in c["candidateTiles"]):
        raise ValueError("Unmatched exact UC tile")
    f=next(f for f in bridge["features"] if f["properties"]["OBJECTID"]==r["featureId"])
    a=f["properties"]
    if a["BRIDGE"]!=r["inventoryId"] or a["RTE"]!="00075" or a["NAME"]!="SILVER STRAND UC":
        raise ValueError("Changed UC inventory identity")
    dimensions={k:float(a[k]) for k in ("LENG","DECKWIDTH")}
    if any(not np.isfinite(v) or v<=0 for v in dimensions.values()):
        raise ValueError("Invalid inventory dimension")
    return dict(r,lonlat=f["geometry"]["coordinates"]), dimensions


def paths(data,frame,layer,query):
    # Pin provider codes. In particular level labels are topological, not metres.
    fields={f["name"]:f for f in layer["fields"]}
    if layer["name"]!="Roads_All" or query["count"]!=len(data["features"]):
        raise ValueError("Changed source scope")
    def domain(k):
        return {c["code"]:c["name"] for c in fields[k]["domain"]["codedValues"]}
    if domain("oneway")!={"F":"From","T":"To","B":"Both"} or domain("dedstat").get("P")!="Private street" or domain("segclass").get("Z")!="Named Private Road":
        raise ValueError("Changed provider code interpretation")
    rows=[]
    seen=set()
    for f in data["features"]:
        a=f["properties"];g=f["geometry"]
        if a["objectid"] in seen or g["type"]!="LineString":
            raise ValueError("Duplicate feature or unsupported geometry")
        seen.add(a["objectid"])
        xyz=np.asarray(g["coordinates"],dtype=float)
        if xyz.ndim!=2 or xyz.shape[0]<2 or xyz.shape[1]<2 or not np.isfinite(xyz[:,:2]).all():
            raise ValueError("Invalid centerline")
        # Provider geometry Z is not an approved height source.
        coords=frame.project(xyz[:,:2])
        if a["oneway"] not in ("F","T","B") or any(a[k] not in domain(k) for k in ("f_level","t_level")):
            raise ValueError("Unsupported directions/levels")
        rows.append({"props":a,"xz":coords})
    return rows


def endpoint_graph(rows,center,radius=RADIUS):
    """Node+level, never XY alone. Keep direction and dedication visible."""
    nodes=defaultdict(list)
    for r in rows:
        a=r["props"]
        for end,i,inbound in (("f",0,a["oneway"] in ("T","B")),("t",-1,a["oneway"] in ("F","B"))):
            node=a[end+"node"];level=a[end+"_level"];xy=r["xz"][i]
            if node is None:raise ValueError("Missing source node")
            nodes[node].append(dict(id=a["objectid"],name=a["rd20full"],roadClass=a["segclass"],
                dedication=a["dedstat"],status=a["segstat"],level=level,end=end,
                inbound=inbound,outbound=a["oneway"]=="B" or not inbound,xz=xy.tolist()))
    result=[]
    for node,ends in nodes.items():
        xy=np.asarray([e["xz"] for e in ends])
        if np.min(np.linalg.norm(xy-center,axis=1))>radius:continue
        spread=float(np.linalg.norm(xy-xy[0],axis=1).max())
        levels=sorted({e["level"] for e in ends})
        turns=[]
        for a in ends:
            for b in ends:
                if (a["id"]!=b["id"] and a["level"]==b["level"] and a["inbound"] and b["outbound"]
                    and spread<=END_EPS):
                    turns.append([a["id"],b["id"]])
        result.append(dict(node=node,levels=levels,endpointSpreadGameM=spread,ends=ends,
                           directedSourceContinuities=turns,physicalJoinVerified=False))
    return result


def groups_at_split(rows,nodes):
    """Find grade-separated source node linking highways above private lower road."""
    eligible=[]
    for n in nodes:
        upper=[e for e in n["ends"] if e["name"]=="SILVER STRAND BL" and e["roadClass"]=="2"]
        lower=[e for e in n["ends"] if e["name"]=="CORONADO CAYS BL" and e["roadClass"]=="Z" and e["dedication"]=="P"]
        if (len(upper)==len(lower)==2 and len({e["level"] for e in upper})==len({e["level"] for e in lower})==1
            and upper[0]["level"]>lower[0]["level"] and set(e["id"] for e in upper).isdisjoint(e["id"] for e in lower)
            and n["endpointSpreadGameM"]<=END_EPS):
            eligible.append((n,upper,lower))
    if len(eligible)!=1:raise ValueError("No unique documented topology candidate")
    n,up,low=eligible[0]
    ids=lambda es:{e["id"] for e in es}
    def select(es):return [r for r in rows if r["props"]["objectid"] in ids(es)]
    return n,{"upper_state_highway":select(up),"lower_private_access":select(low)}


def local_surface_stats(points,rows):
    edges=np.concatenate([np.stack((r["xz"][:-1],r["xz"][1:]),axis=1) for r in rows])
    d=S.nearest_route(points[:,:2],edges) if len(points) else np.empty(0)
    stats=S.height_stats(points,d)
    stats["nearestCenterlineDistanceGameM"]=list(map(float,np.quantile(d,[0,.05,.5,.95,1]))) if len(d) else None
    return stats


def observed_plan_extent(points):
    """PCA-projected sample extent, not a deck edge, survey or clearance."""
    if len(points)<3:return None
    xz=points[:,:2]-points[:,:2].mean(axis=0)
    if np.linalg.matrix_rank(xz)<2:return None
    _,_,basis=np.linalg.svd(xz,full_matrices=False)
    extent=np.ptp(xz@basis.T,axis=0)
    return {"principalAxisGameM":list(map(float,extent)),
            "principalAxisRealMApprox":list(map(float,extent/.125))}


def plot(path,row,roads,groups,node,reference):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    fig,ax=plt.subplots(figsize=(8.5,7))
    c=np.asarray(row["xz"])
    z=np.concatenate([row["classes"][k]["privatePoints"][:,2] for k in ("2","17")])
    if not len(z):raise ValueError("No observed local surface")
    artist=None
    for k in ("2","17"):
        p=row["classes"][k]["privatePoints"]
        if len(p):
            artist=ax.scatter(p[:,0],p[:,1],c=p[:,2],vmin=z.min(),vmax=z.max(),cmap="terrain",
                       marker="." if k=="2" else "^",s=5 if k=="2" else 13,alpha=.75,label="LAS class "+k)
    for r in roads:
        xy=r["xz"];ax.plot(*xy.T,color="#454545",lw=.6,alpha=.5,zorder=2)
    for (name,selected),color in zip(groups.items(),("#c81942","#1d56ce")):
        for i,r in enumerate(selected):ax.plot(*r["xz"].T,color=color,lw=2,label=name if not i else None)
    ax.plot(*reference.T,color="black",ls="--",lw=1,label="original connected reference")
    ax.scatter(*c,c="black",marker="x",s=80,label="inventory locator")
    ax.scatter(*node["ends"][0]["xz"],c="#f9e24d",edgecolors="black",s=75,label="same XY, separate source levels")
    ax.set(xlim=(c[0]-RADIUS-.5,c[0]+RADIUS+.5),ylim=(c[1]+RADIUS+.5,c[1]-RADIUS-.5),
           aspect="equal",xlabel="Game X",ylabel="Game Z",title="PRIVATE — separate topology, observed lidar, no physical clearance")
    ax.legend(loc="upper right",fontsize=7)
    fig.colorbar(artist,ax=ax,label="Observed NAVD88 (real m)");fig.tight_layout();fig.savefig(path,dpi=150);plt.close(fig)


def main():
    p=argparse.ArgumentParser(description=__doc__)
    for k in ("frame","strand","m3-summary","m3-detail","bridge","tile","tile-metadata","roads","layer","query","elevation-tool","output"):
        p.add_argument("--"+k,type=Path,required=True)
    a=p.parse_args();out=a.output.resolve()
    private=(a.m3_summary,a.m3_detail,a.strand,a.bridge,a.tile,a.tile_metadata,a.roads,a.layer,a.query)
    if out.exists() or out.is_relative_to(ROOT) or any(x.resolve().is_relative_to(ROOT) for x in private):
        p.error("Use private inputs and new output outside checkout")
    for path,digest in ((a.frame,S.FRAME_SHA),(a.strand,S.STRAND_SHA),(a.m3_summary,S.M3_SHA),
                        (a.m3_detail,S.M3_DETAIL_SHA),(a.tile,TILE_SHA),(a.tile_metadata,TILE_META_SHA),
                        (a.roads,ROADS_SHA),(a.layer,LAYER_SHA),(a.query,QUERY_SHA)):
        S.checked(path,digest)
    if a.tile.stat().st_size!=TILE_BYTES:raise ValueError("Catalogue byte count mismatch")
    S.checked(a.bridge,P.load(a.m3_summary)["sourceHashes"]["bridge-private.geojson"])
    xml=ET.parse(a.tile_metadata).getroot()
    if (xml.findtext(".//horizdn")!="NAD83_National_Spatial_Reference_System_2011" or
        xml.findtext(".//altdatum")!="North American Vertical Datum 1988" or xml.findtext(".//altunits")!="meter"):
        raise ValueError("Tile metadata CRS mismatch")
    chosen,inventory=locator(P.load(a.m3_detail),P.load(a.bridge),xml.findtext(".//title"))
    et=P.module(a.elevation_tool,P.ELEVATION_TOOL_SHA)
    frame=et.Frame(P.load(a.frame));reference=np.asarray(P.load(a.strand)["connectedReference"]["points"])
    roads=paths(P.load(a.roads),frame,P.load(a.layer),P.load(a.query))
    nodes=endpoint_graph(roads,np.asarray(chosen["xz"]))
    node,groups=groups_at_split(roads,nodes)
    scan,rows=S.inspect(a.tile,[chosen],reference,frame)
    row=rows[0]
    measurement_groups=dict(groups,all_local_state_highway=[r for r in roads if r["props"]["rd20full"]=="SILVER STRAND BL" and r["props"]["segclass"]=="2"])
    comparisons={name:{k:local_surface_stats(row["classes"][k]["privatePoints"],rs) for k in ("2","17")} for name,rs in measurement_groups.items()}
    class17_extent=observed_plan_extent(row["classes"]["17"]["privatePoints"])
    out.mkdir(mode=0o700,parents=True)
    plot(out/"private-overlay.png",row,roads,groups,node,reference)
    for k in ("2","17"):del row["classes"][k]["privatePoints"]
    summary={"activation":"inactive","worldSourceRevision":P.PIN,"priorSourceEvidenceSha256":S.M3_SHA,
             "tileSha256":TILE_SHA,"tileBytes":TILE_BYTES,"tileMetadataSha256":TILE_META_SHA,
             "roadsSha256":ROADS_SHA,"roadsLayerSha256":LAYER_SHA,"roadsQuerySha256":QUERY_SHA,
             "roadFeatureCount":len(roads),"originalReferenceDistanceGameM":chosen["distanceGameM"],
             "localRadiusRealM":S.LOCAL_RADIUS_REAL_M,"sourceCenterRadiusGameM":S.SOURCE_CENTER_RADIUS_GAME_M,
             **scan,"inventoryDimensionsRealM":inventory,"inventoryScaledDiagnosticGameM":{k:v*.125 for k,v in inventory.items()},
             "splitNodeSourceLevels":node["levels"],"splitEndpointSpreadGameM":node["endpointSpreadGameM"],
             "splitNodeDirectedContinuities":len(node["directedSourceContinuities"]),"groupCounts":{k:len(v) for k,v in groups.items()},
             "localClasses":row["classes"],"surfaceProximityByGroup":comparisons,
             "class17ObservedPlanExtent":class17_extent,
             "surfaceAssigned":False,"deckOrUndersideAssigned":False,"physicalClearanceVerified":False,
             "joinActivated":False,"privateAccessRacingApproved":False}
    (out/"summary.json").write_text(json.dumps(summary,indent=2,allow_nan=False)+"\n")
    (out/"private-node-evidence.json").write_text(json.dumps({"locator":row,"nodes":nodes,"gradeSeparatedNode":node},indent=2,allow_nan=False)+"\n")
    print(json.dumps(summary,indent=2,allow_nan=False))


if __name__=="__main__":
    main()

#!/usr/bin/env python3
"""Decode a privately acquired, exact USGS 3DEP source tile; no deck inference.

Resolve the three held SR75 PUC inventory locators as evidence probes only.
A class-2 surface is not the underside of a structure. Neither class 2 nor
17 establishes a physical deck, vehicle clearance, tunnel height or join.
"""
import argparse
from collections import Counter
import importlib.util
import json
import math
from pathlib import Path
import sys
import xml.etree.ElementTree as ET
import numpy as np

ROOT=Path(__file__).resolve().parents[2]
M3_SHA="1cbc9128063af9cf3abbe0b87c05313d7e9dc7cf73ddc80df6fb1bdc064fc944"
M3_DETAIL_SHA="4066765d081fb605bbc38a3fcdcf8e67375d07988947ea486a141ed097681b91"
TILE_SHA="b01ee296bc850816fb33012d4da181e7d460f2c17d307332f26c6e5c426baab4"
TILE_META_SHA="0a4d6f8a8eecc8d5ec73cec76e93caf94b6f8a629f3e5b2bef5a1b6780a3114f"
TILE_SOURCE_ID="6aa358471ba49ba2943a9325"
TILE_BYTES=20079901
FRAME_SHA="d06b79a3fc936fce5222a6c5a0e9b4a693e15fee18bd3204b0665d6da248649d"
STRAND_SHA="99b0a34af71b2147842c113e47db2551cf5d81d6149dcd11f2e0c065ccfa5d17"
LOCAL_RADIUS_REAL_M=40.
SOURCE_CENTER_RADIUS_GAME_M=.625  # 5 real m evidence probe, not lane width


def source_module():
    p=Path(__file__).with_name("review-strand-source-evidence.py")
    spec=importlib.util.spec_from_file_location("source_review",p)
    m=importlib.util.module_from_spec(spec)
    sys.modules[spec.name]=m;spec.loader.exec_module(m)
    return m


M=source_module(); P=M.P; W=M.W


def checked(path,digest):
    if P.sha(path)!=digest:raise ValueError("Pinned source differs: "+path.name)


def count_classes(a):
    return {int(i):int(n) for i,n in zip(*np.unique(a,return_counts=True))}


def nearest_route(points,edges):
    """Minimum distance from each point to all supplied closed source edges."""
    if not len(edges):raise ValueError("No source edges in local query")
    distances=np.full(len(points),np.inf)
    for a,b in edges:
        distances=np.minimum(distances,W.point_segment(points,a,b))
    return distances


def local_edges(path,center,radius):
    a,b=path[:-1],path[1:]
    keep=np.all(np.minimum(a,b)<=center+radius,axis=1)&np.all(np.maximum(a,b)>=center-radius,axis=1)
    return np.stack((a[keep],b[keep]),axis=1)


def height_stats(points,distance):
    if not len(points):
        return {"count":0,"nearSourceCenterCount":0,"NAVD88RealM":None,"nearSourceCenterNAVD88RealM":None}
    if len(points)!=len(distance) or not np.isfinite(points).all() or not np.isfinite(distance).all():
        raise ValueError("Invalid measured points or distances")
    def stats(z):
        return [float(x) for x in np.quantile(z,[0.,.05,.5,.95,1.])] if len(z) else None
    near=distance<=SOURCE_CENTER_RADIUS_GAME_M+W.EPS
    return {"count":len(points),"nearSourceCenterCount":int(near.sum()),
            "NAVD88RealM":stats(points[:,2]),"nearSourceCenterNAVD88RealM":stats(points[near,2])}


def check_header(header):
    crs=header.parse_crs()
    if (str(header.version)!="1.4" or not header.are_points_compressed or
        crs is None or [c.to_authority() for c in crs.sub_crs_list]!=[("EPSG","6340"),("EPSG","5703")] or
        header.point_count<=0 or not np.isfinite(header.scales).all() or (header.scales<=0).any()):
        raise ValueError("Unverified LAS source CRS/format/points")
    return {"version":str(header.version),"pointFormat":header.point_format.id,
            "pointCount":int(header.point_count),"scalesRealM":header.scales.tolist(),
            "horizontalEPSG":6340,"verticalEPSG":5703,"pointCloudCompressed":True}


def locator_inputs(detail,bridge,catalog_title):
    chosen=[]
    by_id={f["properties"]["OBJECTID"]:f for f in bridge["features"]}
    catalog={r["featureId"]:r for r in detail["lidarCatalog"]}
    for r in detail["nearLocator"]:
        if not r["nearestBinHeld"]:continue
        c=catalog[r["featureId"]]["candidateTiles"]
        if not any(p["sourceId"]==TILE_SOURCE_ID and p["title"]==catalog_title and p["sizeInBytes"]==TILE_BYTES for p in c):
            raise ValueError("Held locator not tied to the reviewed tile")
        f=by_id[r["featureId"]];p=f["properties"]
        if p["BRIDGE"]!=r["inventoryId"] or p["RTE"]!="00075" or "PUC" not in p["NAME"]:
            raise ValueError("Changed PUC locator identity")
        chosen.append({"featureId":r["featureId"],"inventoryId":r["inventoryId"],"lonlat":f["geometry"]["coordinates"],
                       "xz":r["xz"],"nearestBin":r["nearestBin"]})
    if len(chosen)!=3:raise ValueError("Expected exactly three held PUC locators")
    return chosen


def inspect(tile,chosen,path,frame):
    import laspy
    import pyproj
    to_native=pyproj.Transformer.from_crs(4326,6340,always_xy=True,allow_ballpark=False,only_best=True)
    to_wgs=pyproj.Transformer.from_crs(6340,4326,always_xy=True,allow_ballpark=False,only_best=True)
    centers=[np.asarray(to_native.transform(*r["lonlat"])) for r in chosen]
    count=Counter();withheld=Counter();synthetic=Counter()
    data=[{2:[],17:[]} for _ in chosen]
    with laspy.open(tile) as reader:
        header=check_header(reader.header)
        # Full circular neighborhood must be inside the tile's return bounding box.
        for x in centers:
            if (np.any(x-LOCAL_RADIUS_REAL_M<reader.header.mins[:2]) or
                np.any(x+LOCAL_RADIUS_REAL_M>reader.header.maxs[:2])):
                raise ValueError("Local query truncated by tile extent")
        overlap_count=0
        for block in reader.chunk_iterator(500000):
            cl=np.asarray(block.classification)
            w=np.asarray(block.withheld,dtype=bool);s=np.asarray(block.synthetic,dtype=bool)
            count.update(count_classes(cl));withheld.update(count_classes(cl[w]));synthetic.update(count_classes(cl[s]))
            overlap_count+=int(np.asarray(block.overlap,dtype=bool).sum())
            good=~(w|s)
            x,y,z=(np.asarray(v) for v in (block.x,block.y,block.z))
            for i,(cx,cy) in enumerate(centers):
                inside=(x-cx)**2+(y-cy)**2<=LOCAL_RADIUS_REAL_M**2
                for k in (2,17):
                    sel=inside&good&(cl==k)
                    if sel.any():data[i][k].append(np.column_stack((x[sel],y[sel],z[sel])))
    if sum(count.values())!=header["pointCount"]:raise ValueError("Decoded count differs from header")
    rows=[]
    for r,groups,center in zip(chosen,data,centers):
        row=dict(r);row["nativeCenter"]=center.tolist();row["classes"]={}
        loc=np.asarray(r["xz"])
        edges=local_edges(path,loc,(LOCAL_RADIUS_REAL_M+10)*.125)
        for k in (2,17):
            raw=np.concatenate(groups[k]) if groups[k] else np.empty((0,3))
            if len(raw):
                lon,lat=to_wgs.transform(raw[:,0],raw[:,1])
                project=frame.project(np.column_stack((lon,lat)))
                points=np.column_stack((project,raw[:,2]))
                d=nearest_route(points[:,:2],edges)
            else:
                points=np.empty((0,3));d=np.empty(0)
            row["classes"][str(k)]=height_stats(points,d)
            row["classes"][str(k)]["privatePoints"]=points
        rows.append(row)
    return {"header":header,"allClassCounts":dict(sorted(count.items())),
            "withheldClassCounts":dict(sorted(withheld.items())),
            "syntheticClassCounts":dict(sorted(synthetic.items())),
            "overlapFlagCount":overlap_count,"wgsToNativeOperation":to_native.description,
            "nativeToWgsOperation":to_wgs.description,
            "reportedHorizontalOperationAccuracyRealM":to_native.accuracy,
            "noClass17Anywhere":count[17]==0},rows


def plot(path,rows,source):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    fig,axs=plt.subplots(1,len(rows),figsize=(12,4.8))
    elevations=np.concatenate([r["classes"][k]["privatePoints"][:,2] for r in rows for k in ("2","17")])
    if not len(elevations):raise ValueError("No observed local class 2 or 17 points")
    vmin,vmax=float(elevations.min()),float(elevations.max())
    artist=None
    for i,(ax,row) in enumerate(zip(axs,rows)):
        c=np.asarray(row["xz"])
        for k in ("2","17"):
            p=row["classes"][k]["privatePoints"]
            if len(p):
                artist=ax.scatter(p[:,0],p[:,1],c=p[:,2],cmap="terrain",vmin=vmin,vmax=vmax,
                                  marker="." if k=="2" else "^",s=4,alpha=.7,label="class "+k)
        ax.plot(source[:,0],source[:,1],color="#111111",lw=1.1,label="source reference")
        ax.scatter(*c,marker="x",c="#c81d36",s=60,label="inventory point")
        ax.set(xlim=(c[0]-5.5,c[0]+5.5),ylim=(c[1]+5.5,c[1]-5.5),aspect="equal",
               title=f"PUC locator {i+1}\nClass 17: {row['classes']['17']['count']} points",
               xlabel="Game X",ylabel="Game Z")
        if i==0:ax.legend(loc="lower left",fontsize=7)
    fig.suptitle("PRIVATE — actual classed source surface samples; not deck or tunnel clearance")
    fig.subplots_adjust(top=.82,right=.87,wspace=.36,bottom=.12)
    fig.colorbar(artist,cax=fig.add_axes([.90,.20,.02,.55]),label="Observed NAVD88 elevation (real m)")
    fig.savefig(path,dpi=150);plt.close(fig)


def main():
    p=argparse.ArgumentParser(description=__doc__)
    for k in ("frame","strand","m3-summary","m3-detail","bridge","tile","tile-metadata","elevation-tool","output"):
        p.add_argument("--"+k,type=Path,required=True)
    a=p.parse_args()
    out=a.output.resolve()
    if out.exists() or out.is_relative_to(ROOT) or a.tile.resolve().is_relative_to(ROOT):
        p.error("Use private inputs and a new output outside checkout")
    for path,digest in ((a.frame,FRAME_SHA),(a.strand,STRAND_SHA),(a.m3_summary,M3_SHA),
                        (a.m3_detail,M3_DETAIL_SHA),(a.tile,TILE_SHA),(a.tile_metadata,TILE_META_SHA)):
        checked(path,digest)
    if a.tile.stat().st_size!=TILE_BYTES:raise ValueError("Catalog byte count mismatch")
    prev=P.load(a.m3_summary);checked(a.bridge,prev["sourceHashes"]["bridge-private.geojson"])
    xml=ET.parse(a.tile_metadata).getroot()
    if (xml.findtext(".//horizdn")!="NAD83_National_Spatial_Reference_System_2011" or
        xml.findtext(".//altdatum")!="North American Vertical Datum 1988" or xml.findtext(".//altunits")!="meter"):
        raise ValueError("Tile metadata CRS mismatch")
    chosen=locator_inputs(P.load(a.m3_detail),P.load(a.bridge),xml.findtext(".//title"))
    et=P.module(a.elevation_tool,P.ELEVATION_TOOL_SHA)
    frame=et.Frame(P.load(a.frame));source=np.asarray(P.load(a.strand)["connectedReference"]["points"])
    scan,rows=inspect(a.tile,chosen,source,frame)
    # Store only aggregate receipts in the document; these private detailed
    # locators and point plots never go into the repository.
    out.mkdir(mode=0o700,parents=True)
    plot(out/"private-class-overlay.png",rows,source)
    for r in rows:
        for k in ("2","17"):del r["classes"][k]["privatePoints"]
    summary={"activation":"inactive","worldSourceRevision":P.PIN,"priorSourceEvidenceSha256":M3_SHA,
             "tileSha256":TILE_SHA,"tileBytes":TILE_BYTES,"tileMetadataSha256":TILE_META_SHA,
             "localRadiusRealM":LOCAL_RADIUS_REAL_M,"sourceCenterRadiusGameM":SOURCE_CENTER_RADIUS_GAME_M,
             **scan,"locatorCount":len(rows),"locatorClass2Counts":[r["classes"]["2"]["count"] for r in rows],
             "locatorClass17Counts":[r["classes"]["17"]["count"] for r in rows],
             "nearSourceCenterClass2Counts":[r["classes"]["2"]["nearSourceCenterCount"] for r in rows],
             "class2LocalNAVD88OverallRangeRealM":[min(r["classes"]["2"]["NAVD88RealM"][0] for r in rows),
                                                max(r["classes"]["2"]["NAVD88RealM"][-1] for r in rows)] if all(r["classes"]["2"]["count"] for r in rows) else None,
             "surfaceAssigned":False,"deckOrUndersideAssigned":False,"physicalClearanceVerified":False}
    (out/"summary.json").write_text(json.dumps(summary,indent=2,allow_nan=False)+"\n")
    (out/"private-locator-evidence.json").write_text(json.dumps(rows,indent=2,allow_nan=False)+"\n")
    print(json.dumps(summary,indent=2,allow_nan=False))


if __name__=="__main__":
    main()

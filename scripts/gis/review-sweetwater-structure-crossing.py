#!/usr/bin/env python3
"""Inactive I-5/Sweetwater crossing-specific source observations.

A classified top return, a DEM sample or a source node is not a surveyed
soffit, deck profile, join or physical vehicle clearance. Raw coordinates,
points and plots are private; this tool never constructs road geometry.
"""
import argparse
from collections import Counter, defaultdict
import json
import subprocess
from pathlib import Path
import xml.etree.ElementTree as ET
import numpy as np
import shapely as S
from shapely.geometry import Point, LineString, box, shape
import importlib.util

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("sweetwater", Path(__file__).with_name("review-sweetwater-geography.py"))
W = importlib.util.module_from_spec(spec)
spec.loader.exec_module(W)
P = W.P
T = W.M.U.S
FRAME_SHA = "d06b79a3fc936fce5222a6c5a0e9b4a693e15fee18bd3204b0665d6da248649d"
BRIDGES_SHA = "7c041bb2ac03dc8063332ce7f181484f9b89b233140b4945ec9f816253efd701"
BRIDGE_META_SHA = "dc3c90ee02e57cc58603ea56158aa77685da505661135b180a8ac037cce8b580"
META_SHA = "f0988e0353bd038fb8e6f4e7cbf6ef1064754523bde5e82e84d741034e2f7002"
TILE_SHA = "bd7e45d1e3c9da6519ee396c03870df569dabc0064974cfd9b4532946aa247d3"
TILE_BYTES = 38982457
TILE_CATALOG_ID = "6aa357da1ba49ba2943a90d1"  # prior reviewed TNM catalog (M9)
TILE_TITLE = "USGS Lidar Point Cloud CA_SanDiegoCo_D24 11SMS490612"
INDEX_STEM = "USGS_CA_SanDiegoCo_2_D24_TileIndex"
INDEX_HASHES = {
    "dbf":"f5a9663041ba782555c11625317fd8596b8e3c311bd6213972b1f40a07b9f638",
    "prj":"910bd45f5379e6bbecadb2a528941dbfe7fdeb130edcaf6c26102c9c3ce98641",
    "shp":"725c5cdfefd09b741771625609344690ef7e99bd607b402e55fecb2bdba7fc0a",
    "shx":"fcf3c581519b2ca27d4537509ee0b892d509e782ffe5cbf76f0b9fce7b008bc6",
}
I805_METADATA = {
    "11SMS492613":("1255408ed99c12b3afe31b0fee9f7bd1c22b3cbf1d99b3f606b2e73e64db06d8",52656359),
    "11SMS493613":("cfdace63f20ba952718b93e43dcad1f753d93c8a32b95bdcdeb07476853d3f36",56894748),
}
I805_FACILITIES={
    "INTERSTATE 805 SB":("SWEETWATER RIVER","SWEETWATER RIVER"),
    "N805-E54 CONNECTOR":("N805-E54 CONNECTOR (SWEETWATER RIVER)","SWEETWATER RIVER"),
    "INTERSTATE 805":("I-805 / SR-54 SEPARATION","STATE ROUTE 54"),
    "N805-W54 CONNECTOR":("N805-W54 CONNECTOR / SR-54 SEPARATION","STATE ROUTE 54"),
    "S805-E54 CONNECTOR":("S805-E54 CONNECTOR / SR-54 SEPARATION","STATE ROUTE 54"),
}
# Fresh metadata byte changes, explicitly re-reviewed. All matching feature
# and query bytes remain at M8 pins; never silently rewrite the prior receipt.
RECOVERED_METADATA = {
    "legacy-flow-layer.json":"70e97ec280f9aa7a9977ea612be7b0625741b1c2344e6dd1a612c0d7afc62ec7",
    "legacy-water-layer.json":"b17f5409bef2d18edf20edcea82e0751d25659e2215063dc7d74bd3500d00ce2",
}
FREEWAY_SHA = "eba96db6556c7a8c70c01822268c1aaa8dff6cdb883b6e479964daf8344e7240"
RADIUS_REAL_M = 100.
PROBE_REAL_M = 5.
SEPARATION_REAL_M = 4.  # heuristic: twice nominal horizontal op accuracy, not survey accuracy
COVERAGE_CELL_REAL_M = 10.
SCALE = .125
FACILITIES = {"INTERSTATE 5 SB": ("SWEETWATER RIVER", "I-5 SB"),
              "INTERSTATE 5 NB": ("SWEETWATER RIVER", "I-5 NB"),
              "BIKE PATH": ("SWEETWATER CHANNEL BIKE PATH", None)}


def checked(path, digest):
    if P.sha(path) != digest:
        raise ValueError("Pinned input changed: " + path.name)


def choose_inventory(data, layer):
    required = {"BRIDGE", "RTE", "NAME", "FAC", "INTERSEC", "LENG", "DECKWIDTH"}
    if not required <= {f["name"] for f in layer["fields"]}:
        raise ValueError("Inventory schema changed")
    picked = {}
    for f in data["features"]:
        a = f["properties"]
        fac = a["FAC"]
        if a["RTE"] != "00005" or fac not in FACILITIES or a["NAME"] != FACILITIES[fac][0]:
            continue
        if fac in picked or a["INTERSEC"] != "SWEETWATER RIVER" or f["geometry"]["type"] != "Point":
            raise ValueError("Unmatched or ambiguous crossing inventory")
        ll = np.asarray(f["geometry"]["coordinates"],dtype=float)
        dim = [float(a[k]) for k in ("LENG", "DECKWIDTH")]
        if ll.shape != (2,) or not np.isfinite(ll).all() or not np.isfinite(dim).all() or min(dim) <= 0:
            raise ValueError("Malformed crossing inventory")
        picked[fac] = {"lonlat": ll, "inventoryLengthField": dim[0], "inventoryDeckWidthField": dim[1]}
    if picked.keys() != FACILITIES.keys():
        raise ValueError("Missing crossing-specific inventory records")
    return {f:picked[f] for f in FACILITIES}


def check_metadata(path):
    meta = ET.parse(path)
    expected = {"title": TILE_TITLE, "altdatum":"North American Vertical Datum 1988",
                "altunits":"meter", "gridsysn":"NAD83(2011) / UTM zone 11N"}
    if not all(meta.findtext(".//"+k)==v for k,v in expected.items()):
        raise ValueError("Metadata identity or datum changed")
    if (round(float(meta.findtext(".//transize"))*1048576)!=TILE_BYTES
        or not meta.findtext(".//networkr").endswith("USGS_LPC_CA_SanDiegoCo_D24_11SMS490612.laz")
        or not meta.findtext(".//accconst") or not meta.findtext(".//useconst")):
        raise ValueError("Metadata size, source or terms changed")


def choose_i805_inventory(data):
    rows={}
    for f in data["features"]:
        a=f["properties"]
        fac=a["FAC"]
        if a["RTE"]!="00805" or fac not in I805_FACILITIES or a["NAME"]!=I805_FACILITIES[fac][0]:
            continue
        if fac in rows or a["INTERSEC"]!=I805_FACILITIES[fac][1] or f["geometry"]["type"]!="Point":
            raise ValueError("Ambiguous I-805 crossing inventory")
        ll=np.asarray(f["geometry"]["coordinates"],dtype=float)
        if ll.shape!=(2,) or not np.isfinite(ll).all():
            raise ValueError("Malformed I-805 locator")
        rows[fac]={"lonlat":ll}
    if rows.keys()!=I805_FACILITIES.keys():
        raise ValueError("Missing I-805 evidence locators")
    return rows


def index_query(index,inventory,expected):
    """Official index polygon coverage, not inferred tile names or point coverage."""
    import pyproj
    for ext,digest in INDEX_HASHES.items():
        checked(index/(INDEX_STEM+"."+ext),digest)
    tr=pyproj.Transformer.from_crs(4326,6340,always_xy=True,allow_ballpark=False,only_best=True)
    centers=np.asarray([tr.transform(*r["lonlat"]) for r in inventory.values()])
    lo=centers.min(axis=0)-RADIUS_REAL_M;hi=centers.max(axis=0)+RADIUS_REAL_M
    # GDAL preserves the native coordinate system, strip unneeded index Z.
    cmd=["ogr2ogr","-f","GeoJSON","-spat",*map(str,(*lo,*hi)),"-dim","XY",
         "/vsistdout/",str(index/(INDEX_STEM+".shp"))]
    return index_coverage(json.loads(subprocess.check_output(cmd)),centers,expected)


def index_coverage(d,centers,expected):
    import pyproj
    crs=pyproj.CRS.from_user_input(d["crs"]["properties"]["name"])
    if crs.to_authority()!=("EPSG","6340"):
        raise ValueError("Changed native tile-index CRS")
    names=set();gs=[]
    for row in d["features"]:
        attrs=row["properties"]
        if (attrs["PRJ_ID"],attrs["WU_ID"],attrs["WU_NAME"])!=("300307","301182","CA_SanDiegoCo_2_D24"):
            raise ValueError("Unexpected point-cloud workunit")
        name=attrs["Tile_Name"]
        g=shape(row["geometry"])
        if name in names or not g.is_valid or g.is_empty or g.geom_type not in ("Polygon","MultiPolygon"):
            raise ValueError("Invalid tile-index polygon")
        names.add(name);gs.append(g)
    if names!=set(expected):
        raise ValueError("Tile set changed")
    area=S.union_all(gs)
    if not all(area.covers(box(*(c-RADIUS_REAL_M),*(c+RADIUS_REAL_M))) for c in centers):
        raise ValueError("Index does not cover entire crossing probes")
    return {"tileNames":sorted(names),"locatorCount":len(centers),
            "all100RealMProbeBoundingSquaresCovered":True,"actualPointCoverageVerified":False}


def next_metadata(index):
    result={}
    for name,(digest,n) in I805_METADATA.items():
        p=index/(name+"-meta.xml")
        checked(p,digest)
        m=ET.parse(p)
        if (m.findtext(".//title")!="USGS Lidar Point Cloud CA_SanDiegoCo_D24 "+name or
            m.findtext(".//gridsysn")!="NAD83(2011) / UTM zone 11N" or
            m.findtext(".//altdatum")!="North American Vertical Datum 1988" or
            m.findtext(".//altunits")!="meter" or round(float(m.findtext(".//transize"))*1048576)!=n or
            not m.findtext(".//accconst") or not m.findtext(".//useconst") or
            not m.findtext(".//networkr").endswith(name+".laz")):
            raise ValueError("I-805 source metadata changed")
        result[name]={"metadataSha256":digest,"expectedBytes":n,"pointCloudDecoded":False}
    return result


def directed_matches(freeway,source,tool,roads,frame,extent):
    checked(freeway,FREEWAY_SHA)
    d=P.load(freeway)
    if d["frame"]!=frame or d["activation"]!="inactive":
        raise ValueError("Changed source freeway frame")
    ft=P.module(tool,W.FREEWAY_TOOL_SHA)
    if set(d["sourceSHA256"])!=set(ft.FILES):
        raise ValueError("Changed freeway source schema")
    for name,digest in d["sourceSHA256"].items():
        checked(source/name,digest)
    edges,_,_=ft.source_edges([(name,P.load(source/name)) for name in ft.FILES],frame)
    by_key={(e.id,e.u,e.v):e for e in edges}
    fresh={r["props"]["roadsegid"]:r for r in roads}
    if len(fresh)!=len(roads):
        raise ValueError("Duplicate fresh roadsegid")
    result={}
    for direction in ("I-5 NB","I-5 SB"):
        subset={}
        for record in d["corridors"][direction]:
            for e in W.route_edges(record,by_key):
                if LineString(e.points).intersects(extent):
                    subset[e.id,e.u,e.v]=e
        n=len(subset)
        matched=sum(W.fresh_edge_matches(e,fresh) for e in subset.values())
        if not n or n!=matched:
            raise ValueError("Source freeway crossing edges no longer match")
        result[direction]={"directedEdgesInLocalExtent":n,"matches":matched}
    return result


def circle_coverage_cells(centers):
    """Complete cells inside at least one probe circle, a coarse coverage diagnostic."""
    size=COVERAGE_CELL_REAL_M
    lo=np.floor((centers.min(axis=0)-RADIUS_REAL_M)/size).astype(int)
    hi=np.floor((centers.max(axis=0)+RADIUS_REAL_M)/size).astype(int)
    a,b=np.meshgrid(np.arange(lo[0],hi[0]+1),np.arange(lo[1],hi[1]+1))
    keys=np.column_stack((a.ravel(),b.ravel()))
    corner=(keys[:,None,:]+np.array([[0,0],[0,1],[1,0],[1,1]]))*size
    full=(np.linalg.norm(corner[:,None,:,:]-centers[None,:,None,:],axis=-1)<=RADIUS_REAL_M).all(axis=2).any(axis=1)
    return set(map(tuple,keys[full]))


def read_points(tile, inventory, frame):
    import laspy
    import pyproj
    forward = pyproj.Transformer.from_crs(4326,6340,always_xy=True,allow_ballpark=False,only_best=True)
    backward = pyproj.Transformer.from_crs(6340,4326,always_xy=True,allow_ballpark=False,only_best=True)
    centers=np.asarray([forward.transform(*r["lonlat"]) for r in inventory.values()])
    count,withheld,synthetic=Counter(),Counter(),Counter()
    coverage=set()
    overlap_count=0
    data=defaultdict(list)
    with laspy.open(tile) as reader:
        header=T.check_header(reader.header)
        if (np.any(centers-RADIUS_REAL_M < reader.header.mins[:2]) or
            np.any(centers+RADIUS_REAL_M > reader.header.maxs[:2])):
            raise ValueError("Crossing neighborhood truncated by actual tile bounds")
        for block in reader.chunk_iterator(500000):
            cl=np.asarray(block.classification)
            w=np.asarray(block.withheld,dtype=bool)
            s=np.asarray(block.synthetic,dtype=bool)
            overlap_count+=int(np.asarray(block.overlap,dtype=bool).sum())
            count.update(T.count_classes(cl))
            withheld.update(T.count_classes(cl[w]))
            synthetic.update(T.count_classes(cl[s]))
            x,y,z=(np.asarray(v) for v in (block.x,block.y,block.z))
            inside=np.logical_or.reduce([(x-c[0])**2+(y-c[1])**2<=RADIUS_REAL_M**2 for c in centers])
            good=inside&~(w|s)
            xy=np.column_stack((x[good],y[good]))
            coverage.update(map(tuple,np.unique(np.floor(xy/COVERAGE_CELL_REAL_M).astype(int),axis=0)))
            for k in (2,9,17):
                sel=good&(cl==k)
                if sel.any():
                    lon,lat=backward.transform(x[sel],y[sel])
                    ll=np.column_stack((lon,lat))
                    data[k].append(np.column_stack((frame.project(ll),z[sel],ll)))
    if sum(count.values())!=header["pointCount"]:
        raise ValueError("Decoded count differs from actual LAS header")
    full=circle_coverage_cells(centers)
    return {"header":header,"allClassCounts":dict(sorted(count.items())),
            "withheld":dict(sorted(withheld.items())),"synthetic":dict(sorted(synthetic.items())),
            "overlapFlagCount":overlap_count,
            "wgsToNativeOperation":forward.description,"nativeToWgsOperation":backward.description,
            "nominalHorizontalAccuracyRealM":[forward.accuracy,backward.accuracy],
            "radiusRealM":RADIUS_REAL_M,"unionNeighborhoodNotSummed":True,
            "coverageCellRealM":COVERAGE_CELL_REAL_M,"fullInteriorCells":len(full),
            "interiorCellsWithAnyGoodReturn":len(full&coverage),
            "coverageIsNotCompleteSurfaceEvidence":True}, {
                k: np.concatenate(data[k]) if data[k] else np.empty((0,5)) for k in (2,9,17)}


def nearby_groups(roads,bikes,bounds):
    """Maintain distinct name+class references including competing bikeways."""
    groups=defaultdict(list)
    for r in roads:
        a=r["props"]
        if a["segstat"]!="M":
            continue
        line=LineString(r["xz"])
        if line.intersects(bounds):
            groups[("road",a["rd20name"],a["segclass"])].append(line)
    for r in bikes:
        line=LineString(r["xz"])
        if line.intersects(bounds):
            groups[("bikeway",str(r["props"]["road_name"]),str(r["props"]["bike_class"]))].append(line)
    return {k:S.union_all(groups[k]) for k in sorted(groups)}


def classify_proximity(points,groups):
    """Exact source-edge distances. No assignment through XY ties or near ties."""
    keys=list(groups)
    if len(keys)<2:
        raise ValueError("Cannot assess competing transport references")
    if points.ndim!=2 or points.shape[1]<2 or not np.isfinite(points[:,:2]).all():
        raise ValueError("Invalid observations")
    pt=S.points(points[:,0],points[:,1])
    d=np.column_stack([S.distance(pt,groups[k]) for k in keys])/SCALE
    if not np.isfinite(d).all():
        raise ValueError("Invalid source distance")
    order=np.argsort(d,axis=1)
    a,b=order[:,0],order[:,1]
    j=np.arange(len(points))
    near=d[j,a]<=PROBE_REAL_M
    isolated=near&((d[j,b]-d[j,a])>SEPARATION_REAL_M)
    return keys,a,near,isolated


def quantiles(v):
    v=np.asarray(v)
    if not len(v):
        return None
    if not np.isfinite(v).all():
        raise ValueError("Nonfinite observations")
    return [float(x) for x in np.quantile(v,[0,.05,.5,.95,1])]


def raster_comparison(points,terrain):
    # Real NAVD88 metres on both sides. Temporal/sample differences persist;
    # point minus interpolated bare earth is not clearance or soffit evidence.
    pairs=[(p[2],terrain.sample(p[3:])[0]) for p in points]
    residuals=[z-h for z,h in pairs if h is not None]
    return {"validRasterSampleCount":len(residuals),
            "pointMinusBareEarthNAVD88RealM":quantiles(residuals),
            "scaledDifferenceDiagnosticGameM":quantiles(np.asarray(residuals)*SCALE),
            "clearanceVerified":False}


def hydro_counts(points,hydro):
    pt=S.points(points[:,0],points[:,1])
    return {"overPrimaryPolygon":int(S.covers(hydro.primary,pt).sum()),
            "overLegacyMarshPolygon":int(S.covers(hydro.legacy_marsh,pt).sum()),
            "overAnyHydroPolygon":int(S.covers(hydro.polygons,pt).sum())}


def vertical_span_cells(points):
    """Detect mixed elevations in 1-real-m XY bins; do not fit levels to them.

    Minimum four returns in a cell and 2-real-m span are diagnostic
    thresholds, not a clearance, grade, vehicle or engineering criterion.
    """
    if len(points)==0:
        return {"eligibleCells":0,"spanAtLeast2RealMCells":0,"maxSpanRealM":None}
    if not np.isfinite(points[:,:3]).all():
        raise ValueError("Invalid observations for vertical spread")
    cell=np.floor(points[:,:2]/SCALE).astype(np.int64)
    _,inverse,counts=np.unique(cell,axis=0,return_inverse=True,return_counts=True)
    lo=np.full(len(counts),np.inf);hi=np.full(len(counts),-np.inf)
    np.minimum.at(lo,inverse,points[:,2]);np.maximum.at(hi,inverse,points[:,2])
    span=(hi-lo)[counts>=4]
    return {"eligibleCells":len(span),"spanAtLeast2RealMCells":int((span>=2.).sum()),
            "maxSpanRealM":float(span.max()) if len(span) else None}


def observation_receipt(points,groups,terrain,hydro):
    keys,a,near,isolated=classify_proximity(points,groups)
    result={"count":len(points),"nearAnyTransportCenterCount":int(near.sum()),
            "isolatedNearCenterCount":int(isolated.sum()),"ambiguousNearCenterCount":int((near&~isolated).sum()),
            **hydro_counts(points,hydro),"NAVD88RealM":quantiles(points[:,2]),
            "oneRealMVerticalSpread":vertical_span_cells(points),"groups":[]}
    for i,key in enumerate(keys):
        mask=isolated&(a==i)
        if mask.any():
            p=points[mask]
            result["groups"].append({"kind":key[0],"name":key[1],"class":key[2],
                "isolatedNearCenterCount":len(p),"NAVD88RealM":quantiles(p[:,2]),
                **hydro_counts(p,hydro),"oneRealMVerticalSpread":vertical_span_cells(p),
                "rasterComparison":raster_comparison(p,terrain)})
    result["rasterComparison"]=raster_comparison(points,terrain)
    return result


def draw_lines(ax,g,extent,**kwargs):
    g=g.intersection(extent)
    if g.geom_type=="LineString" and not g.is_empty:
        ax.plot(*g.xy,**kwargs)
    elif hasattr(g,"geoms"):
        for sub in g.geoms:
            draw_lines(ax,sub,extent,**kwargs)


def plot(out,points,groups,inventory,frame,hydro,extent):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    fig,axs=plt.subplots(1,3,figsize=(15,5),layout="constrained")
    h=np.concatenate([p[:,2] for p in points.values()])
    if not len(h):
        raise ValueError("No selected class observations")
    for ax,k,title in zip(axs,(2,9,17),("Ground class 2","Water class 9","Bridge-deck class 17")):
        p=points[k]
        if len(p):
            artist=ax.scatter(p[:,0],p[:,1],c=p[:,2],s=2,cmap="terrain",vmin=h.min(),vmax=h.max(),rasterized=True)
            fig.colorbar(artist,ax=ax,shrink=.66,label="NAVD88 real m")
        draw_lines(ax,hydro.primary.boundary,extent,color="#2196dc",lw=1)
        draw_lines(ax,hydro.legacy_marsh.boundary,extent,color="#008464",lw=1,ls="--")
        for key,g in groups.items():
            draw_lines(ax,g,extent,color="#6d26bb" if key[0]=="bikeway" else "#222222",lw=.9,alpha=.8)
        for f,r in inventory.items():
            x,z=frame.project(r["lonlat"])
            ax.scatter(x,z,s=45,marker="x",c="#e62d34",zorder=5)
            ax.annotate({"INTERSTATE 5 SB":"SB","INTERSTATE 5 NB":"NB","BIKE PATH":"bike"}[f],(x,z),fontsize=8)
        ax.set(xlim=(extent.bounds[0],extent.bounds[2]),ylim=(extent.bounds[3],extent.bounds[1]),
               aspect="equal",title=f"{title}\n{len(p):,} union-neighborhood points",xlabel="Game X",ylabel="Game Z")
    fig.suptitle("I-5 / Sweetwater: observations only · roads black, bikeways purple, water blue, marsh green")
    fig.savefig(out,dpi=160)
    plt.close(fig)


def main():
    ap=argparse.ArgumentParser(description=__doc__)
    for k in ("frame","elevation-tool","freeway","freeway-source","freeway-tool","dem","m8-sources","prior-sources","tile-index","tile","tile-metadata","output"):
        ap.add_argument("--"+k,required=True,type=Path)
    a=ap.parse_args()
    out=a.output.resolve()
    if out.exists() or out.is_relative_to(ROOT) or any(getattr(a,k).resolve().is_relative_to(ROOT) for k in
        ("dem","m8_sources","prior_sources","tile_index","tile","tile_metadata","freeway","freeway_source")):
        ap.error("New private output and private evidence outside checkout required")
    for path,digest in ((a.frame,FRAME_SHA),(a.prior_sources/"bridge-private.geojson",BRIDGES_SHA),
        (a.prior_sources/"bridge-layer.json",BRIDGE_META_SHA),(a.tile_metadata,META_SHA),(a.tile,TILE_SHA),
        (a.dem/"terrain.tif",W.M.DEM_SHA),(a.dem/"source-catalog.json",W.M.DEM_CATALOG_SHA),
        (a.dem/"noaa-datum.json",W.M.NOAA_DATUM_SHA),
        (ROOT/"frontend/src/worldBuilder/generation/roadScale.mjs",W.ROAD_SCALE_SHA)):
        checked(path,digest)
    source_hashes=dict(W.INPUT_HASHES,**RECOVERED_METADATA)
    for name,digest in source_hashes.items():
        checked(a.m8_sources/name,digest)
    for name,fields in (("legacy-flow-layer.json",{"OBJECTID":"esriFieldTypeOID","ftype":"esriFieldTypeInteger","fcode":"esriFieldTypeInteger"}),
                        ("legacy-water-layer.json",{"OBJECTID":"esriFieldTypeOID","FTYPE":"esriFieldTypeInteger","FCODE":"esriFieldTypeInteger"})):
        meta=P.load(a.m8_sources/name)
        actual={x["name"]:x["type"] for x in meta["fields"]}
        if meta["copyrightText"]!="U.S. Geological Survey" or not all(actual.get(k)==v for k,v in fields.items()):
            raise ValueError("Changed legacy NHD field interpretation")
    et=P.module(a.elevation_tool,P.ELEVATION_TOOL_SHA)
    f=P.load(a.frame)
    frame=et.Frame(f);terrain=et.Terrain(a.dem)
    if terrain.noaa["mslM"]!=.765 or frame.horizontal!=SCALE or frame.vertical!=SCALE:
        raise ValueError("Datum or frame changed")
    bridge=P.load(a.prior_sources/"bridge-private.geojson")
    inventory=choose_inventory(bridge,P.load(a.prior_sources/"bridge-layer.json"))
    i5_index=index_query(a.tile_index,inventory,["11SMS490612"])
    i805_index=index_query(a.tile_index,choose_i805_inventory(bridge),I805_METADATA)
    i805_index["metadata"]=next_metadata(a.tile_index)
    check_metadata(a.tile_metadata)
    if a.tile.stat().st_size!=TILE_BYTES:
        raise ValueError("Incomplete point cloud")
    decoded,points=read_points(a.tile,inventory,frame)
    study_cfg=P.load(a.m8_sources/"scope.json")
    study=box(*study_cfg["studyXZ"]);padded=study.buffer(W.A.PADDING,join_style=2)
    envelope=W.A.envelope(study_cfg,f)
    sensitivity,datum=W.reconcile_datum(a.m8_sources,study_cfg,frame,1.486)
    hydro=W.Hydro({k:W.checked_hydro(a.m8_sources,k,frame,padded,envelope) for k in W.A.LAYERS},study)
    def tload(k):return P.load(a.m8_sources/"transport"/k)
    if any(tload(k+"-query.json")["envelope"]!=envelope for k in ("roads","bike")):
        raise ValueError("Transport source envelope changed")
    roads=W.M.U.paths(tload("roads-private.geojson"),frame,tload("roads-layer.json"),tload("roads-query.json"))
    bikes=W.N.bikeways(tload("bike-private.geojson"),tload("bike-layer.json"),tload("bike-query.json"),frame)
    locs=np.asarray([frame.project(r["lonlat"]) for r in inventory.values()])
    # Include nearby competing segments, not only those exactly within the
    # query circles; margin also covers nominal horizontal model differences.
    ext=box(*(locs.min(axis=0)-RADIUS_REAL_M*SCALE-2),*(locs.max(axis=0)+RADIUS_REAL_M*SCALE+2))
    if not study.covers(ext):
        raise ValueError("Crossing outside complete prior study")
    groups=nearby_groups(roads,bikes,ext)
    directed=directed_matches(a.freeway,a.freeway_source,a.freeway_tool,roads,f,ext)
    locdiag={}
    for fac,r in inventory.items():
        c=Point(frame.project(r["lonlat"]))
        diag={"inventoryLengthField":r["inventoryLengthField"],"inventoryDeckWidthField":r["inventoryDeckWidthField"],
              "dimensionsUsedForGeometry":False,"unitsVerifiedInGISLayer":False}
        if FACILITIES[fac][1]:
            key=("road",FACILITIES[fac][1],"1")
            if key not in groups:
                raise ValueError("Missing named source freeway")
            diag["namedSourceCenterDistanceRealM"]=groups[key].distance(c)/SCALE
            diag["namedSourceCenterPrimaryContactGameM"]=groups[key].intersection(ext).intersection(hydro.primary).length
        else:
            diag["nearestBikeReferenceDistanceRealM"]=min(g.distance(c)/SCALE for k,g in groups.items() if k[0]=="bikeway")
        locdiag[fac]=diag
    obs={str(k):observation_receipt(p,groups,terrain,hydro) for k,p in points.items()}
    summary={"activation":"inactive","installed":False,"roadGeometryEmitted":False,"physicalClearanceVerified":False,
             "tileSha256":TILE_SHA,"tileMetadataSha256":META_SHA,"priorCatalogId":TILE_CATALOG_ID,
             "sourceHashes":source_hashes,"metadataChanges":RECOVERED_METADATA,
             "tileIndexHashes":INDEX_HASHES,"i5Index":i5_index,"i805Index":i805_index,"localDirectedFreeway":directed,
             "localDatum":terrain.noaa,"localVDatumProbes":datum,
             "horizontalScale":SCALE,"naturalVerticalScale":SCALE,"landDatumScreenNAVD88RealM":sensitivity,
             "nominalFourLaneWidthGameM":W.ROAD_WIDTH,"nominalSixLaneWidthGameM":W.SIX_LANE_WIDTH,
             "decoded":decoded,
             "probeRealM":PROBE_REAL_M,"nominalSeparationHeuristicRealM":SEPARATION_REAL_M,
             "inventory":locdiag,"competingReferenceGroups":len(groups),"observations":obs,
             "deckAssociationVerified":False,"soffitObserved":False,"physicalStructureScaleInferred":False}
    out.mkdir(mode=0o700,parents=True)
    plot(out/"private-crossing.png",points,groups,inventory,frame,hydro,ext)
    summary["plotSha256"]=P.sha(out/"private-crossing.png")
    (out/"summary.json").write_text(json.dumps(summary,indent=2,allow_nan=False)+"\n")
    print(json.dumps(summary,indent=2,allow_nan=False))


if __name__=="__main__":
    main()

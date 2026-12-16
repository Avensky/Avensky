#!/usr/bin/env python3
"""Private same-lattice USGS 3DEP eastern review export.

Reuses the published #658 export schema, with explicit integer cell offsets.
No extrapolation or change to the existing geography/DEM. Review source terms.
"""
import argparse
import hashlib
import importlib.util
import json
from pathlib import Path
import subprocess
import urllib.parse
import urllib.request

import numpy as np

spec = importlib.util.spec_from_file_location(
    "reservoir", Path(__file__).with_name("review-sweetwater-reservoir.py"))
R = importlib.util.module_from_spec(spec)
spec.loader.exec_module(R)
C, W, P, ROOT = R.C, R.W, R.P, R.ROOT
SERVICE = "https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer"
SCOPE_SHA = R.SOURCE_HASHES["scope.json"]
OLD_SERVICE_SHA = "618ca2745083037fa4dd35403fe8c85e7b77f8f991d8de338bba15b5640a8ed5"
OLD_EXPORT_SHA = "8a81f79b5eabf3237a17c2bc314c71f836d53c2a61a43df318fa8a088f633318"
M12_SHA = "2d85f2a251dfb3f626ebe78e4239836302ec0aa9a344dbc2efdee7fdc86e8d76"
OVERLAP_COLS = 128
STENCIL_MARGIN = 2
FIELDBASE = "Name,ProductName,Dataset_ID,Source,VerticalDatum,Resolution_X,Resolution_Y,title,DEM_Type,URL,Metadata,pubdate,Best,AcquisitionDate"


def get_json(url, params):
    with urllib.request.urlopen(url+"?"+urllib.parse.urlencode(params),timeout=120) as response:
        data=json.load(response)
    if "error" in data or data.get("exceededTransferLimit"):
        raise ValueError("Provider error or truncated source response")
    return data


def write(path,val):
    path.write_text(json.dumps(val,indent=2,allow_nan=False)+"\n")
    print(path.name,P.sha(path),flush=True)


def grid_plan(geotransform,size,scope,frame):
    west,dx,r1,north,r2,dy=geotransform
    w,h=size
    if dx<=0 or dy>=0 or r1!=0 or r2!=0 or w<=OVERLAP_COLS or h<=2*STENCIL_MARGIN:
        raise ValueError("Unverified original axis-aligned source grid")
    ll=frame.unproject(np.asarray(scope["studyXZ"],dtype=float).reshape(2,2))
    lon,lat=ll[:,0],ll[:,1]
    x=(lon-west)/dx
    y=(lat-north)/dy
    c0=w-OVERLAP_COLS
    c1=int(np.ceil(x.max()))+STENCIL_MARGIN
    r0=int(np.floor(y.min()))-STENCIL_MARGIN
    r1=int(np.ceil(y.max()))+STENCIL_MARGIN
    if not (x.min()<w<x.max() and c0<c1 and 0<=r0<r1<=h):
        raise ValueError("Study is not an east-only extension with original latitude coverage")
    if c1-c0>2000 or r1-r0>2000:
        raise ValueError("Unexpectedly large source extension")
    return {"originalGridCellBounds":[c0,r0,c1,r1],
            "size":[c1-c0,r1-r0],
            "bbox":[west+c0*dx,north+r1*dy,west+c1*dx,north+r0*dy],
            "overlapColumns":OVERLAP_COLS,"stencilMarginPixels":STENCIL_MARGIN}


def validate_service(new,old):
    # Source semantics from the exact #658 service response. Fresh metadata
    # may change; never assert same release based only on a service name.
    keys=("name","bandCount","pixelType","defaultMosaicMethod","mosaicOperator",
          "sortField","sortValue","sortAscending","defaultResamplingMethod","spatialReference")
    if (new["name"]!="3DEPElevation" or not new.get("allowCopy") or not new.get("allowAnalysis") or
            "Bare Earth DEM Dynamic service" not in new.get("description","") or
            any(new.get(k)!=old.get(k) for k in keys)):
        raise ValueError("Changed source export semantics; re-review required")
    if new.get("objectIdField")!="OBJECTID" or new["maxImageWidth"]<2000 or new["maxImageHeight"]<2000:
        raise ValueError("Changed source catalogue schema or export limits")
    fields={f["name"]:f["type"] for f in new["fields"]}
    if not (set(FIELDBASE.split(","))|{"OBJECTID"})<=set(fields):
        raise ValueError("Source catalogue fields missing")


def query_catalog(plan,query=get_json):
    bbox=",".join(map(str,plan["bbox"]))
    args={"f":"json","where":"Category=1","geometry":bbox,"geometryType":"esriGeometryEnvelope",
          "inSR":4326,"spatialRel":"esriSpatialRelIntersects"}
    endpoint=SERVICE+"/query"
    count=query(endpoint,dict(args,returnCountOnly="true"))["count"]
    ids=query(endpoint,dict(args,returnIdsOnly="true")).get("objectIds") or []
    if not 1<=count<=2000 or len(ids)!=count or len(set(ids))!=count:
        raise ValueError("Incomplete extension catalogue ID inventory")
    data=query(endpoint,dict(args,returnGeometry="false",outFields="OBJECTID,"+FIELDBASE,resultRecordCount=2000))
    after=query(endpoint,dict(args,returnIdsOnly="true")).get("objectIds") or []
    attrs=[r["attributes"] for r in data["features"]]
    if (len(attrs)!=count or {a["OBJECTID"] for a in attrs}!=set(ids) or
            len(after)!=count or set(after)!=set(ids) or any(
            a.get("Source")!="USGS" or a.get("VerticalDatum")!="North American Vertical Datum of 1988 (NAVD 88)"
            or a.get("DEM_Type")!=1 for a in attrs)):
        raise ValueError("Incomplete or mixed-datum extension catalogue")
    return data,{"count":count,"beforeIds":sorted(ids),"afterIds":sorted(after),"query":args}


def fetch_image(plan,query=get_json):
    params={"f":"json","bbox":",".join(map(str,plan["bbox"])),"bboxSR":4326,"imageSR":4326,
            "size":",".join(map(str,plan["size"])),"format":"tiff","pixelType":"F32",
            "interpolation":"RSP_BilinearInterpolation","adjustAspectRatio":"false"}
    response=query(SERVICE+"/exportImage",params)
    e=response["extent"]
    if ([response["width"],response["height"]]!=plan["size"] or
        (e["spatialReference"].get("latestWkid",e["spatialReference"].get("wkid"))!=4326) or
        not np.allclose([e["xmin"],e["ymin"],e["xmax"],e["ymax"]],plan["bbox"],atol=1e-10,rtol=0)):
        raise ValueError("Provider changed requested grid extent or dimensions")
    return params,response


def download_image(image,out):
    url=urllib.parse.urlparse(image["href"])
    if url.scheme!="https" or url.hostname!="elevation.nationalmap.gov":
        raise ValueError("Unexpected USGS export host")
    h=hashlib.sha256();n=0
    with urllib.request.urlopen(image["href"],timeout=180) as response:
        if urllib.parse.urlparse(response.geturl()).hostname!=url.hostname:
            raise ValueError("Unexpected export redirect")
        with (out/"terrain.tif.part").open("xb") as f:
            while True:
                b=response.read(1024*1024)
                if not b:break
                n+=len(b)
                if n>64*1024*1024:
                    raise ValueError("Extension source exceeds private bound")
                h.update(b);f.write(b)
        if response.headers.get("Content-Length") and n!=int(response.headers["Content-Length"]):
            raise ValueError("Incomplete export body")
    (out/"terrain.tif.part").rename(out/"terrain.tif")
    print("terrain.tif",n,h.hexdigest(),flush=True)


def main():
    ap=argparse.ArgumentParser(description=__doc__)
    for k in ("frame","elevation-tool","old-dem","scope","m12-summary","output"):
        ap.add_argument("--"+k,type=Path,required=True)
    ap.add_argument("--terms-reviewed",action="store_true")
    a=ap.parse_args();out=a.output.resolve()
    if not a.terms_reviewed or out.exists() or out.is_relative_to(ROOT) or any(
            getattr(a,k).resolve().is_relative_to(ROOT) for k in ("old_dem","scope","m12_summary")):
        ap.error("Reviewed terms and new private output outside checkout required")
    for path,digest in ((a.frame,C.FRAME_SHA),(a.old_dem/"terrain.tif",W.M.DEM_SHA),
            (a.old_dem/"service.json",OLD_SERVICE_SHA),(a.old_dem/"export.json",OLD_EXPORT_SHA),
            (a.scope,SCOPE_SHA),(a.m12_summary,M12_SHA)):
        C.checked(path,digest)
    et=P.module(a.elevation_tool,P.ELEVATION_TOOL_SHA)
    f=P.load(a.frame);frame=et.Frame(f)
    old=json.loads(subprocess.check_output(["gdalinfo","-json",str(a.old_dem/"terrain.tif")]))
    plan=grid_plan(old["geoTransform"],old["size"],P.load(a.scope),frame)
    out.mkdir(mode=0o700,parents=True)
    write(out/"grid-plan.json",plan)
    service=get_json(SERVICE,{"f":"json"})
    validate_service(service,P.load(a.old_dem/"service.json"))
    write(out/"service.json",service)
    data,receipt=query_catalog(plan)
    write(out/"source-catalog.json",data)
    write(out/"catalog-query.json",receipt)
    params,image=fetch_image(plan)
    write(out/"export-request.json",params)
    write(out/"export.json",image)
    download_image(image,out)
    # Recheck actual raster headers in review tool; no output is installed.


if __name__=="__main__":
    main()

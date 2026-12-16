#!/usr/bin/env python3
"""Fetch a disposable USGS 3DEP review raster, provenance and local tidal datum."""
from pathlib import Path
import argparse
import json
import subprocess
import urllib.parse
import urllib.request

SERVICE = "https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer"
NOAA = "https://api.tidesandcurrents.noaa.gov/mdapi/prod/webapi/stations/9410170/datums.json?units=metric"
BBOX = "-117.26,32.57,-116.98,32.76"
SIZE = "2700,2100"


def get_json(url, output, **params):
    if params:
        url += "?" + urllib.parse.urlencode(params)
    value = json.loads(urllib.request.urlopen(url, timeout=120).read())
    if "error" in value:
        raise RuntimeError(f"{url}: {value['error']}")
    output.write_text(json.dumps(value, indent=2) + "\n")
    return value


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("output", type=Path, help="new/empty local scratch directory; not a game asset")
    args = p.parse_args()
    out = args.output
    out.mkdir(parents=True, exist_ok=True)
    if any(out.iterdir()):
        raise ValueError("use an empty output directory, to avoid mixing source dates")
    get_json(SERVICE, out / "service.json", f="json")
    catalog = get_json(SERVICE + "/query", out / "source-catalog.json",
                       f="json", where="Category=1", geometry=BBOX,
                       geometryType="esriGeometryEnvelope", inSR=4326,
                       spatialRel="esriSpatialRelIntersects", returnGeometry="false",
                       outFields="Name,ProductName,Dataset_ID,Source,VerticalDatum,Resolution_X,Resolution_Y,title,DEM_Type,URL,Metadata,pubdate,Best,AcquisitionDate",
                       resultRecordCount=2000)
    if not catalog.get("features") or catalog.get("exceededTransferLimit"):
        raise ValueError("source catalog incomplete")
    image = get_json(SERVICE + "/exportImage", out / "export.json",
                     f="json", bbox=BBOX, bboxSR=4326, imageSR=4326, size=SIZE,
                     format="tiff", pixelType="F32", interpolation="RSP_BilinearInterpolation",
                     adjustAspectRatio="false")
    href = image["href"]
    if urllib.parse.urlparse(href).hostname != "elevation.nationalmap.gov":
        raise ValueError("unexpected image host")
    with urllib.request.urlopen(href, timeout=180) as response:
        (out / "terrain.tif").write_bytes(response.read())
    get_json(NOAA, out / "noaa-datum.json")
    with (out / "dem-info.json").open("w") as f:
        subprocess.run(["gdalinfo", "-json", str(out / "terrain.tif")], check=True, stdout=f)


if __name__ == "__main__":
    main()

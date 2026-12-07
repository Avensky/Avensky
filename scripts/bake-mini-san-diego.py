"""Bake Mini San Diego's relief, shoreline, and satellite base map.

Run with a Python environment containing GDAL, NumPy, SciPy and Pillow.
A local cache of the four source rasters is optional. Satellite COGs are
read through GDAL HTTP ranges. The game only reads the baked products.
"""
import argparse
import base64
import hashlib
import json
import shutil
import tempfile
import urllib.request
from pathlib import Path

import numpy as np
from osgeo import gdal
from PIL import Image
from scipy import ndimage

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "frontend/src/worldBuilder/generation/miniSanDiegoSurvey.json"
IMAGE = ROOT / "frontend/src/assets/worlds/mini-san-diego-satellite.webp"
FRAME = json.loads((OUT.parent / "miniSanDiegoFrame.json").read_text())
BOUNDS = FRAME["bounds"]
WIDTH, HEIGHT = 480, 300
DEM = "https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/1/TIFF/historical"
COVER = "https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map"
SENTINEL = "https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs"
DEM_TILES = {
    "n33w118": "97441c9e5729a195780cc09ac29e87cf6061ea8af1b39c5296cef0391390e318",
    "n33w117": "d825c0f13162c14cb7cfad7e87f61d1d153e5b828fb42291f14892a09988b9e7",
}
COVER_TILES = {
    "N30W120": "3242f339a2a0c06d2d7a5612f4702d01d24333273571cb12f7d09faa9228f916",
    "N30W117": "97c3059ad1ed1937e1cc0a4978e907ccf4e1f9e7ad6d58a70279e15b16969e0a",
}


def checksum(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def source(cache, url, digest):
    path = cache / url.rsplit("/", 1)[1]
    if path.is_file() and checksum(path) == digest:
        return str(path)
    with tempfile.TemporaryDirectory(dir=cache) as staging:
        download = Path(staging) / path.name
        with urllib.request.urlopen(url, timeout=90) as response, download.open("wb") as target:
            shutil.copyfileobj(response, target)
        if checksum(download) != digest:
            raise ValueError(f"Unexpected source contents from {url}")
        download.replace(path)
    return str(path)


def warp(paths, width, height, resampling, **options):
    return gdal.Warp("", paths, format="MEM", dstSRS="EPSG:4326", outputBounds=BOUNDS,
                     width=width, height=height, resampleAlg=resampling, **options).ReadAsArray()


def rows(array):
    return [base64.b64encode(row.tobytes()).decode("ascii") for row in array]


def survey(cache):
    elevation_files = [
        source(cache, f"{DEM}/{tile}/USGS_1_{tile}_20260915.tif", digest)
        for tile, digest in DEM_TILES.items()
    ]
    cover_files = [
        source(cache, f"{COVER}/ESA_WorldCover_10m_2021_v200_{tile}_Map.tif", digest)
        for tile, digest in COVER_TILES.items()
    ]
    heights = warp(elevation_files, WIDTH, HEIGHT, "average", dstNodata=-9999)
    classes = warp(cover_files, WIDTH * 4, HEIGHT * 4, "near")
    # Keep the Pacific and its connected bays. Inland reservoirs retain elevation.
    wet = (classes == 80) | (classes == 0)
    coverage = wet.reshape(HEIGHT, 4, WIDTH, 4).mean(axis=(1, 3))
    components, _ = ndimage.label(coverage > 0.12, np.ones((3, 3)))
    shore_ids = np.unique(components[:, 0])
    marine = np.isin(components, shore_ids[shore_ids != 0])
    wet_fraction = np.rint(coverage * marine * 15).astype(np.uint8)
    landclass = classes[2::4, 2::4] // 10
    if np.any((heights == -9999) & ~marine):
        raise ValueError("Missing inland elevation sample")
    heights[heights == -9999] = 0
    data = {
        "bounds": BOUNDS,
        "columns": WIDTH,
        "rows": HEIGHT,
        "elevationMetresInt16LE": rows(np.rint(heights).astype("<i2")),
        "marineFractionAndCover": rows(wet_fraction * 16 + landclass),
    }
    OUT.write_text(json.dumps(data, indent=1) + "\n")


def satellite():
    scene_date = "20241019"
    urls = []
    for tile in ("MS", "NS"):
        scene = f"S2B_11S{tile}_{scene_date}_0_L2A"
        urls.append(f"/vsicurl/{SENTINEL}/11/S/{tile}/2024/10/{scene}/TCI.tif")
    rgba = warp(urls, 2048, 1536, "bilinear", srcNodata=0, dstAlpha=True)
    if not np.all(rgba[3]):
        raise ValueError("The imagery does not cover the footprint")
    image = Image.fromarray(rgba[:3].transpose(1, 2, 0))
    IMAGE.parent.mkdir(parents=True, exist_ok=True)
    metadata = Image.Exif()
    metadata[270] = (
        "Mini San Diego terrain mosaic. Sentinel-2B Level-2A, 19 October 2024. "
        "11SMS and 11SNS, bands 4/3/2. Bounds WGS84: " + ", ".join(map(str, BOUNDS)) + "."
    )
    metadata[33432] = "Contains modified Copernicus Sentinel data (2024)"
    image.save(IMAGE, quality=88, method=5, exif=metadata)



if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, required=True)
    parser.add_argument("--only", choices=["survey", "imagery"])
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)
    gdal.UseExceptions()
    for key, val in {"GDAL_DISABLE_READDIR_ON_OPEN": "EMPTY_DIR", "GDAL_HTTP_TIMEOUT": "45",
                     "GDAL_HTTP_MAX_RETRY": "3", "GDAL_HTTP_MULTIRANGE": "SERIAL"}.items():
        gdal.SetConfigOption(key, val)
    if args.only != "imagery":
        survey(args.cache)
    if args.only != "survey":
        satellite()

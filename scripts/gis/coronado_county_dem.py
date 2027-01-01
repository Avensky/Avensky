"""Older NAVD88 bare earth only for independently identified 2024 D24 gaps."""
import concurrent.futures
import hashlib
import tempfile
import urllib.parse
import urllib.request
from pathlib import Path

import numpy as np
from osgeo import gdal, osr

SERVICE = "https://gis.sangis.org/maps/rest/services/Public/SD_Merged_DEM/ImageServer"
US_SURVEY_FOOT_M = 1200 / 3937
# Native 2.5-ft pixel spacing in the published 2014-17 composite. Block size here
# is a transport/cache choice and is not the original flight or tile boundary.
BLOCK_FT = 2500
N = 1000


def get_metadata():
    import json
    metadata = json.load(urllib.request.urlopen(SERVICE + "?f=json", timeout=30))
    crs = metadata["spatialReference"]
    if (crs["latestWkid"], crs["latestVcsWkid"], metadata["pixelSizeX"],
            metadata["pixelSizeY"], metadata["pixelType"]) != (6426, 6360, 2.5, 2.5, "F32"):
        raise ValueError("SanGIS raster no longer matches the expected NAVD88 (US survey foot) product.")


def tile(key, cache, fetch, pins):
    east, north = (int(v)*BLOCK_FT for v in key)
    name = f"SanGIS_SD_Merged_DEM_6426_{east}_{north}.tif"
    path = cache / name
    if fetch and not path.exists():
        params = {"bbox":f"{east},{north},{east+BLOCK_FT},{north+BLOCK_FT}",
            "bboxSR":"6426","imageSR":"6426","size":"1000,1000","format":"tiff",
            "pixelType":"F32","interpolation":"RSP_NearestNeighbor",
            "noData":"-999999","noDataInterpretation":"esriNoDataMatchAny",
            "f":"image","adjustAspectRatio":"false"}
        uri = SERVICE+"/exportImage?"+urllib.parse.urlencode(params)
        with tempfile.NamedTemporaryFile(dir=cache, delete=False) as f:
            scratch = Path(f.name)
        try:
            with urllib.request.urlopen(uri, timeout=60) as response:
                if "image/tiff" not in response.headers.get("Content-Type",""):
                    raise ValueError(f"Unexpected response type while fetching {name}.")
                scratch.write_bytes(response.read())
            scratch.replace(path)
        finally:
            scratch.unlink(missing_ok=True)
    if not path.exists():
        raise FileNotFoundError(f"Missing {name}. Supply the pinned cached file or use --fetch.")
    with path.open("rb") as f:
        digest = hashlib.file_digest(f,"sha256").hexdigest()
    if pins is not None and pins.get(name) != digest:
        raise ValueError(f"Unexpected county export digest: {name}")
    ds = gdal.Open(str(path))
    if (ds.GetSpatialRef().GetAuthorityCode("PROJCS") != "6426" or
            ds.GetGeoTransform() != (east,2.5,0.,north+BLOCK_FT,0.,-2.5) or
            (ds.RasterXSize,ds.RasterYSize) != (N,N) or ds.RasterCount != 1):
        raise ValueError(f"Unexpected State Plane US foot export grid: {name}")
    band = ds.GetRasterBand(1)
    data = band.ReadAsArray()
    for flag in (-999999, band.GetNoDataValue()):
        if flag is not None:
            data[data == flag] = np.nan
    if band.GetMaskFlags() != gdal.GMF_ALL_VALID:
        data[band.GetMaskBand().ReadAsArray() == 0] = np.nan
    return data, name, digest


def samples(east_m, north_m, cache, fetch, pins):
    if not len(east_m):
        return np.array([]), {}
    src = osr.SpatialReference()
    src.ImportFromEPSG(6340)
    dst = osr.SpatialReference()
    dst.ImportFromEPSG(6426)
    tr = osr.CoordinateTransformation(src, dst)
    xy = np.asarray(tr.TransformPoints(np.column_stack((east_m, north_m))))[:, :2]
    uv = xy/2.5 - .5
    ij = np.floor(uv).astype(int)
    weights = uv-ij
    queries = {}
    for dx, dy in [(0,0),(0,1),(1,0),(1,1)]:
        i, j = ij[:,0]+dx, ij[:,1]+dy
        w = (weights[:,0] if dx else 1-weights[:,0]) * (weights[:,1] if dy else 1-weights[:,1])
        codes = (i//N)*10000 + j//N
        for code in np.unique(codes[w>0]):
            rows = np.flatnonzero((codes == code) & (w>0))
            queries.setdefault(divmod(int(code),10000), []).append(
                (rows, N-1-j[rows]%N, i[rows]%N, w[rows]))
    if fetch and any(not (cache/f"SanGIS_SD_Merged_DEM_6426_{x*BLOCK_FT}_{y*BLOCK_FT}.tif").exists()
                         for x,y in queries):
        get_metadata()
    keys = sorted(queries)
    values, tiles = np.zeros(len(xy)), {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as worker:
        for key, (data, name, digest) in zip(keys, worker.map(lambda k: tile(k,cache,fetch,pins),keys)):
            tiles[name] = digest
            for rows, j, i, w in queries[key]:
                values[rows] += data[j,i]*w
    # Both datasets report orthometric NAVD88 heights. Feet->metres is exact.
    # Different geoid realizations and survey epochs can disagree; check overlap
    # and retain that source/cohort on every affected span instead of inventing an offset.
    return values*US_SURVEY_FOOT_M, tiles

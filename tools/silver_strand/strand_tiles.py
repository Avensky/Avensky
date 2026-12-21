"""Offline Silver Strand source tiler. Never grants playable or dry status.

Input is a private manifest with an EPSG:6340 GeoJSON Polygon and checksummed
USGS D24 one-km rasters. Supply manifest, raster directory and new output
directory. Requires numpy, pyproj, rasterio and shapely 2. No runtime assets.
"""
import csv
import hashlib
import json
import sys
from pathlib import Path

import numpy as np
import pyproj
import rasterio as rio
from rasterio.features import geometry_mask
from shapely.geometry import box, shape

FRAME = dict(horizontalScale=1, verticalScale=1, metresPerUnit=1,
             crs="EPSG:6340", height="NAVD88 GEOID18 m", gameZero=None,
             origin=[-117.163, 32.716], mapId="binational_practice",
             axes=["east", "up", "south"], tileM=100, generation=1)


def require(condition, message):
    if not condition:
        raise ValueError(message)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def validate(frame):
    require(frame == FRAME and all(type(frame[k]) in (int, float)
            for k in ("horizontalScale", "verticalScale", "metresPerUnit",
                      "generation", "tileM")), "wrong terrain frame")
    en = pyproj.Transformer.from_crs(6318, 6340, always_xy=True).transform(*frame["origin"])
    require(max(abs(a-b) for a, b in zip(en, (484724.6151178514, 3619815.1366035114)))
            < 1e-6, "origin mismatch")


def read_grid(path, digest, e, n):
    data = path.read_bytes()
    require(sha(data) == digest, "source digest mismatch")
    with rio.MemoryFile(data) as mem, mem.open() as src:
        components = pyproj.CRS(src.crs).sub_crs_list
        require([c.to_epsg() for c in components] == [6340, 5703]
                and "Geoid18" in src.crs.to_wkt()
                and src.shape == (2000, 2000) and src.dtypes == ("float32",)
                and src.tags().get("AREA_OR_POINT") == "Area"
                and src.scales == (1,) and src.offsets == (0,)
                and src.nodata == -999999
                and src.transform == rio.Affine(.5, 0, e, 0, -.5, n+1000),
                "unexpected USGS lattice, datum or units")
        grid = src.read(1)
        grid[src.read_masks(1) == 0] = np.nan
        return grid


def compile_tiles(manifest, root, target):
    validate(manifest["frame"])
    area = shape(manifest["area"])
    require(area.geom_type == "Polygon" and area.is_valid and not area.is_empty,
            "invalid corridor")
    target.mkdir(exist_ok=False)
    total = 0
    seen = set()
    with (target / "tiles.csv").open("w", newline="") as fp:
        writer = csv.writer(fp)
        writer.writerow(["id", "west", "north", "area_m2", "inside_px",
                         "valid_px", "nodata_px", "absent_px", "sha256", "state"])
        for key, digest in sorted(manifest["sources"].items()):
            require(len(key) == 6 and key.isascii() and key.isdigit(), "bad D24 key")
            e, n = int(key[:3])*1000, 3000000+int(key[3:])*1000
            grid = None if digest is None else read_grid(root/(key+".tif"), digest, e, n)
            clip = area.intersection(box(e, n, e+1000, n+1000))
            inside = geometry_mask([clip], (2000, 2000),
                                   rio.Affine(.5, 0, e, 0, -.5, n+1000), invert=True)
            for row in range(10):
                for col in range(10):
                    w, top = e+100*col, n+1000-100*row
                    size = clip.intersection(box(w, top-100, w+100, top)).area
                    if size <= 0:
                        continue
                    total += size
                    name = f"ss1-E{w}-N{top}"
                    require(name not in seen, "duplicate tile")
                    seen.add(name)
                    sl = np.s_[200*row:200*row+200, 200*col:200*col+200]
                    mask = inside[sl]
                    count = int(mask.sum())
                    valid, pin = 0, ""
                    if grid is not None:
                        heights = np.where(mask & np.isfinite(grid[sl]), grid[sl],
                                           np.float32(np.nan)).astype("<f4")
                        valid = int(np.isfinite(heights).sum())
                        if valid:
                            payload = heights.tobytes()
                            pin = sha(payload)
                            (target/(name+".f32")).write_bytes(payload)
                    writer.writerow([name, w, top, size, count, valid,
                                     count-valid if grid is not None else 0,
                                     count if grid is None else 0, pin, "HOLD"])
    require(abs(total-area.area) < .001, "unaccounted area")


if __name__ == "__main__":
    compile_tiles(json.loads(Path(sys.argv[1]).read_text()), Path(sys.argv[2]), Path(sys.argv[3]))

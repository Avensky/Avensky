"""Bake a north-up WGS84 game survey and satellite image from a city source manifest."""
import argparse
import base64
from contextlib import ExitStack
import hashlib
import json
import math
import shutil
import tempfile
import urllib.request
from pathlib import Path
from urllib.parse import urlsplit

import numpy as np
from osgeo import gdal
from PIL import Image, ImageFilter
from scipy import ndimage


def read_bounds(frame):
    bounds = json.loads(frame.read_text())["bounds"]
    if len(bounds) != 4 or not all(math.isfinite(n) for n in bounds):
        raise ValueError("Expected four finite WGS84 bounds")
    west, south, east, north = bounds
    if not (-180 <= west < east <= 180 and -90 <= south < north <= 90):
        raise ValueError("Expected west, south, east, north WGS84 bounds without antimeridian crossing")
    return bounds


def dimensions(layer):
    size = layer["size"]
    if len(size) != 2 or not all(type(n) is int and n >= 1 for n in size):
        raise ValueError("Raster size must specify positive integer columns and rows")
    return size


def checksum(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def pinned_source(cache, base, raster):
    uri, digest = raster["uri"], raster["sha256"]
    if not uri.startswith("https://"):
        path = base / uri
        if checksum(path) != digest:
            raise ValueError(f"Unexpected source contents from {path}")
        return str(path)

    name = Path(urlsplit(uri).path).name
    legacy = cache / name
    if legacy.is_file() and checksum(legacy) == digest:
        return str(legacy)
    if len(digest) != 64 or any(c not in "0123456789abcdef" for c in digest):
        raise ValueError("Expected a lowercase SHA-256 digest")
    path = cache / digest / name
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.is_file() and checksum(path) == digest:
        return str(path)
    with tempfile.TemporaryDirectory(dir=cache) as staging:
        download = Path(staging) / path.name
        with urllib.request.urlopen(uri, timeout=90) as response, download.open("wb") as target:
            shutil.copyfileobj(response, target)
        if checksum(download) != digest:
            raise ValueError(f"Unexpected source contents from {uri}")
        download.replace(path)
    return str(path)


def source_tiles(layer, cache, base):
    if not layer["credit"].strip() or not layer["rasters"]:
        raise ValueError("Survey source requires a credit and at least one pinned raster")
    return [pinned_source(cache, base, raster) for raster in layer["rasters"]]


def warp(paths, bounds, width, height, resampling, **options):
    return gdal.Warp("", paths, format="MEM", dstSRS="EPSG:4326", outputBounds=bounds,
                     width=width, height=height, resampleAlg=resampling, **options).ReadAsArray()


def marine_fraction(classes, width, height, edges):
    # North is the first raster row. Only water connected to selected frame edges
    # may flatten the DEM. With no ocean edge, reservoirs keep their elevation.
    coverage = (classes == 80).reshape(height, 4, width, 4).mean(axis=(1, 3))
    components, _ = ndimage.label(coverage > 0.12, np.ones((3, 3)))
    boundaries = {"west": components[:, 0], "east": components[:, -1],
                  "north": components[0], "south": components[-1]}
    if not isinstance(edges, list) or any(edge not in boundaries for edge in edges):
        raise ValueError("marineEdges must list west, east, north or south")
    if not edges:
        return np.zeros_like(coverage)
    labels = np.unique(np.concatenate([boundaries[edge] for edge in edges]))
    return coverage * np.isin(components, labels[labels != 0])


def fill_offshore_nodata(classes, edges):
    """WorldCover omits distant open water. Require an ocean edge and a water-only rim."""
    missing = classes == 0
    if not missing.any():
        return
    labels, count = ndimage.label(missing, np.ones((3, 3)))
    borders = {"west": labels[:, 0], "east": labels[:, -1],
               "north": labels[0], "south": labels[-1]}
    edge_labels = set(np.concatenate([borders[edge] for edge in edges])) if edges else set()
    for i in range(1, count + 1):
        patch = labels == i
        rim = ndimage.binary_dilation(patch, structure=np.ones((3, 3))) & ~patch
        if i not in edge_labels or not rim.any() or not np.all(classes[rim] == 80):
            raise ValueError("Unverified WorldCover gap next to land or away from an ocean edge")
    classes[missing] = 80


def rows(array):
    return [base64.b64encode(row.tobytes()).decode("ascii") for row in array]


def material_coverage(cells, output):
    """Vegetation and shoreline blend masks in exactly the north-up survey frame."""
    size = (cells.shape[1], cells.shape[0])
    values = Image.frombytes("L", size, cells.tobytes())
    # Low nibble: tree, shrub, grass, crop, built-up, bare, snow, water, wetland, moss.
    vegetation = [0, 225, 185, 245, 195, 90, 12, 0, 0, 210, 160, 0, 0, 0, 0, 210]
    grass = values.point([vegetation[v & 15] for v in range(256)]).filter(ImageFilter.GaussianBlur(.6))
    marine = values.point([(v >> 4) * 17 for v in range(256)])
    shore = marine.filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(1.0))
    Image.merge("RGB", (grass, shore, Image.new("L", size))).save(output, lossless=True, method=6)


def survey(layer, bounds, cache, base, target, cover_target=None):
    width, height = dimensions(layer)
    elevation_files = source_tiles(layer["elevation"], cache, base)
    cover_files = source_tiles(layer["worldCover"], cache, base)
    heights = warp(elevation_files, bounds, width, height, "average", dstNodata=float("nan"),
                   outputType=gdal.GDT_Float32)
    classes = warp(cover_files, bounds, width * 4, height * 4, "near", dstNodata=0)
    if heights.shape != (height, width) or classes.shape != (height * 4, width * 4):
        raise ValueError("Expected single-band elevation and WorldCover rasters")
    if layer.get("fillOffshoreNodata"):
        fill_offshore_nodata(classes, layer["marineEdges"])
    if not np.all(np.isin(classes, [10, 20, 30, 40, 50, 60, 70, 80, 90, 95, 100])):
        raise ValueError("Missing or unknown WorldCover classification within the frame")
    marine = marine_fraction(classes, width, height, layer["marineEdges"])
    # Missing offshore DEM cells have no effect on the game seabed. A shoreline
    # cell containing land still needs a measured height for road contact.
    missing = ~np.isfinite(heights)
    if np.any(missing & (marine < 1)):
        raise ValueError("Missing inland or shoreline elevation sample within the frame")
    heights[missing] = 0
    metres = np.rint(heights)
    limits = np.iinfo(np.int16)
    if np.any((metres < limits.min) | (metres > limits.max)):
        raise ValueError("Elevation outside signed 16-bit metre range")
    wet_fraction = np.rint(marine * 15).astype(np.uint8)
    centres = classes[2::4, 2::4].astype(np.uint8)
    # Preserve the existing low nibble for all decade codes. Mangroves (95)
    # need their own value to distinguish them from herbaceous wetlands (90).
    landclass = np.where(centres == 95, 15, centres // 10).astype(np.uint8)
    cells = wet_fraction * 16 + landclass
    data = {
        "bounds": bounds,
        "columns": width,
        "rows": height,
        "elevationMetresInt16LE": rows(metres.astype("<i2")),
        "marineFractionAndCover": rows(cells),
    }
    target.write_text(json.dumps(data, indent=1) + "\n")
    if cover_target is not None:
        material_coverage(cells, cover_target)


def satellite(layer, bounds, base, target):
    width, height = dimensions(layer)
    if not layer["credit"].strip() or not layer["description"].strip() or not layer["rasters"]:
        raise ValueError("Imagery requires a credit, a description and at least one RGB raster")
    paths = [f"/vsicurl/{uri}" if uri.startswith("https://") else str(base / uri)
             for uri in layer["rasters"]]
    rgba = warp(paths, bounds, width, height, "bilinear", srcNodata=0, dstAlpha=True)
    if rgba.shape != (4, height, width) or rgba.dtype != np.uint8:
        raise ValueError("Expected an 8-bit RGB imagery mosaic")
    if not np.all(rgba[3]):
        raise ValueError("The imagery does not cover the footprint")
    metadata = Image.Exif()
    metadata[270] = layer["description"] + " Bounds WGS84: " + ", ".join(map(str, bounds)) + "."
    metadata[33432] = layer["credit"]
    Image.fromarray(rgba[:3].transpose(1, 2, 0)).save(target, quality=88, method=5, exif=metadata)


def bake(manifest, cache, only=None, output_dir=None):
    config = json.loads(manifest.read_text())
    base = manifest.parent
    bounds = read_bounds(base / config["frame"])
    cache.mkdir(parents=True, exist_ok=True)
    products = [only] if only else ["survey", "imagery"]
    with ExitStack() as staging:
        outputs = {}
        def stage(filename):
            output = base / filename
            if output_dir is not None:
                output = output_dir / output.name
            output = output.resolve()
            if output in outputs:
                raise ValueError("Survey products must have separate output paths")
            output.parent.mkdir(parents=True, exist_ok=True)
            folder = staging.enter_context(tempfile.TemporaryDirectory(dir=output.parent))
            target = Path(folder) / output.name
            outputs[output] = target
            return target

        for name in products:
            layer = config[name]
            target = stage(layer["output"])
            if name == "survey":
                cover = stage(layer["materialCoverage"]) if "materialCoverage" in layer else None
                survey(layer, bounds, cache, base, target, cover)
            else:
                satellite(layer, bounds, base, target)
        for output, target in outputs.items():
            target.replace(output)
            print(output)


def main(default_manifest=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--config", type=Path, default=default_manifest, required=default_manifest is None,
                        help="City source manifest. Paths inside it are relative to the manifest.")
    parser.add_argument("--cache", type=Path, required=True)
    parser.add_argument("--only", choices=["survey", "imagery"])
    parser.add_argument("--output-dir", type=Path, help="Write product filenames in this directory")
    args = parser.parse_args()
    gdal.UseExceptions()
    for key, val in {"GDAL_DISABLE_READDIR_ON_OPEN": "EMPTY_DIR", "GDAL_HTTP_TIMEOUT": "45",
                     "GDAL_HTTP_MAX_RETRY": "3", "GDAL_HTTP_MULTIRANGE": "SERIAL"}.items():
        gdal.SetConfigOption(key, val)
    bake(args.config.resolve(), args.cache, args.only, args.output_dir)


if __name__ == "__main__":
    main()

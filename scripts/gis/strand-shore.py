"""Clip 2025 San Diego TIGER/Line area water to the native Coronado and Strand frame.

    python3 scripts/gis/strand-shore.py tl_2025_06073_areawater.zip > strandShore.json

Uses GDAL's Python bindings and GEOS. Source:
https://www2.census.gov/geo/tiger/TIGER2025/AREAWATER/tl_2025_06073_areawater.zip
"""

import hashlib
import json
from pathlib import Path
import runpy
import sys

from osgeo import ogr

ogr.UseExceptions()

# Keep the 200 m edge blend south of Imperial Beach and the Tijuana River
# estuary. The previous edge ran just 46 m south of the beach access.
# Extend north and west of the Coronado peninsula and the bay entrance.
BOUNDS = [-7200, -1850, 8500, 19456]  # west, north, east, south in game metres
DIGEST = "36bd03012b775391d0947dba239c6b4f3a90f4a8acbc7e6fa7639658bae0b26e"
project = runpy.run_path(str(Path(__file__).with_name("logan-census.py")))["projected"]


def polygons(shape):
    if shape.GetGeometryName() == "POLYGON":
        yield shape
    elif shape.GetGeometryName() in ("GEOMETRYCOLLECTION", "MULTIPOLYGON"):
        for part in shape:
            yield from polygons(part)


def crop(archive):
    if hashlib.sha256(archive.read_bytes()).hexdigest() != DIGEST:
        raise ValueError("Expected the 2025 San Diego county area-water archive")
    source = ogr.Open("/vsizip/" + str(archive.resolve()))
    layer = source.GetLayer(0)
    west, north, east, south = BOUNDS
    clip = ogr.CreateGeometryFromWkt(
        f"POLYGON (({west} {north},{east} {north},{east} {south},{west} {south},{west} {north}))"
    )
    parts = ogr.Geometry(ogr.wkbMultiPolygon)
    # A loose geographic prefilter. Only the native-frame clip fixes the edges.
    layer.SetSpatialFilterRect(-117.25, 32.53, -117.05, 32.74)
    for feature in layer:
        for polygon in polygons(feature.GetGeometryRef()):
            local = ogr.Geometry(ogr.wkbPolygon)
            for original in polygon:
                ring = ogr.Geometry(ogr.wkbLinearRing)
                for lon, lat in original.GetPoints():
                    ring.AddPoint_2D(*project((lon, lat)))
                local.AddGeometry(ring)
            for part in polygons(local.MakeValid().Intersection(clip)):
                if not part.IsEmpty():
                    parts.AddGeometry(part)
    # Union adjacent water records before simplifying. Islands, causeways
    # and marina fingers remain holes in the resulting footprint.
    coast = parts.UnionCascaded().SimplifyPreserveTopology(2.0)
    rings = []
    for polygon in polygons(coast):
        for ring in polygon:
            vertices = [[round(x, 2), round(z, 2)] for x, z in ring.GetPoints()[:-1]]
            start = min(range(len(vertices)), key=vertices.__getitem__)
            rings.append(vertices[start:] + vertices[:start])
    return {"bounds": BOUNDS, "rings": sorted(rings)}


if __name__ == "__main__":
    print(json.dumps(crop(Path(sys.argv[1])), separators=(",", ":")))

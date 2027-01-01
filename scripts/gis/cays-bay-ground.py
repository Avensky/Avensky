#!/usr/bin/env python3
"""Bake the reviewed ground cells required by the Cays road-speed stopping horizon.

Each 10 m page uses four 5 m quads. Check the source surface and surviving
pavement at quarter-metre intervals before emitting the nine native heights.
"""
import argparse
import importlib.util
import json
from pathlib import Path
import sys

import numpy as np


def tile_surface(rows, u, v):
    """Interpolate NW to SE across native triangles with the SW–NE diagonal."""
    c = np.minimum(1, u.astype(int) // 5)
    r = np.minimum(1, v.astype(int) // 5)
    u, v = u / 5 - c, v / 5 - r
    nw, sw = rows[r, c], rows[r + 1, c]
    ne, se = rows[r, c + 1], rows[r + 1, c + 1]
    return np.where(
        u + v <= 1,
        (1 - u - v) * nw + u * ne + v * sw,
        (u + v - 1) * se + (1 - v) * ne + (1 - u) * sw,
    )


def bake(repo, cache, room):
    folder = repo / "scripts/gis"
    sys.path.insert(0, str(folder.resolve()))
    spec = importlib.util.spec_from_file_location("cays_dem", folder / "coronado-street-grades.py")
    grade = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(grade)
    meta = json.loads((repo / "frontend/src/worldBuilder/roads/coronadoStreetGrades.json").read_bytes())["source"]
    aerial = json.loads(Path(__file__).with_name("cays-bay-ground-imagery.json").read_bytes())
    cells = [tuple(row["key"]) for row in aerial["footprints"]]
    if len(cells) != 8 or len(set(cells)) != len(cells):
        raise ValueError("Expected the eight individually reviewed land cells.")
    native = importlib.import_module("cays-native-grade-check")
    origin = np.array(grade.ORIGIN)
    bounds = (np.array(cells) - origin) * [1., -1.]
    layer = native.read_layers(room, grade.ORIGIN, np.vstack([bounds, bounds + 10.]))
    uv = np.linspace(0., 10., 41)
    u, v = np.meshgrid(uv, uv)
    tiles, pins = [], {}
    for e, n in cells:
        distance = min(
            np.hypot(x - np.clip(x, e, e + 10), y - np.clip(y, n - 10, n))
            for x, y in meta["structureReviewPointsEPSG6340"].values()
        )
        if distance <= meta["structureReviewRadiusM"]:
            raise ValueError("Ground verification intersects a protected structure.")
        xy = np.column_stack([e - origin[0] + u.ravel(), origin[1] - n + v.ravel()])
        height, sources = grade.tile_samples(*xy.T, cache, False, meta["tilesSha256"])
        if not np.isfinite(height).all():
            raise ValueError("Void in a ground cell.")
        rows = np.round(height.reshape(u.shape)[::20, ::20] - 2., 4)
        surface = tile_surface(rows, u, v).ravel()
        road, earth = layer[2].query(xy), layer[1].query(xy)
        asphalt = np.isfinite(road) & (~np.isfinite(earth) | (road >= earth - .015))
        if np.any(surface[asphalt] > road[asphalt] - .025):
            raise ValueError("Ground would obstruct existing pavement.")
        error = np.abs(surface - (height - 2.))
        pins.update(sources)
        tiles.append({
            "key": [e, n], "rows": rows.tolist(),
            "terrainRangeNavd88M": [round(float(height.min()), 3), round(float(height.max()), 3)],
            "maxCompressionErrorM": round(float(error.max()), 3),
            "maxUnderPavementLoweringM": 0.0,
            "points": len(height), "pavementSamples": int(asphalt.sum()),
            "structureClearanceM": round(float(distance), 2),
        })
    return {
        "version": 1, "tiles": tiles,
        "source": {
            "horizontal": "EPSG:6340",
            "vertical": "USGS San Diego County D24 0.5 m NAVD88, local Y = NAVD88 - 2 m",
            "demTilesSha256": pins,
            "photo": "USDA NAIP 2022, CDFW natural-color ImageServer; complete 10 m terrestrial footprint review",
            "aerialReview": "cays-bay-ground-imagery.json", "collisionSha256": native.COLLISION_PIN,
            "permittedUse": "Ordinary ground only; does not establish traffic lane or shoulder use.",
        },
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("cache", "room", "output"):
        parser.add_argument(name, type=Path)
    parser.add_argument("--repo", type=Path, default=Path(__file__).resolve().parents[2])
    args = parser.parse_args()
    data = bake(args.repo, args.cache, args.room)
    args.output.write_text(json.dumps(data, separators=(",", ":"), allow_nan=False) + "\n")

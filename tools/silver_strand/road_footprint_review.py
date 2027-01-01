"""Offline acquisition review for projected 1:1 transport footprints.

Inputs remain private; this script never emits executable world geometry or
grants admission. A finite indexed terrain window is not a dry-ground approval.
Even reviewed terrain support is not approval for a road, overpass or bikeway.
Requires Shapely >= 2.0.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import math
from collections import defaultdict
from pathlib import Path

from shapely.geometry import LineString, box, shape
from shapely.ops import unary_union
from shapely.prepared import prep

FRAME = "EPSG:6340"
GRID = 10
MAX_WINDOWS = 250_000
MAX_RADIUS = 100.0
GAME_FRAME = {"crs": FRAME, "east_origin": 484724.6151178514,
              "north_origin": 3619815.1366035114, "game_zero_navd88": 2}
MAP_ID = "binational_practice"


def pinned_json(path: Path, digest: str):
    raw = path.read_bytes()
    if hashlib.sha256(raw).hexdigest() != digest:
        raise ValueError(f"Digest mismatch: {path.name}")
    return json.loads(raw)


def grid_key(value):
    if (not isinstance(value, (list, tuple)) or len(value) != 2
            or any(type(x) is not int or x % GRID for x in value)):
        raise ValueError("Expected integer 10 m window key")
    e, n = value
    if not (0 <= e <= 1_000_000 and 0 <= n <= 10_000_000):
        raise ValueError("Window key outside projected coordinate range")
    return e, n


def unique_keys(values):
    result = set()
    for value in values:
        k = grid_key(value)
        if k in result:
            raise ValueError("Duplicate window key")
        result.add(k)
    return result


def window(k):
    e, n = k
    # D24 0.5 m pixel-centre lattice: W+0.25, N-0.25.
    return box(e + .25, n - 10.25, e + 10.25, n - .25)


def route_line(coords):
    if not isinstance(coords, list) or not 2 <= len(coords) <= 100_000:
        raise ValueError("Invalid centreline size")
    for pt in coords:
        if (not isinstance(pt, list) or len(pt) != 2
                or any(type(v) not in (int, float) or not math.isfinite(v) for v in pt)
                or not (0 <= pt[0] <= 1_000_000 and 0 <= pt[1] <= 10_000_000)):
            raise ValueError("Invalid EPSG:6340 EN coordinate")
    line = LineString(coords)
    if line.is_empty or not line.is_valid or not 0 < line.length <= 100_000:
        raise ValueError("Invalid or oversize centreline")
    return line


def required_windows(line, radius):
    if type(radius) not in (float, int) or not math.isfinite(radius) or not 0 < radius <= MAX_RADIUS:
        raise ValueError("Invalid acquisition radius")
    # Polygon is an explicit diagnostic buffer, not a surveyed lane edge.
    # Split long line segments to avoid traversing a diagonal's entire bbox.
    polygon = line.buffer(radius, quad_segs=16)
    if polygon.is_empty or not polygon.is_valid:
        raise ValueError("Invalid footprint")
    candidates = set()
    coords = list(line.segmentize(100).coords)
    for a, b in zip(coords, coords[1:]):
        e0 = math.floor((min(a[0], b[0]) - radius - .25) / GRID) * GRID
        e1 = math.floor((max(a[0], b[0]) + radius - .25) / GRID) * GRID
        n0 = math.ceil((min(a[1], b[1]) - radius + .25) / GRID) * GRID
        n1 = math.ceil((max(a[1], b[1]) + radius + .25) / GRID) * GRID
        candidates.update((e, n) for e in range(e0, e1 + GRID, GRID)
                          for n in range(n0, n1 + GRID, GRID))
        if len(candidates) > MAX_WINDOWS:
            raise ValueError("Acquisition footprint exceeds window budget")
    prepared = prep(polygon)
    result = {}
    for k in sorted(candidates):
        cell = window(k)
        if prepared.intersects(cell):
            area = polygon.intersection(cell).area
            if area > 0:
                result[grid_key(k)] = area
    # Detect omitted slivers/windows, rather than returning a truncated queue.
    if not math.isclose(sum(result.values()), polygon.area, rel_tol=1e-8, abs_tol=1e-6):
        raise ValueError("Footprint area did not partition onto window lattice")
    return polygon, result


def analyze(manifest, mesh):
    if (manifest.get("crs") != FRAME or mesh.get("format") != "avensky-game-terrain-mesh"
            or type(mesh.get("version")) is not int or mesh["version"] != 1
            or mesh.get("map_id") != MAP_ID or manifest.get("map_id") != MAP_ID
            or any(type(mesh.get(k)) not in (int, float) or mesh[k] != 1
                   for k in ("horizontal_scale", "vertical_scale"))
            or type(mesh.get("tile_m")) not in (int, float) or mesh["tile_m"] != GRID
            or mesh.get("terrain_frame") != GAME_FRAME):
        raise ValueError("Map/frame mismatch")
    reviewed = unique_keys([c[:2] for c in mesh["cells"]])
    indexed = unique_keys(manifest["indexed_window_keys"])
    if not reviewed or not reviewed <= indexed:
        raise ValueError("Indexed terrain does not contain every reviewed window")
    reviewed_union = unary_union([window(k) for k in sorted(reviewed)])

    holds = {}
    for hold in manifest.get("hold_regions", []):
        name = hold["id"]
        if not isinstance(name, str) or not name or name in holds:
            raise ValueError("Invalid/duplicate hold identity")
        geometry = shape(hold["geometry"])
        if geometry.is_empty or not geometry.is_valid or geometry.has_z:
            raise ValueError("Invalid two-dimensional hold geometry")
        holds[name] = geometry

    rows = []
    queue = defaultdict(set)
    footprints = {}
    route_hold_geometry = {}
    for route in manifest["routes"]:
        name = route["id"]
        if not isinstance(name, str) or not name or name in footprints:
            raise ValueError("Invalid/duplicate route identity")
        line = route_line(route["coords_en"])
        polygon, areas = required_windows(line, route["radius_m"])
        footprints[name] = polygon
        classes = defaultdict(lambda: {"windows": 0, "area_m2": 0.})
        route_holds = set()
        for k, area in areas.items():
            state = ("reviewed_terrain" if k in reviewed else
                     "indexed_unreviewed" if k in indexed else "not_in_index")
            classes[state]["windows"] += 1
            classes[state]["area_m2"] += area
            queue[k].add(name)
        for name_h, geometry in holds.items():
            if polygon.intersects(geometry):
                route_holds.add(name_h)
                route_hold_geometry[name, name_h] = prep(polygon.intersection(geometry))
        rows.append({
            "id": name, "radius_m": route["radius_m"], "length_m": line.length,
            "footprint_area_m2": polygon.area, "required_windows": len(areas),
            "terrain_coverage": {k: classes[k] for k in
                                 ("reviewed_terrain", "indexed_unreviewed", "not_in_index")},
            "terrain_footprint_covered": set(areas) <= reviewed,
            "distance_to_reviewed_terrain_m": polygon.distance(reviewed_union),
            "explicit_holds": sorted(route_holds),
            "travel_status": "HOLD",  # never grant road/deck/water/route admission
        })
    if not rows or len(queue) > MAX_WINDOWS:
        raise ValueError("Empty or oversize route queue")
    window_rows = []
    for k, route_names in sorted(queue.items()):
        cell = window(k)
        # Explicit hold tags apply to the actual route footprint inside this
        # cell, not unrelated parts of the grid square.
        tags = sorted(h for h in holds
                      if any((r, h) in route_hold_geometry and
                             route_hold_geometry[r, h].intersects(cell)
                             for r in route_names))
        window_rows.append({
            "west": k[0], "north": k[1],
            "terrain_status": ("reviewed_terrain" if k in reviewed else
                               "indexed_unreviewed" if k in indexed else "not_in_index"),
            "routes": ";".join(sorted(route_names)),
            "distance_to_reviewed_m": round(cell.distance(reviewed_union), 6),
            "explicit_holds": ";".join(tags),
            "travel_status": "HOLD",
        })
    window_rows.sort(key=lambda r: (r["distance_to_reviewed_m"], r["west"], r["north"]))
    return rows, window_rows


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("manifest", type=Path)
    p.add_argument("mesh", type=Path)
    p.add_argument("out", type=Path)
    p.add_argument("--manifest-sha", required=True)
    p.add_argument("--mesh-sha", required=True)
    args = p.parse_args()
    routes, queue = analyze(pinned_json(args.manifest, args.manifest_sha),
                            pinned_json(args.mesh, args.mesh_sha))
    args.out.mkdir(exist_ok=False, parents=True)
    summary = {"mode": "PRIVATE_ACQUISITION_ONLY", "crs": FRAME,
               "manifest_sha256": args.manifest_sha, "mesh_sha256": args.mesh_sha,
               "routes": routes, "unique_windows": len(queue),
               "travel_approved_m": 0}
    (args.out / "summary.json").write_text(json.dumps(summary, indent=2) + "\n")
    with (args.out / "windows.csv").open("w", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=list(queue[0]))
        writer.writeheader()
        writer.writerows(queue)


if __name__ == "__main__":
    main()

"""Build a shared Y-up render/collision mesh from the street ground patch format."""
import argparse
from bisect import bisect_left, bisect_right
from collections import defaultdict
from array import array
import csv
import gzip
import hashlib
import json
import math
from pathlib import Path
import struct
import sys

NODATA = -32768


def road_segments(path):
    """Read the center trace of the existing road-detail sample export."""
    if path is None:
        return []
    segments = []
    previous = None
    with (gzip.open if path.suffix == ".gz" else open)(path, "rt", newline="") as file:
        for row in csv.DictReader(file):
            if float(row["offset_m"]) != 0:
                continue
            edge, station = row["tlid"], int(row["section"])
            x, z = float(row["x_m"]), float(row["z_m"])
            if not math.isfinite(x) or not math.isfinite(z):
                raise ValueError("Nonfinite street position")
            if previous and previous[0] == edge:
                if station != previous[1] + 1:
                    raise ValueError("Missing or unordered street section")
                segments.append((previous[2], previous[3], x, z))
            elif station != 0:
                raise ValueError("Street trace must start at section zero")
            previous = edge, station, x, z
    if not segments:
        raise ValueError("No street centerline segments in the supplied profile")
    return segments


def validate(p):
    rows = p["rows"]
    if (not all(math.isfinite(p[k]) for k in ("x", "z", "step")) or p["step"] <= 0
        or len(rows) < 2 or len(rows[0]) < 2
        or any(len(r) != len(rows[0]) or any(type(h) is not int or not -32768 <= h <= 32767
                                             for h in r) for r in rows)):
        raise ValueError("Invalid signed ground-height patch")


def cell_masks(p, segments, radius):
    rows, step = p["rows"], p["step"]
    w, h = len(rows[0])-1, len(rows)-1
    # Conservative swept street box. Touching the cell edge protects both cells.
    hero = [bytearray(w) for _ in range(h)]
    last = None
    for x1, z1, x2, z2 in segments:
        lo = max(0, math.ceil((min(x1, x2)-radius-p["x"])/step)-1)
        hi = min(w, math.floor((max(x1, x2)+radius-p["x"])/step)+1)
        top = max(0, math.ceil((min(z1, z2)-radius-p["z"])/step)-1)
        end = min(h, math.floor((max(z1, z2)+radius-p["z"])/step)+1)
        if lo >= hi or top >= end or (lo, hi, top, end) == last:
            continue
        last = (lo, hi, top, end)
        fill = bytes([1]) * (hi-lo)
        for j in range(top, end):
            hero[j][lo:hi] = fill
    # Integral images allow constant-time checks for holes and protected cells.
    dry, keep, mask = [[0]*(w+1)], [[0]*(w+1)], []
    for j in range(h):
        dry_row, keep_row, visible = [0], [0], bytearray(w)
        valid_count = kept_count = 0
        for i in range(w):
            valid = (rows[j][i] != NODATA and rows[j][i+1] != NODATA
                     and rows[j+1][i] != NODATA and rows[j+1][i+1] != NODATA)
            visible[i] = valid
            valid_count += valid
            kept_count += valid and hero[j][i]
            dry_row.append(dry[-1][i+1] + valid_count)
            keep_row.append(keep[-1][i+1] + kept_count)
        mask.append(visible)
        dry.append(dry_row)
        keep.append(keep_row)
    return dry, keep, mask


def rect(prefix, i, j, end, bot):
    return prefix[bot][end]-prefix[j][end]-prefix[bot][i]+prefix[j][i]


def bound(rows, i, j, n, limit):
    # For a single affine plane P, source and candidate interpolate heights
    # whose residuals h-P are all within [min,max]. Their vertical difference
    # anywhere is therefore <= max-min, including inside crossed triangles.
    dx = rows[j][i+n]-rows[j][i]+rows[j+n][i+n]-rows[j+n][i]
    dz = rows[j+n][i]-rows[j][i]+rows[j+n][i+n]-rows[j][i+n]
    scale = 2*n
    low = high = rows[j][i]*scale
    for v in range(n+1):
        row = rows[j+v]
        for u in range(n+1):
            residual = row[i+u]*scale-u*dx-v*dz
            low = min(low, residual)
            high = max(high, residual)
            if high-low > limit*scale:
                return None
    return (high-low)/scale


def compile_patch(p, units, segments, radius, tolerance, span):
    validate(p)
    rows, step = p["rows"], p["step"]
    w, h = len(rows[0])-1, len(rows)-1
    if any(struct.unpack("<f", struct.pack("<f", i*step))[0] != i*step
           for i in range(max(w, h)+1)):
        raise ValueError("Local horizontal samples must be exactly representable as glTF floats")
    dry, keep, mask = cell_masks(p, segments, radius)
    vertex_ids, positions, indices = {}, array("f"), array("I")
    max_bound = rounding = 0.
    witnesses = {}

    def vertex(i, j):
        nonlocal rounding
        key = (i, j)
        if key not in vertex_ids:
            vertex_ids[key] = len(positions)//3
            height = rows[j][i]/units
            positions.extend((i*step, height, j*step))
            rounding = max(rounding, abs(height-positions[-2]))
        return vertex_ids[key]

    leaves = []

    def select(i, j, n):
        nonlocal max_bound
        end, bot = min(w, i+n), min(h, j+n)
        if i >= end or j >= bot:
            return
        count = rect(dry, i, j, end, bot)
        if count == 0:
            return
        if n == 1:
            leaves.append((i,j,n))
            return
        if n*step <= span and count == n*n and not rect(keep, i, j, end, bot):
            error = bound(rows, i, j, n, tolerance*units)
            if error is not None:
                max_bound = max(max_bound, error/units)
                leaves.append((i,j,n))
                return
        half = n//2
        for di, dj in ((0,0), (half,0), (0,half), (half,half)):
            select(i+di, j+dj, half)

    select(0, 0, 1 << (max(w,h)-1).bit_length())
    # Share leaf corners across interior edges. Preserve every exposed source
    # edge around the patch, water/NoData and disjoint neighboring patches.
    horizontal, vertical = defaultdict(set), defaultdict(set)
    for i, j, n in leaves:
        for v in (j,j+n):
            horizontal[v].update((i,i+n))
        for u in (i,i+n):
            vertical[u].update((j,j+n))
    for j, row in enumerate(mask):
        for i, valid in enumerate(row):
            if not valid:
                continue
            if not j or not mask[j-1][i]:
                horizontal[j].update((i,i+1))
            if j+1 == h or not mask[j+1][i]:
                horizontal[j+1].update((i,i+1))
            if not i or not row[i-1]:
                vertical[i].update((j,j+1))
            if i+1 == w or not row[i+1]:
                vertical[i+1].update((j,j+1))
    horizontal = {k:sorted(cuts) for k,cuts in horizontal.items()}
    vertical = {k:sorted(cuts) for k,cuts in vertical.items()}

    def interior(cuts, start, end):
        return cuts[bisect_right(cuts,start):bisect_left(cuts,end)]

    for i,j,n in leaves:
        if n == 1 and keep[j+1][i+1]-keep[j][i+1]-keep[j+1][i]+keep[j][i]:
            witnesses.setdefault("hero", len(indices)//3)
        elif n > 1:
            witnesses.setdefault("simplified", len(indices)//3)
        nw, sw, ne, se = vertex(i,j), vertex(i,j+n), vertex(i+n,j), vertex(i+n,j+n)
        if n == 1:
            indices.extend((nw,sw,ne, ne,sw,se))
            continue
        left = interior(vertical[i],j,j+n)
        south = interior(horizontal[j+n],i,i+n)
        right = interior(vertical[i+n],j,j+n)
        north = interior(horizontal[j],i,i+n)
        if not (left or south or right or north):
            indices.extend((nw,sw,ne, ne,sw,se))
        else:
            mid = vertex(i+n//2, j+n//2)
            ring = ([nw]+[vertex(i,v) for v in left]+[sw]+[vertex(u,j+n) for u in south]
                    +[se]+[vertex(i+n,v) for v in reversed(right)]
                    +[ne]+[vertex(u,j) for u in reversed(north)])
            for a, b in zip(ring, ring[1:]+ring[:1]):
                indices.extend((mid, a, b))
    stats = {"sourceTriangles":2*dry[-1][-1], "meshTriangles":len(indices)//3,
             "sourceCells":dry[-1][-1], "heroCells":keep[-1][-1],
             "vertices":len(vertex_ids), "maxVerticalBoundM":max_bound,
             "maxFloatHeightRoundingM":rounding, "witnesses":witnesses}
    return positions, indices, stats


class GroundGLB:
    """One position accessor and one index accessor per visible/solid patch."""
    def __init__(self):
        self.blob = bytearray()
        self.doc = {"asset":{"version":"2.0","generator":"Avensky ground mesh"},
                    "scene":0, "scenes":[{"nodes":[]}], "nodes":[], "meshes":[],
                    "accessors":[], "bufferViews":[]}

    def accessor(self, data, kind, components, target, dims):
        if sys.byteorder != "little":
            data.byteswap()
        self.blob.extend(bytes((-len(self.blob)) % 4))
        view = len(self.doc["bufferViews"])
        self.doc["bufferViews"].append({"buffer":0,"byteOffset":len(self.blob),
                                        "byteLength":len(data)*data.itemsize,"target":target})
        self.blob.extend(data.tobytes())
        a = {"bufferView":view,"componentType":kind,"type":components,
             "count":len(data)//dims}
        if sys.byteorder != "little":
            data.byteswap()
        if components == "VEC3":
            a["min"] = [min(data[i::3]) for i in range(3)]
            a["max"] = [max(data[i::3]) for i in range(3)]
        self.doc["accessors"].append(a)
        return len(self.doc["accessors"])-1

    def add(self, p, pts, ids, source_patch, witnesses):
        pos = self.accessor(pts, 5126, "VEC3", 34962, 3)
        small = len(pts)//3 < 65536
        idx = self.accessor(array("H", ids) if small else ids, 5123 if small else 5125,
                            "SCALAR", 34963, 1)
        k = len(self.doc["nodes"])
        self.doc["meshes"].append({"primitives":[{"attributes":{"POSITION":pos},"indices":idx,
                         "extras":{"sourcePatch":source_patch,"witnesses":witnesses}}]})
        self.doc["nodes"].append({"mesh":k,"translation":[p["x"],0,p["z"]]})
        self.doc["scenes"][0]["nodes"].append(k)

    def bytes(self):
        self.doc["buffers"] = [{"byteLength":len(self.blob)}]
        raw = json.dumps(self.doc, separators=(",",":"), allow_nan=False).encode("utf-8")
        raw += b" " * (-len(raw)%4)
        self.blob.extend(bytes((-len(self.blob))%4))
        total = 28+len(raw)+len(self.blob)
        return (struct.pack("<4sII",b"glTF",2,total)+struct.pack("<I4s",len(raw),b"JSON")
                +raw+struct.pack("<I4s",len(self.blob),b"BIN\0")+self.blob)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("ground", type=Path, help="streetGround or ibGround patch JSON")
    parser.add_argument("out", type=Path, help="new .glb file")
    parser.add_argument("--height-reference", help="label of existing Y values; no height shift")
    parser.add_argument("--street-samples", type=Path, help="road-detail samples.csv[.gz]")
    parser.add_argument("--hero-radius-m", type=float, default=12.)
    parser.add_argument("--error-m", type=float, default=0.15)
    parser.add_argument("--max-span-m", type=float, default=160.)
    args = parser.parse_args()
    for value in (args.hero_radius_m, args.error_m, args.max_span_m):
        if not math.isfinite(value) or value < 0:
            parser.error("Expected finite nonnegative metre settings")
    if args.max_span_m == 0 or args.out.suffix.lower() != ".glb":
        parser.error("Use a positive span and a .glb output")
    raw = args.ground.read_bytes()
    data = json.loads(raw)
    units = data.get("unitsPerMetre", 100)
    if type(units) is not int or units <= 0:
        raise ValueError("Invalid unitsPerMetre")
    reference = args.height_reference or data.get("heightReference", "unspecified")
    if not isinstance(reference, str) or not reference.strip():
        raise ValueError("Invalid height reference")
    segments = road_segments(args.street_samples)
    model, stats = GroundGLB(), []
    for patch_number, patch in enumerate(data["patches"]):
        pts, ids, report = compile_patch(patch, units, segments, args.hero_radius_m,
                                         args.error_m, args.max_span_m)
        stats.append(report)
        if ids:
            model.add(patch, pts, ids, patch_number, report["witnesses"])
    if not model.doc["nodes"]:
        raise ValueError("No complete dry ground cells")
    report = {k:sum(p[k] for p in stats) for k in
              ("sourceTriangles", "meshTriangles", "sourceCells", "heroCells", "vertices")}
    report.update({"gridSha256":hashlib.sha256(raw).hexdigest(), "unitsPerMetre":units,
                   "maxVerticalBoundM":max(p["maxVerticalBoundM"] for p in stats),
                   "maxFloatHeightRoundingM":max(p["maxFloatHeightRoundingM"] for p in stats),
                   "heightReference":reference,
                   "heroRadiusM":args.hero_radius_m,"requestedErrorM":args.error_m,
                   "maxSpanM":args.max_span_m})
    if args.street_samples:
        with args.street_samples.open("rb") as survey:
            report["streetSamplesSha256"] = hashlib.file_digest(survey,"sha256").hexdigest()
    model.doc["asset"]["extras"] = {"frame":"native metres, X east, Y up, Z south",
                                    "surface":"ground", "groundMesh":report}
    binary = model.bytes()
    with args.out.open("xb") as out:
        out.write(binary)
    print(json.dumps(dict(report, glbBytes=len(binary)), sort_keys=True))


if __name__ == "__main__":
    main()

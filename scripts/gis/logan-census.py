"""Crop a local Census TIGER/Line edge archive for public road authoring.

Usage: python3 scripts/gis/logan-census.py tl_2025_06073_edges.zip
No network, GIS installation, DBF address fields, or private map required.
The bounds cover the Logan street grid and the SR-75 bridge approach.
"""
import json
import struct
import sys
import zipfile

BASE = "tl_2025_06073_edges"
WEST, SOUTH, EAST, NORTH = -117.17, 32.682, -117.123, 32.707


def streets(archive):
    with zipfile.ZipFile(archive) as data:
        db = data.read(BASE + ".dbf")
        shapes = data.read(BASE + ".shp")
    count, offset, size = struct.unpack_from("<IHH", db, 4)
    cols, at = {}, 1
    for j in range(32, offset - 1, 32):
        if db[j] == 13:
            break
        key = db[j:j+11].split(b"\0")[0].decode("ascii")
        width = db[j+16]
        cols[key] = (at, at + width)
        at += width
    if at != size or struct.unpack_from("<I", shapes, 32)[0] != 3:
        raise ValueError("Expected a TIGER/Line polyline archive")
    pos = 100
    for i in range(count):
        rec, words = struct.unpack_from(">II", shapes, pos)
        start = pos + 8
        pos = start + words * 2
        if rec != i + 1 or pos > len(shapes):
            raise ValueError("Incomplete shape record")
        if words < 22:
            continue
        xmin, ymin, xmax, ymax, n, length = struct.unpack_from("<ddddII", shapes, start+4)
        if xmax < WEST or xmin > EAST or ymax < SOUTH or ymin > NORTH:
            continue
        row = db[offset+i*size:offset+(i+1)*size]
        def read(key):
            return row[slice(*cols[key])].strip().decode("utf-8", errors="replace")
        kind, name = read("MTFCC"), read("FULLNAME")
        if kind not in ("S1100", "S1200", "S1400", "S1630", "S1640"):
            continue
        if n != 1 or 48 + length*16 != words*2 or length < 2:
            raise ValueError("Review multipart geometry before import")
        points = [[round(v, 6) for v in xy] for xy in struct.iter_unpack("<dd", shapes[start+48:pos])]
        x, y = points[length // 2]
        if x < -117.149 or y < 32.691:
            if kind == "S1400" and not ("75" in name or "Br" in name):
                continue
        yield [int(read("TLID")), name, kind, points]


if __name__ == "__main__":
    for edge in sorted(streets(sys.argv[1])):
        print(json.dumps(edge, ensure_ascii=True, separators=(",", ":")))

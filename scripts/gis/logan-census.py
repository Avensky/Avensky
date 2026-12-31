"""Crop a local Census TIGER/Line edge archive for public road authoring.

Usage: python3 scripts/gis/logan-census.py tl_2025_06073_edges.zip
Append --strand-north to regenerate frontend/src/worldBuilder/roads/strandNorth.json.
No network, GIS installation, DBF address fields, or private map required.
The bounds cover the Logan street grid and the SR-75 bridge approach.
"""
import json
import struct
import sys
import zipfile

BASE = "tl_2025_06073_edges"
WEST, SOUTH, EAST, NORTH = -117.17, 32.682, -117.123, 32.707


def streets(archive, county=False):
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
        if not county and (xmax < WEST or xmin > EAST or ymax < SOUTH or ymin > NORTH):
            continue
        row = db[offset+i*size:offset+(i+1)*size]
        def read(key):
            return row[slice(*cols[key])].strip().decode("utf-8", errors="replace")
        kind, name = read("MTFCC"), read("FULLNAME")
        if kind not in ("S1100", "S1200", "S1400", "S1630", "S1640", "H3010", "H3020"):
            continue
        if n != 1 or 48 + length*16 != words*2 or length < 2:
            raise ValueError("Review multipart geometry before import")
        points = [[round(v, 6) for v in xy] for xy in struct.iter_unpack("<dd", shapes[start+48:pos])]
        x, y = points[length // 2]
        if not county and (x < -117.149 or y < 32.691):
            if kind == "S1400" and not ("75" in name or "Br" in name):
                continue
        yield [int(read("TLID")), name, kind, points]


# Successive source edge IDs identify a continuous road. Never bridge a
# missing segment by sorting by proximity. The last two chains are separate
# surveys of the two directions on one SR-75 deck. No ramp tails included.
CHAINS = [
    [195344942,195347901,635971475,635971541,636468433,647682123,195739536,612883931,612883932,648943092,648943093,195681416,195347964],
    [195344940,195344949,195681421,635971477,635971478,612709234,195739554,637685346,637685347,640044531,195347953,195347960],
    [195344938,612883865,612883866,649821434,635971498,195739552,638571788,195347931,195347958],
    [195344931,195344955,195344957,195347922,195756337,195347923,195347975],
    [612865044,612865045,612889517,612889518,612865009,612865010],
    [612889758,612889759,612883867,612883868,612865011,612865012,195344956,195344960],
    [612889551,612889552,612866926,612866927,612866937,612866938],
    [612866944,612866945,612866928,612866929,612866939,612866940,195348000],
    [195345025,195409467,195409466,195344989,195344992,195344990,195347969,195347919,195347921,635971501,635971500,195347926,635971545],
    [195753093,650369961,650369962,195739595,195745711,195739604,195739605,195739601,195652179,195652180,638575480,195739556,195741501],
]


STRAND = [195749444,195709785,195709786,601660051,601660050,195680175,195345066,195680179,195690205,195659783,195659782,195682288,195682287,195709674,195742330,195682279,195682264,195709647,195709646,195682271,195410124,195682301,195682300,195682295,623527807,652232532,652232533,632902764,195704542]


# SR-75 west from 9th, then north on the eastern carriageway. The county
# edge names change between State Rte 75 and Silver Strand Blvd at the Cays.
FROM_NINTH = [
    636005344, 636005347, 636005350, 644937177, 644937178, 636005356,
    636468050, 636005374, 652232528, 652232529, 636005380, 636468047,
    640260011, 640260012, 636468037, 656277057, 636468036, 636005456,
]
FROM_ORANGE = [
    636467997, 648942847, 648942848, 636007009, 601660044, 601660045,
    656284639, 636007395, 636007398, 653206726, 653188211, 636007608,
    636467985, 636005539, 636005536, 652130930, 652130931, 652130927,
    195742850, 652130663, 195709664, 195709645, 195709648,
]


def strand_north(records):
    """Survey guide only. The two TIGER chains overlap without sharing a node."""
    south, north = trace(records, FROM_NINTH), trace(records, FROM_ORANGE)
    # Keep the first vertex beyond the overlap on each side. This single
    # interpolated span south of the Cays does not authorize a routing edge.
    if not (north[-3][1] < south[-1][1] < north[-2][1] < north[-1][1] < south[-2][1]):
        raise ValueError("Review the Silver Strand TIGER overlap")
    return south[:-1] + north[-3::-1]


def projected(pt):
    # Same near-origin metre approximation as loganScenery.ts. Use the
    # approved frame as an estimate in the county crop. No address interpolation.
    lon, lat = pt
    dz = (32.716 - lat) * 110855
    dx = (lon + 117.163) * (93714 + .0094 * dz) - .00154 * dz
    return [round(dx + .25, 2), round(dz + .00154 * dx - 5e-8 * dx * dx + .25, 2)]


def trace(records, chain):
    parts = [records[key][1] for key in chain]
    xy = parts[0][:]
    if xy[-1] not in (parts[1][0], parts[1][-1]):
        xy.reverse()
    for part in parts[1:]:
        if part[-1] == xy[-1]:
            part = part[::-1]
        if part[0] != xy[-1]:
            raise ValueError("Discontinuous TIGER road")
        xy.extend(part[1:])
    return [projected(p) for p in xy]


def guides(archive):
    records = {key: (name, points) for key, name, _, points in streets(archive)}
    for chain in CHAINS[:-2]:
        yield dict(name=records[chain[0]][0], deck=False, points=trace(records, chain))
    a, b = (trace(records, chain) for chain in CHAINS[-2:])

    def height(line, x):
        for (u, v), (s, t) in zip(line, line[1:]):
            if u <= x <= s:
                return v + (t-v)*(x-u)/(s-u)
        raise ValueError("Outside paired bridge extent")

    if any(p[0] >= q[0] for line in (a,b) for p,q in zip(line,line[1:])):
        raise ValueError("Review bridge direction")
    left, right = max(a[0][0], b[0][0]), min(a[-1][0], b[-1][0])
    xs = sorted({x for x, _ in a+b if left <= x <= right})
    yield dict(name="Coronado Bridge", deck=True,
               points=[[x, round((height(a,x)+height(b,x))/2, 2)] for x in xs])


def inventory(archive, graph=False):
    """Index street edges without confusing similar names, crossings or decks."""
    from collections import Counter
    counts, near, streams = Counter(), Counter(), []
    for key, name, kind, points in streets(archive, True):
        if kind.startswith("H"):
            if name.endswith(" Riv") and any(-117.25 <= x <= -117.0 and 32.53 <= y <= 32.80 for x,y in points):
                streams.append([name, [projected(p) for p in points]])
            continue
        counts[kind] += 1
        if any(-117.195 <= x <= -117.04 and 32.535 <= y <= 32.73 for x,y in points):
            near[kind] += 1
        if graph:
            # Never infer lane counts, structure height or permitted turns
            # from centerlines. Explicit review fields survive the export.
            print(json.dumps({"id":key, "name":name, "mtfcc":kind, "lonlat":points,
                              "lanes":None, "level":None, "turns":None}, separators=(",", ":")))
    return dict(county=counts, bayWindow=near, rivers=streams)


if __name__ == "__main__":
    path = sys.argv[1]
    if "--index" in sys.argv:
        inventory(path, True)
    elif "--strand-north" in sys.argv:
        ids = set(FROM_NINTH + FROM_ORANGE)
        records = {k:(name,points) for k,name,_,points in streets(path,True) if k in ids}
        print(json.dumps(strand_north(records), separators=(",", ":")))
    elif "--strand" in sys.argv:
        records = {k:(name,points) for k,name,_,points in streets(path,True) if k in STRAND}
        print(json.dumps(trace(records,STRAND), separators=(",", ":")))
    elif "--rivers" in sys.argv:
        print(json.dumps(inventory(path)["rivers"], separators=(",", ":")))
    elif "--coverage" in sys.argv:
        print(json.dumps(inventory(path), separators=(",", ":")))
    else:
        print(json.dumps(list(guides(path)), separators=(",", ":")))

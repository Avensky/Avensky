"""Bind private Harbor Loop surfaces to two independently reviewed west landings."""
import argparse
import hashlib
import json
import math
import os
from pathlib import Path
import struct
import tempfile

MAP = "binational_practice"
DIRECTIONS = ("toward_i5", "toward_coronado")
# Same elevation allowance as the circuit-native reference ray.
MAX_ERROR_M = 0.35
MAX_PACK_BYTES = 192 * 1024 * 1024


def require(condition, why):
    if not condition:
        raise ValueError(why)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def digest_file(path):
    h = hashlib.sha256()
    with path.open("rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"), allow_nan=False).encode()


def point(p):
    require(isinstance(p, list) and len(p) == 3 and
            all(type(x) in (int, float) and math.isfinite(x) for x in p), "invalid metric position")
    return p


def vector(a, b):
    return (b[0]-a[0], b[2]-a[2])


def distance(a, b):
    return math.hypot(*vector(a, b))


def seats(document):
    data = document["seats"]
    require(set(data) == set(DIRECTIONS), "both directed west landings are required")
    locations = []
    bearings = []
    for name in DIRECTIONS:
        seat = data[name]
        require(isinstance(seat["station"], str) and seat["station"].strip(), "missing source station")
        a, b = map(point, seat["points"])
        locations.extend([a, b])
        v = vector(a, b)
        length = math.hypot(*v)
        require(length > 2 * MAX_ERROR_M, "travel-point separation is too small to distinguish direction")
        bearings.append([x/length for x in v])
    require(sum(a*b for a,b in zip(*bearings)) < 0, "both lane registrations face the same direction")
    require(distance(locations[0], locations[2]) > 2 * MAX_ERROR_M, "both lanes resolve to one seat")
    return locations


def triangle_height(p, a, b, c):
    u, v, w = vector(a, b), vector(a, c), vector(a, p)
    det = u[0]*v[1] - u[1]*v[0]
    if det >= -1e-7:  # same upward normal convention as circuit_mixed::mesh
        return None
    s = (w[0]*v[1] - w[1]*v[0]) / det
    t = (u[0]*w[1] - u[1]*w[0]) / det
    if min(s, t, 1-s-t) < -1e-7:
        return None
    return a[1]+s*(b[1]-a[1])+t*(c[1]-a[1])


def road_heights(data, origin, points):
    # The authoritative Catalog::decode still owns all physics admission checks.
    # Read its AVMIX001 format to compare native road faces with visual seat samples.
    require(len(data) <= MAX_PACK_BYTES and data[:8] == b"AVMIX001", "expected AVMIX001 collision")
    offset = 8

    def take(fmt):
        nonlocal offset
        size = struct.calcsize(fmt)
        require(offset + size <= len(data), "truncated collision")
        result = struct.unpack_from(fmt, data, offset)
        offset += size
        return result

    east, minus_north, count, deps = take("<ddII")
    require([east, -minus_north] == origin, "collision and registration frames disagree")
    require(0 < count <= 20000 and deps <= 20000, "invalid tile or dependency count")
    heights = [[] for _ in points]
    keys = set()
    for _ in range(count):
        x, n, kind = take("<iiI")
        require(kind in (1, 2, 3) and (x,n) not in keys, "invalid collision tile")
        keys.add((x,n))
        for is_road in ((False, True) if kind == 3 else (kind == 2,)):
            nv, nf = take("<II")
            require(3 <= nv <= 2400 and 0 < nf <= 800, "invalid native mesh size")
            vstart = offset
            offset += 12 * nv
            fstart = offset
            offset += 12 * nf
            require(offset <= len(data), "truncated native mesh")
            if not is_road:
                continue
            # A native road can spill into a directly adjacent owner tile.
            targets = [i for i,p in enumerate(points) if
                       x-east-10.003 <= p[0] <= x-east+20.003 and
                       -n-minus_north-10.003 <= p[2] <= -n-minus_north+20.003]
            if not targets:
                continue
            vertices = [struct.unpack_from("<fff", data, vstart+12*i) for i in range(nv)]
            for i in range(nf):
                face = struct.unpack_from("<III", data, fstart+12*i)
                require(max(face) < nv, "invalid native face index")
                a, b, c = (vertices[j] for j in face)
                for ix in targets:
                    h = triangle_height(points[ix], a, b, c)
                    if h is not None:
                        heights[ix].append(h)
    require(offset+16*deps == len(data), "invalid collision ending")
    return heights


def build(review_path, review_pin, checkpoint, collision, visual, observation, normal_map):
    raw = review_path.read_bytes()
    require(sha(raw) == review_pin, "unrecognized independent review")
    review = json.loads(raw)
    require(review["map"] == MAP, "wrong map")
    frame = review["frame"]
    require(frame["crs"] == "EPSG:6340" and frame["axes"] == ["east","up","south"] and
            type(frame["metres_per_unit"]) in (float, int) and frame["metres_per_unit"] == 1 and
            isinstance(frame["vertical_datum"], str) and frame["vertical_datum"].strip(), "invalid 1:1 frame")
    point([*frame["origin_e_n_m"], 0])
    expected = seats(review)
    require(collision.stat().st_size <= MAX_PACK_BYTES, "collision too large")
    pack = collision.read_bytes()
    observed_bytes = observation.read_bytes()
    # PhysicsWorld::map_revision hashes serde_json::to_vec(&active_map_definition).
    # The exporter must supply exactly those bytes, with native field order.
    normal_bytes = normal_map.read_bytes()
    hashes = {"collision": sha(pack), "visual": digest_file(visual), "normal_map": sha(normal_bytes),
              "checkpoint": digest_file(checkpoint), "observations": sha(observed_bytes)}
    require(hashes == review["sha256"], "private input differs from review")
    doc = json.loads(normal_bytes)
    require(doc["map_id"] == MAP and isinstance(doc["authored_layout"]["objects"],list)
            and doc["authored_layout"]["objects"], "invalid normal game map")
    manifest = doc["regional_manifest"]
    coordinates = manifest["coordinate_frame"]
    require(manifest["map_id"] == MAP and coordinates["units"] == "meters" and
            coordinates["up_axis"] == "y" and coordinates["horizontal_scale"] == 1 and
            coordinates["vertical_scale"] == 1, "normal map is not a 1:1 metric frame")
    for name in DIRECTIONS:
        seat = review["seats"][name]
        anchors = [a for a in manifest["anchors"] if a["id"] == seat["normal_anchor"]]
        require(len(anchors) == 1, "missing or duplicate normal-map landing anchor")
        anchor = point(anchors[0]["position"])
        reference = seat["points"][0]
        require(distance(anchor,reference) <= MAX_ERROR_M and abs(anchor[1]-reference[1]) <= MAX_ERROR_M,
                "the normal map places the west landing elsewhere")
    observed = json.loads(observed_bytes)
    require(observed["map"] == MAP and observed["frame"] == frame and
            observed["visual_sha256"] == hashes["visual"], "render observation belongs to another build")
    actual = seats(observed)
    for name in DIRECTIONS:
        require(observed["seats"][name]["station"] == review["seats"][name]["station"],
                "wrong visual station for " + name)
    for ref, act in zip(expected, actual):
        require(distance(ref, act) <= MAX_ERROR_M and abs(ref[1]-act[1]) <= MAX_ERROR_M,
                "reviewed and observed directed seat do not match")
    for p, hits in zip(expected+actual, road_heights(pack, frame["origin_e_n_m"], expected+actual)):
        require(any(abs(h-p[1]) <= MAX_ERROR_M for h in hits), "native road support missing at west landing")
        require(not any(p[1]+MAX_ERROR_M < h <= p[1]+1.5 for h in hits), "competing road near west landing")
    require(review["seats"][DIRECTIONS[0]]["normal_anchor"] != review["seats"][DIRECTIONS[1]]["normal_anchor"],
            "expected different normal-map anchors per lane")
    descriptor = {"schema":1, "map":MAP, "normal_map_revision":hashes["normal_map"],
                  "review_sha256":review_pin, "sha256":hashes, "frame":frame,
                  "west_stations":{k:review["seats"][k]["station"] for k in DIRECTIONS}}
    return {"revision":sha(canonical(descriptor)), "descriptor":descriptor}


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    for field in ("review", "checkpoint", "collision", "visual", "observation", "normal-map", "out"):
        ap.add_argument("--"+field, required=True, type=Path)
    ap.add_argument("--approved-review-sha256", required=True)
    args = ap.parse_args()
    try:
        inputs = [args.review,args.checkpoint,args.collision,args.visual,args.observation,args.normal_map]
        require(args.out.resolve() not in [p.resolve() for p in inputs], "output aliases input")
        result = build(args.review,args.approved_review_sha256,*inputs[1:])
        dest = args.out.resolve()
        with tempfile.NamedTemporaryFile(dir=dest.parent, delete=False) as f:
            tmp = f.name
            f.write(canonical(result)+b"\n")
        try:
            os.replace(tmp,dest)
        finally:
            Path(tmp).unlink(missing_ok=True)
        print(result["revision"])
    except (ValueError, KeyError, TypeError, OSError) as exc:
        ap.exit(1, f"Harbor release unavailable: {exc}\n")


if __name__ == "__main__":
    main()

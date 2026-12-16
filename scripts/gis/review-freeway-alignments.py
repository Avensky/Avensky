#!/usr/bin/env python3
"""Private, inactive GPS candidate for South Bay directed freeway corridors.

Consumes locally acquired SanGIS/SANDAG source layers. Does not create game
roads, infer elevations from pseudo-levels, or copy GIS data into the repository.
"""
import argparse
from collections import Counter, defaultdict
from dataclasses import dataclass
import hashlib
import heapq
import itertools
import json
import math
from pathlib import Path
import re
import statistics


FILES = ("Roads_Freeway.geojson", "Roads_Highway.geojson", "Roads_Freeway_Ramp.geojson", "Roads_Freeway_Transition.geojson")
ROOT = Path(__file__).resolve().parents[2]
FRAME = ROOT / "frontend/src/worldBuilder/generation/binationalFrame.json"
AUTHORED = ROOT / "frontend/src/worldBuilder/generation/southBayCorridors.json"
JOIN_TOLERANCE = .05  # game metres; 0.4 real metres at the pinned 1:8 scale
GROUPS = {f"{name} {direction}": ({f"{name} {direction}"}, axis, sign)
          for name, directions, axis in (("I-5", ("NB", "SB"), 1), ("I-805", ("NB", "SB"), 1),
                                         ("SR-54", ("EB", "WB"), 0), ("SR-905", ("EB", "WB"), 0))
          for direction, sign in zip(directions, (-1, 1) if axis == 1 else (1, -1))}
GROUPS.update({f"Bridge {d}": ({f"CORONADO BAY {d}", f"SR-75 {d}"}, 0, s)
               for d, s in (("NB", 1), ("SB", -1))})
INTERCHANGES = (("I-5", "SR-54"), ("I-805", "SR-54"), ("I-5", "SR-905"),
                ("I-805", "SR-905"), ("I-5", "Bridge"), ("I-5", "I-805"))

def project(p, frame):
    lon, lat = frame["origin"]
    scale = frame["horizontalScale"]
    return ((p[0] - lon) * 111320 * math.cos(math.radians(lat)) * scale,
            (lat - p[1]) * 110574 * scale)

@dataclass(frozen=True)
class Edge:
    id: int
    u: tuple
    v: tuple
    points: tuple
    name: str
    ramp: bool

    @property
    def length(self):
        return sum(math.dist(a, b) for a, b in zip(self.points, self.points[1:]))

def source_edges(documents, frame):
    """Use provider node ID AND relative level. Never connect an X/Z crossing."""
    records = {}
    withheld = Counter()
    occurrences = defaultdict(list)
    for layer, document in documents:
        if document.get("exceededTransferLimit"):
            raise ValueError(f"Incomplete source query: {layer}")
        for feature in document["features"]:
            p = {k.lower(): v for k, v in feature["properties"].items()}
            if p["segstat"] != "M":  # only maintained segments; not a claim of legal access
                withheld["non-maintained"] += 1
                continue
            if p["oneway"] not in ("F", "T", "B"):
                raise ValueError("Unknown one-way direction")
            if feature["geometry"]["type"] != "LineString":
                raise ValueError("Unreviewed geometry type")
            points = tuple(project(q, frame) for q in feature["geometry"]["coordinates"])
            u, v = ((p[node], p[level]) for node, level in (("fnode", "f_level"), ("tnode", "t_level")))
            if any(not isinstance(n, int) or n <= 0 or not isinstance(l, int) or not 0 <= l <= 9
                   for n, l in (u, v)):
                raise ValueError("Invalid provider node or level")
            if len(points) < 2 or not all(math.isfinite(c) for q in points for c in q):
                raise ValueError("Invalid line")
            ramp = layer in FILES[2:] or p["rd20name"].endswith((" ON", " OFF"))
            edge = Edge(p["roadsegid"], u, v, points, p["rd20name"], ramp)
            key = edge.id
            if key in records:
                if records[key] != (edge, p["oneway"]):
                    raise ValueError(f"Conflicting duplicate segment {key}")
                continue
            records[key] = edge, p["oneway"]
            occurrences[u].append(points[0])
            occurrences[v].append(points[-1])
    nodes = {k: pts[0] for k, pts in occurrences.items()}
    # A shared key is not enough if endpoints disagree in space. Hold every
    # incident edge, rather than silently filling the gap.
    bad = {key for key, pts in occurrences.items()
           if any(math.dist(a, b) > JOIN_TOLERANCE for a, b in itertools.combinations(pts, 2))}
    edges = []
    for e, direction in records.values():
        if e.u in bad or e.v in bad:
            withheld["inconsistent-node-geometry"] += 1
            continue
        if direction in ("F", "B"):
            edges.append(e)
        if direction in ("T", "B"):
            edges.append(Edge(e.id, e.v, e.u, e.points[::-1], e.name, e.ramp))
    return edges, nodes, dict(withheld)

def adjacency(edges):
    result = defaultdict(list)
    for e in edges:
        result[e.u].append(e)
    return result

def shortest(graph, starts, limit=math.inf):
    """Dijkstra with optional bound and multiple start nodes."""
    distance = {u: 0.0 for u in starts}
    before = {}
    queue = [(0.0, u) for u in sorted(starts)]
    heapq.heapify(queue)
    while queue:
        d, u = heapq.heappop(queue)
        if d != distance[u]:
            continue
        for e in graph[u]:
            new = d + e.length
            if new <= limit and new < distance.get(e.v, math.inf):
                distance[e.v] = new
                before[e.v] = e
                heapq.heappush(queue, (new, e.v))
    return distance, before

def trace(before, v):
    path = []
    while v in before:
        e = before[v]
        path.append(e)
        v = e.u
    return path[::-1]

def components(edges):
    neighbors = defaultdict(set)
    for e in edges:
        neighbors[e.u].add(e.v)
        neighbors[e.v].add(e.u)
    unseen = set(neighbors)
    while unseen:
        u = min(unseen)
        unseen.remove(u)
        part = {u}
        pending = [u]
        while pending:
            for v in neighbors[pending.pop()] & unseen:
                unseen.remove(v)
                part.add(v)
                pending.append(v)
        yield part

def routes(edges, nodes, axis, sign):
    """Keep disconnected directed runs separate; never invent missing links."""
    graph = adjacency(edges)
    result = []
    progress = lambda u: sign * nodes[u][axis]
    for comp in components(edges):
        # Find the largest directed geographic span in this actual component.
        # The search considers every node, so a blocked extremal pair cannot
        # hide a longer viable span starting one or more edges inland.
        best = None
        for u in sorted(comp, key=progress):
            if best and max(map(progress, comp)) - progress(u) < best[0]:
                break
            distance, before = shortest(graph, [u])
            v = max(distance, key=lambda k: (progress(k), -distance[k]))
            score = (progress(v) - progress(u), distance[v])
            if score[0] > 0 and (best is None or score > best[:2]):
                best = (*score, trace(before, v))
        if best:
            result.append(best[2])
    return sorted(result, key=lambda path: (progress(path[0].u), progress(path[-1].v)))

def path_points(path):
    p = []
    for e in path:
        if p:
            if math.dist(p[-1], e.points[0]) > JOIN_TOLERANCE:
                raise ValueError("Discontinuous reference")
            p.extend(e.points[1:])
        else:
            p.extend(e.points)
    return p

def encode(path):
    if not path:
        raise ValueError("Missing directional reference")
    for a, b in zip(path, path[1:]):
        if a.v != b.u:
            raise ValueError("Disconnected source path")
    points = path_points(path)
    return {"lengthGameM": round(sum(e.length for e in path), 3),
            "edges": [{"id": e.id, "from": e.u, "to": e.v, "name": e.name} for e in path],
            "pointsXZ": points}

def ramp_paths(corridors, ramp_edges):
    graph = adjacency(ramp_edges)
    route_nodes = {k: {e.u for p in paths for e in p} | {e.v for p in paths for e in p}
                   for k, paths in corridors.items()}
    paths = {}
    for a, b in INTERCHANGES:
        for f, t in ((a, b), (b, a)):
            for from_name in (k for k in corridors if k.startswith(f+" ")):
                for to_name in (k for k in corridors if k.startswith(t+" ")):
                    # Never travel another mainline or take an arbitrary local street to connect.
                    starts = route_nodes[from_name] & set(graph)
                    d, before = shortest(graph, starts, limit=350)
                    ends = [(d[u], u) for u in route_nodes[to_name] & set(d) if d[u] > 0]
                    key = f"{from_name} -> {to_name}"
                    paths[key] = encode(trace(before, min(ends)[1])) if ends else None
    return paths

def crossings(path, axis, point):
    """Find all stations at the old section's longitudinal coordinate."""
    result, station = [], 0.
    for i, (a, b) in enumerate(zip(path, path[1:])):
        length = math.dist(a, b)
        if a[axis] != b[axis]:
            t = (point[axis] - a[axis]) / (b[axis] - a[axis])
            if 0 <= t <= 1:
                q = tuple(x+(y-x)*t for x, y in zip(a, b))
                result.append((station+length*t, math.dist(point, q), i, q))
        station += length
    return sorted(result, key=lambda x: (x[1], x[0]))

def fit_section(road, paths, axis):
    """Preserve authored identity/width; choose endpoints by same real longitudinal slice.

    Geometry is an XZ reference, not a mesh. No old Y values are carried to new terrain.
    """
    start, end = ((p[0], p[2]) for p in (road["points"][0], road["points"][-1]))
    candidates = []
    for index, path in enumerate(paths):
        points = path_points(path)
        for a in crossings(points, axis, start):
            for b in crossings(points, axis, end):
                if b[0] - a[0] > .05:
                    sliced = [a[3], *points[a[2]+1:b[2]+1], b[3]]
                    candidates.append((a[1]+b[1], index, a, b, sliced))
    record = {k: road[k] for k in ("id", "width", "lanes", "oneWay", "from", "to")}
    record["gradeAndClearance"] = "unverified: requires new elevation fit"
    if not candidates:
        return {**record, "status": "held: no single directional source run spans both section endpoints"}
    _, index, a, b, points = min(candidates, key=lambda c: c[:2])
    return {**record, "status": "reference-only", "sourceRun": index,
            "stationStartM": a[0], "stationEndM": b[0], "endpointShiftGameM": [a[1], b[1]],
            "pointsXZ": points}

def width_diagnostics(corridors, authored):
    """Measure the 1:8 centreline-vs-vehicle-width conflict, not pavement clearance."""
    result = {}
    for label, prefix, directions in (("I-5", "i5", ("NB", "SB")),
                                      ("I-805", "i805", ("NB", "SB")),
                                      ("SR-54", "sr54", ("EB", "WB"))):
        axis = GROUPS[label+" "+directions[0]][1]
        widths = [statistics.median([r["width"] for r in authored["roads"]
                    if re.fullmatch(prefix+"-"+d+r"-\d+", r["id"])])
                  for d in (("north", "south") if axis == 1 else ("east", "west"))]
        threshold = sum(widths)/2
        both = [[path_points(p) for p in corridors[label+" "+d]] for d in directions]
        if not all(both):
            continue
        lo = max(min(p[axis] for line in paths for p in line) for paths in both)
        hi = min(max(p[axis] for line in paths for p in line) for paths in both)
        distances = []
        for section in range(math.ceil(lo/10)*10, math.floor(hi/10)*10+1, 10):
            point = [0,0]; point[axis] = section
            cuts = [{round(c[3][1-axis], 5) for line in paths for c in crossings(line, axis, point)}
                    for paths in both]
            if all(len(x)==1 for x in cuts):
                distances.append(abs(next(iter(cuts[0]))-next(iter(cuts[1]))))
        if distances:
            result[label] = {"unambiguousSamples": len(distances),
                             "medianSourceCenterSeparationGameM": round(statistics.median(distances),3),
                             "nominalRoadWidthSumHalfGameM": threshold,
                             "samplesNarrowerThanNominalRoadWidths": sum(d<threshold for d in distances)}
    return result


def audit(documents, frame, authored):
    if frame["horizontalScale"] != .125 or frame["origin"] != [-117.163, 32.716]:
        raise ValueError("Unexpected world reference frame; rerun geography review")
    edges, nodes, withheld = source_edges(documents, frame)
    corridors = {k: routes([e for e in edges if not e.ramp and e.name in names], nodes, axis, sign)
                 for k, (names, axis, sign) in GROUPS.items()}
    ramps = ramp_paths(corridors, [e for e in edges if e.ramp])
    fits = []
    for road in authored["roads"]:
        m = re.fullmatch(r"(i5|i805|sr54)-(north|south|east|west)-\d+", road["id"])
        if not m:
            continue
        name = {"i5": "I-5", "i805": "I-805", "sr54": "SR-54"}[m[1]]
        key = name+" "+{"north": "NB", "south": "SB", "east": "EB", "west": "WB"}[m[2]]
        fits.append(fit_section(road, corridors[key], GROUPS[key][1]))
    result = {"activation": "inactive", "status": "private source reference; not a driveable mesh",
              "frame": frame, "joinToleranceGameM": JOIN_TOLERANCE, "withheld": withheld,
              "gradeAndClearance": "unverified: pseudo-levels are topological, not elevations",
              "corridors": {k: [encode(p) for p in ps] for k, ps in corridors.items()},
              "widthDiagnostics": width_diagnostics(corridors, authored),
              "rampMovements": ramps, "authoredSectionFits": fits}
    return result

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("sources", type=Path, help="local directory containing named source layers")
    parser.add_argument("--output", type=Path, required=True,
                        help="private JSON output outside repository (not for redistribution)")
    parser.add_argument("--frame", type=Path, default=FRAME)
    parser.add_argument("--authored", type=Path, default=AUTHORED)
    args = parser.parse_args()
    if args.output.resolve().is_relative_to(ROOT):
        parser.error("Source-derived candidate must not be written inside this repository")
    sources, provenance = [], {}
    for name in FILES:
        data = (args.sources/name).read_bytes()
        sources.append((name, json.loads(data)))
        provenance[name] = hashlib.sha256(data).hexdigest()
    result = audit(sources, json.loads(args.frame.read_text()), json.loads(args.authored.read_text()))
    result["sourceSHA256"] = provenance
    args.output.write_text(json.dumps(result, separators=(",", ":"))+"\n")
    print(json.dumps({"activation": result["activation"], "withheld": result["withheld"],
         "corridorRuns": {k: [round(r["lengthGameM"]) for r in v] for k, v in result["corridors"].items()},
         "rampMovementsFound": sum(v is not None for v in result["rampMovements"].values()),
         "rampMovementsUnresolved": sum(v is None for v in result["rampMovements"].values()),
         "sectionFits": dict(Counter(f["status"] for f in result["authoredSectionFits"]))}, indent=2))

if __name__ == "__main__":
    main()

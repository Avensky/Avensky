#!/usr/bin/env python3
"""Review reduced local street networks and in-game racing loops; never edits a world."""
import argparse
from collections import defaultdict
from dataclasses import dataclass
import hashlib
import heapq
import json
import math
from pathlib import Path

# Public ordinary road classes only. State highways, ramps, private/military,
# alleys and non-vehicle ways belong in their respective source pipelines.
STREET_CLASSES = {"3", "4", "5"}
STREET_FUNCTIONS = {"2", "4", "6", "C", "D", "L", "S"}
ARTERIAL_CLASSES = {"3", "4"}


@dataclass(frozen=True)
class Edge:
    id: int
    start: tuple
    end: tuple
    direction: str
    name: str
    road_class: str
    points: tuple

    @property
    def length(self):
        return sum(math.dist(a, b) for a, b in zip(self.points, self.points[1:]))


def project(point, frame):
    lon, lat = frame["origin"]
    scale = frame["horizontalScale"]
    return ((point[0]-lon)*111320*math.cos(math.radians(lat))*scale,
            (lat-point[1])*110574*scale)


def read_edges(data, frame):
    if frame["horizontalScale"] != 0.125:
        raise ValueError("World horizontal frame changed: re-review the region")
    if data.get("type") != "FeatureCollection" or data.get("exceededTransferLimit") or data.get("properties", {}).get("exceededTransferLimit"):
        raise ValueError("Missing or truncated source collection")
    edges = {}
    positions = {}
    excluded = defaultdict(int)
    for f in data["features"]:
        p = f["properties"]
        if p["segclass"] not in STREET_CLASSES or p["funclass"] not in STREET_FUNCTIONS:
            excluded["non-local-public-road"] += 1
            continue
        if (p.get("f_level"), p.get("t_level")) != (1, 1):
            excluded["non-ground-or-unknown-level"] += 1
            continue
        if p.get("pending") != "N" or p.get("segstat") != "M" or p.get("dedstat") != "D":
            excluded["unconfirmed-open-dedicated-road"] += 1
            continue
        if p.get("oneway") != "B":
            # Require source traffic-order confirmation before using F/T.
            # Excluded segments are unresolved, not approved for removal.
            excluded["one-way-or-unverified-direction"] += 1
            continue
        if not isinstance(p.get("fnode"), int) or not isinstance(p.get("tnode"), int) or min(p["fnode"],p["tnode"]) <= 0:
            raise ValueError("Missing source topology")
        g = f["geometry"]
        if not g or g["type"] != "LineString" or len(g["coordinates"]) < 2:
            raise ValueError("Unsupported source geometry; do not join its parts")
        if not isinstance(p.get("roadsegid"), int) or p["roadsegid"] in edges:
            raise ValueError("Missing or duplicate road segment ID")
        if any(len(q)!=2 or not all(math.isfinite(v) for v in q) or abs(q[0])>180 or abs(q[1])>90 for q in g["coordinates"]):
            raise ValueError("Invalid WGS84 source coordinate")
        edge = Edge(p["roadsegid"], (p["fnode"],p["f_level"]), (p["tnode"],p["t_level"]),
                    p["oneway"], p.get("rd30full") or "", p["segclass"],
                    tuple(project(q, frame) for q in g["coordinates"]))
        if edge.start == edge.end or edge.length <= 0:
            raise ValueError("Degenerate road segment")
        for n, q in ((edge.start,edge.points[0]), (edge.end,edge.points[-1])):
            if n in positions and math.dist(positions[n],q) > 0.15:
                raise ValueError(f"Source node {n} endpoints disagree; no synthetic stitching")
            positions[n] = q
        edges[edge.id] = edge
    return edges, dict(excluded)


def directed_graph(edges):
    adj = defaultdict(list)
    for e in edges.values():
        if e.direction in {"B", "F"}:
            adj[e.start].append((e.end,e.id,e.length))
        if e.direction in {"B", "T"}:
            adj[e.end].append((e.start,e.id,e.length))
    return adj


def intersection(edges, names):
    labels = defaultdict(set)
    for e in edges.values():
        labels[e.start].add(e.name)
        labels[e.end].add(e.name)
    matches = sorted(n for n, v in labels.items() if set(names) <= v)
    if len(matches) != 1:
        raise ValueError(f"Missing or ambiguous source intersection: {names}: {matches}")
    return matches[0]


def shortest(adj, start, end, forbidden_nodes=frozenset(), forbidden_ids=frozenset()):
    if start in forbidden_nodes or end in forbidden_nodes:
        raise ValueError("Protected endpoint conflicts")
    dist = {start: 0.0}
    pred = {}
    queue = [(0.0,start)]
    while queue:
        d,u = heapq.heappop(queue)
        if d != dist[u]:
            continue
        if u == end:
            path = []
            while u != start:
                v,i = pred[u]
                path.append((v,u,i))
                u = v
            return path[::-1]
        for v,i,w in sorted(adj.get(u,())):
            if v in forbidden_nodes or i in forbidden_ids:
                continue
            if d+w < dist.get(v,math.inf):
                dist[v] = d+w
                pred[v] = (u,i)
                heapq.heappush(queue,(d+w,v))
    raise ValueError("No directed source route; no fictional connector")


def simple_circuit(edges, checkpoints):
    if len(checkpoints) < 3 or len(set(checkpoints)) != len(checkpoints):
        raise ValueError("Circuit needs at least three distinct junctions")
    adj = directed_graph(edges)
    used_nodes = set()
    used_ids = set()
    route = []
    for a,b in zip(checkpoints,checkpoints[1:]+checkpoints[:1]):
        blocked = (used_nodes | set(checkpoints)) - {a,b}
        path = shortest(adj,a,b,blocked,used_ids)
        used_nodes.update(n for u,v,i in path for n in (u,v))
        used_ids.update(i for u,v,i in path)
        route.extend(path)
    # Revalidate explicit direction, unique source edges and unique junctions.
    assert len(used_ids) == len(route) and len({a for a,b,i in route}) == len(route)
    assert all(route[k][1] == route[(k+1)%len(route)][0] for k in range(len(route)))
    return route


def retained_network(edges, course, protected_ids=(), access_nodes=()):
    """Retain an arterial backbone, the course, and bidirectional access
    between owner-selected access nodes and the circuit. No new edge."""
    if set(protected_ids) - edges.keys():
        raise ValueError("Protected road missing; refuse deletion")
    retained = {e.id for e in edges.values() if e.road_class in ARTERIAL_CLASSES}
    retained.update(i for a,b,i in course)
    retained.update(protected_ids)
    adj = directed_graph(edges)
    root = course[0][0]
    for node in sorted(set(access_nodes)):
        for a,b in ((root,node),(node,root)):
            retained.update(i for u,v,i in shortest(adj,a,b))
    selected = {i:edges[i] for i in retained}
    candidate_adj = directed_graph(selected)
    for node in access_nodes:
        shortest(candidate_adj,root,node)
        shortest(candidate_adj,node,root)
    return selected


def run(data, frame, checkpoint_names, protected_ids=(), access_names=()):
    edges, excluded = read_edges(data,frame)
    checkpoints = [intersection(edges, names) for names in checkpoint_names]
    access_nodes = [intersection(edges,names) for names in access_names]
    course = simple_circuit(edges,checkpoints)
    selected = retained_network(edges,course,protected_ids,access_nodes)
    return {
        "status": "source-topology-review-only",
        "activation": "inactive",
        "horizontalScale": frame["horizontalScale"],
        "sourceFeatures":len(data["features"]),
        "eligibleSegments":len(edges),
        "excluded":excluded,
        "retainedEligibleSegments":len(selected),
        "omittedEligibleSegments":len(edges)-len(selected),
        "circuitSegments":len(course),
        "circuitLengthGameM":round(sum(edges[i].length for a,b,i in course), 3),
        "circuitLengthRealM":round(sum(edges[i].length for a,b,i in course)/frame["horizontalScale"], 3),
        "circuit": [{"roadSegmentId":i,"from":a,"to":b,"direction":edges[i].direction,
                     "points":edges[i].points if edges[i].start==a else edges[i].points[::-1]}
                    for a,b,i in course],
        "retainedIds": sorted(selected),
        "protectedAccessPairs":len(access_nodes),
        "unverified": ["turn restrictions and one-way source interpretation","geometry width and junction footprints","elevation and grade",
                       "pedestrian frontage and parking capacity","source data completeness and permissions",
                       "native collision, streaming, traffic closure and gameplay validation"]
    }


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--roads",type=Path,required=True)
    p.add_argument("--frame",type=Path,required=True)
    p.add_argument("--spec",type=Path,required=True)
    p.add_argument("--private-output",type=Path,required=True)
    args=p.parse_args()
    raw=args.roads.read_bytes()
    spec=json.loads(args.spec.read_text())
    result=run(json.loads(raw),json.loads(args.frame.read_text()),
               spec["checkpoints"],spec.get("protectedIds",[]),spec.get("accessJunctions",[]))
    result["sourceSha256"]=hashlib.sha256(raw).hexdigest()
    args.private_output.write_text(json.dumps(result,indent=2)+"\n")
    print(json.dumps({k:v for k,v in result.items() if k not in {"circuit","retainedIds"}},indent=2))


if __name__ == "__main__":
    main()

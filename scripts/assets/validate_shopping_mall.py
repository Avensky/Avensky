#!/usr/bin/env python3
"""Repeat geometry probes on private prepared mall collision (not a game test)."""
from __future__ import annotations

import argparse
import hashlib
import json
import math
from pathlib import Path

import numpy as np


def intersections(vertices, faces, origin, direction):
    a, b, c = (vertices[faces[:, k]] for k in range(3))
    e1, e2 = b-a, c-a
    p = np.cross(np.broadcast_to(direction, e2.shape), e2)
    determinant = np.einsum("ij,ij->i", e1, p)
    valid = np.abs(determinant) > 1e-10
    reciprocal = np.divide(1, determinant, out=np.zeros_like(determinant, dtype=float), where=valid)
    delta = np.asarray(origin)-a
    u = np.einsum("ij,ij->i", delta, p)*reciprocal
    q = np.cross(delta, e1)
    v = q @ np.asarray(direction)*reciprocal
    distance = np.einsum("ij,ij->i", e2, q)*reciprocal
    return distance[valid & (u >= -1e-8) & (v >= -1e-8) & (u+v <= 1+1e-8) & (distance >= 0)]


class CollisionProbe:
    def __init__(self, pieces):
        self.pieces = []
        for p in pieces:
            vertices, faces = np.asarray(p["vertices"], dtype=float), np.asarray(p["indices"], dtype=int)
            self.pieces.append({**p, "vertices": vertices, "indices": faces, "low": vertices.min(axis=0), "high": vertices.max(axis=0)})

    def hit(self, origin, direction, maximum=float("inf"), names=None, role=None):
        origin, direction = np.asarray(origin, dtype=float), np.asarray(direction, dtype=float)
        found = None
        for p in self.pieces:
            if names is not None and p["name"] not in names or role is not None and p["role"] != role:
                continue
            lower, upper = 0., maximum
            for axis in range(3):
                if abs(direction[axis]) < 1e-12:
                    if origin[axis] < p["low"][axis]-1e-8 or origin[axis] > p["high"][axis]+1e-8:
                        upper = -1
                        break
                else:
                    a, b = sorted([(p["low"][axis]-origin[axis])/direction[axis], (p["high"][axis]-origin[axis])/direction[axis]])
                    lower, upper = max(lower, a), min(upper, b)
            if upper < lower:
                continue
            hits = intersections(p["vertices"], p["indices"], origin, direction)
            if len(hits) and min(hits) <= maximum:
                distance = float(min(hits))
                if found is None or distance < found["distance"]:
                    found = {"name": p["name"], "distance": distance, "point": (origin+direction*distance).tolist()}
        return found


def validate(folder: Path):
    geometry_path = folder/"mall-collision-pieces.json"
    source = json.loads(geometry_path.read_text())
    manifest = json.loads((folder/"mall-collision-manifest.json").read_text())
    probe = CollisionProbe(source["pieces"])
    checks = []
    def record(check_name, passed, **evidence):
        checks.append({"check": check_name, "passed": bool(passed), **evidence})
    for x in (-4.3, -4., -3.7, 3.7, 4., 4.3):
        for sign in (-1, 1):
            # Three rays cover a 0.6m-wide passage at ordinary torso height.
            hit = probe.hit([x, 1.15, sign*70], [0, 0, -sign], maximum=12)
            record("main entrance torso clearance", hit is None, x=x, entrance="south" if sign > 0 else "north", hit=hit)
    for x in (-4., 4.):
        for sign in (-1, 1):
            supports = [probe.hit([x, .4, sign*z], [0, -1, 0], maximum=1, role="floor") for z in np.arange(58, 70.01, .5)]
            heights = [h["point"][1] for h in supports if h]
            record("main entrance floor continuity", len(heights) == len(supports) and max(abs(a-b) for a, b in zip(heights, heights[1:])) <= .06, x=x, entrance="south" if sign > 0 else "north", samples=len(supports), supportSamples=len(heights), minimumHeight=min(heights) if heights else None, maximumHeight=max(heights) if heights else None)
    for z in (-10., 10.):
        hit = probe.hit([0, 7, z], [0, -1, 0], role="floor")
        record("upper atrium remains open", hit is not None and abs(hit["point"][1]) < .002, z=z, hit=hit)
    for x in (-6., 6.):
        for z in (-30., -10., 0., 10., 30.):
            hit = probe.hit([x, 5.9, z], [0, -1, 0], role="floor")
            record("upper gallery support", hit is not None and abs(hit["point"][1]-5.5) < .002, x=x, z=z, hit=hit)
        for z in (-30., -10., 10., 30.):
            hit = probe.hit([x, 6.05, z], [-math.copysign(1, x), 0, 0], maximum=3, names={"Gallery_Balustrades"})
            record("upper gallery guard barrier", hit is not None, x=x, z=z, hit=hit)
    for p in probe.pieces:
        if p["method"] != "measured-tread-ramp":
            continue
        v, t = p["vertices"], p["indices"]
        normals = np.cross(v[t[:, 1]]-v[t[:, 0]], v[t[:, 2]]-v[t[:, 0]])
        slopes = np.degrees(np.arctan2(np.linalg.norm(normals[:, [0, 2]], axis=1), normals[:, 1]))
        x = float((p["low"][0]+p["high"][0])/2)
        samples = [probe.hit([x, 6, float(z)], [0, -1, 0], names={p["name"]}) for z in np.linspace(p["low"][2]+.001, p["high"][2]-.001, 101)]
        record("escalator continuous walking surface", all(samples) and np.all(normals[:, 1] > 0) and max(slopes) < 36, name=p["name"], samples=len(samples), maximumSlopeDegrees=float(max(slopes)), lowerY=float(p["low"][1]), upperY=float(p["high"][1]))
    for z in (33., -47.):
        support = [probe.hit([float(x), 5.9, z], [0, -1, 0]) for x in np.linspace(-.9, 6, 24)]
        heights = [h["point"][1] for h in support if h]
        hit = probe.hit([-.9, 6.6, z], [1, 0, 0], maximum=6.9)
        record("escalator landing gallery connection", len(heights) == len(support) and all(abs(h-5.5) < .03 for h in heights) and hit is None, z=z, samples=len(support), hit=hit, minimumHeight=min(heights) if heights else None, maximumHeight=max(heights) if heights else None)
    for z in (-76., -70., 70., 76.):
        hit = probe.hit([4, 2, z], [0, -1, 0], role="floor")
        record("authored apron spawn support", hit is not None and abs(hit["point"][1]) < .03, x=4, z=z, hit=hit)
    route_segments = [([4, 0, 70], [4, 0, 57]), ([4, 0, 57], [4, 0, 50]),
                      ([4, 0, 50], [-.9, 0, 50]), ([-.9, 0, 50], [-.9, 0, 47]),
                      ([-.9, 5.5, 33], [5.5, 5.5, 33]), ([5.5, 5.5, 33], [5.5, 5.5, -30]),
                      ([5.5, 5.5, -20], [-5.5, 5.5, -20]),
                      ([-5.5, 5.5, -20], [-5.5, 5.5, 20]), ([-5.5, 5.5, 20], [5.5, 5.5, 20])]
    for start, finish in route_segments:
        a, b = np.asarray(start, dtype=float), np.asarray(finish, dtype=float)
        length = float(np.linalg.norm(b-a))
        direction = (b-a)/length
        side = np.array([-direction[2], 0, direction[0]])
        hits = []
        for height in (.2, .8, 1.6):
            for offset in (-.3, 0., .3):
                hit = probe.hit(a+side*offset+[0, height, 0], direction, maximum=length)
                if hit:
                    hits.append({"height": height, "lateralOffset": offset, **hit})
        support = [probe.hit(a+(b-a)*fraction+[0, .25, 0], [0, -1, 0], maximum=.5) for fraction in np.linspace(0, 1, math.ceil(length/.5)+1)]
        record("review route width and height clearance", not hits and all(support) and all(abs(h["point"][1]-a[1]) <= .03 for h in support if h), start=start, finish=finish, clearanceRays=9, floorSamples=len(support), hits=hits)
    closed = {p["name"] for p in probe.pieces if p["method"] == "closed-door"}
    open_entries = [d for d in manifest["doors"] if d["defaultState"] == "open"]
    record("main entry leaves have opening transforms and no closed colliders", len(open_entries) == 16 and all(d["name"] not in closed and abs(d["openWorldDelta"][0]) > 1.4 for d in open_entries), count=len(open_entries))
    lift_doors = [d for d in manifest["doors"] if "_Landing_" in d["name"]]
    record("lift shafts retain closed landing doors", len(lift_doors) == 8 and all(d["defaultState"] == "closed" and d["name"] in closed for d in lift_doors), count=len(lift_doors))
    return {"format": "avensky-shopping-mall-geometry-verification", "version": 1, "sourceSha256": source["sourceSha256"], "collisionPiecesSha256": hashlib.sha256(geometry_path.read_bytes()).hexdigest(), "passed": all(c["passed"] for c in checks), "checksPassed": sum(c["passed"] for c in checks), "checksTotal": len(checks), "checks": checks, "verificationLevel": "Offline ray probes against prepared geometry. Not a character controller, server replay, browser, multiplayer, or device result."}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    report = validate(args.folder)
    args.output.write_text(json.dumps(report, indent=2)+"\n")
    print(json.dumps({k: v for k, v in report.items() if k != "checks"}, indent=2))
    if not report["passed"]:
        print(json.dumps([c for c in report["checks"] if not c["passed"]], indent=2))
        raise SystemExit(1)

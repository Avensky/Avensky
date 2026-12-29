"""Audit a county index locally. No network, geometry edits or inferred turns.

python3 scripts/gis/logan-census.py tl_2025_06073_edges.zip --index > roads.ndjson
python3 scripts/gis/verify-street-index.py roads.ndjson --out-dir first-pass
python3 scripts/gis/verify-street-index.py roads.ndjson --reviews decisions.ndjson --out-dir next-pass

A decision is one JSON object per TLID. Partial decisions are welcome.
Primary roads are freeway candidates. Review freeway=true/false explicitly.
{"id":123,"source":"field survey A","lanes":{"forward":3,"backward":0},"structure":"road","level":0,"freeway":true,"elevations":[[0,4.2],[1,4.3]],"turns":{"end":[456]}}

Forward follows the stored coordinates. Level is the topological layer.
Elevations are [zero-based vertex, road surface metres above sea level].
A turn list names every permitted outgoing TLID at an incoming endpoint.
An empty list closes that end. Omission means unknown. Crossings inside
polylines never create a junction. Split and review the source first.
Outputs retain partial evidence separately from accepted directed turns.
"""
import argparse
import json
import math
from collections import Counter, defaultdict
from contextlib import ExitStack
from pathlib import Path


CLASSES = {"S1100": "primary", "S1200": "secondary", "S1400": "local",
           "S1630": "ramp", "S1640": "service"}
FIELDS = {"id", "source", "freeway", "lanes", "structure", "level", "elevations", "turns"}
ENDS = ("start", "end")


def require(condition, message):
    if not condition:
        raise ValueError(message)


def rows(path):
    with Path(path).open(encoding="utf-8") as stream:
        for line, raw in enumerate(stream, 1):
            row = json.loads(raw)
            require(isinstance(row, dict) and type(row.get("id")) is int and row["id"] > 0,
                    f"{path} line {line}: expected a positive integer TLID")
            yield row


def read_reviews(path):
    decisions = {}
    for row in (rows(path) if path else ()):
        key = row["id"]
        source = row.get("source")
        require(key not in decisions and not row.keys() - FIELDS and
                isinstance(source, str) and source.strip(), f"{key}: duplicate, unknown field or no source")
        if "freeway" in row:
            require(type(row["freeway"]) is bool, f"{key}: freeway must be true or false")
        if "lanes" in row:
            lanes = row["lanes"]
            require(isinstance(lanes, dict) and set(lanes) == {"forward", "backward"} and
                    all(type(v) is int and 0 <= v <= 20 for v in lanes.values()) and
                    sum(lanes.values()) > 0, f"{key}: invalid directional lane counts")
        if "structure" in row:
            require(row["structure"] in ("road", "bridge", "tunnel"), f"{key}: invalid structure")
        if "level" in row:
            require(type(row["level"]) is int, f"{key}: level must be an integer")
        turns = row.get("turns", {})
        require(isinstance(turns, dict) and set(turns).issubset(ENDS), f"{key}: invalid turn endpoint")
        for targets in turns.values():
            require(isinstance(targets, list) and all(type(t) is int and t > 0 for t in targets)
                    and len(set(targets)) == len(targets), f"{key}: invalid turn list")
        decisions[key] = row
    return decisions


def point(p, key):
    require(isinstance(p, list) and len(p) == 2 and all(type(v) in (int, float) for v in p)
            and -180 <= p[0] <= 180 and -90 <= p[1] <= 90, f"{key}: invalid lonlat")
    return tuple(p)


def levels(review, count):
    heights = review.get("elevations", [])
    require(isinstance(heights, list), "Expected elevation pairs")
    previous = -1
    for pair in heights:
        require(isinstance(pair, list) and len(pair) == 2 and type(pair[0]) is int and
                previous < pair[0] < count and type(pair[1]) in (int, float) and math.isfinite(pair[1]),
                f"{review['id']}: invalid or unordered elevation")
        previous = pair[0]
    values = dict(heights)
    return values.get(0), values.get(count - 1)


def turn_problem(edge, end, target, edges, decisions, elevations):
    if target == edge or target not in edges:
        return "unknown-or-self"
    kind, a, b = edges[edge]
    other_kind, c, d = edges[target]
    node = (a, b)[end]
    if node not in (c, d) or c == d or a == b:
        return "no-unique-shared-endpoint"
    other_end = int(node == d)
    left, right = decisions[edge], decisions.get(target, {})
    if any(field not in r for r in (left, right) for field in ("level", "structure", "lanes")):
        return "missing-edge-evidence"
    if not right["lanes"][("forward", "backward")[other_end]]:
        return "wrong-way"
    if left["level"] != right["level"]:
        return "different-levels"
    if (kind == "S1100" and "freeway" not in left) or (other_kind == "S1100" and "freeway" not in right):
        return "unconfirmed-freeway"
    primary = left.get("freeway", kind == "S1100")
    other_primary = right.get("freeway", other_kind == "S1100")
    if primary != other_primary and "S1630" not in (kind, other_kind):
        return "primary-needs-ramp-review"
    y, h = elevations[edge][end], elevations[target][other_end]
    if y is None or h is None:
        if left["structure"] != "road" or right["structure"] != "road":
            return "unverified-deck-joint"
        return "missing-junction-elevation"
    elif abs(y - h) > .35:
        return "height-conflict"
    return None


def audit(index, reviews=None, out_dir=None):
    decisions = read_reviews(reviews)
    edges, elevations = {}, {}
    nodes = defaultdict(list)
    classes, missing, invalid = Counter(), Counter(), Counter()
    for row in rows(index):
        key, kind, xy = row["id"], row.get("mtfcc"), row.get("lonlat")
        require(key not in edges and isinstance(kind, str) and kind in CLASSES and isinstance(xy, list) and len(xy) >= 2,
                f"{key}: duplicate or invalid road")
        require(all(row.get(k) is None for k in ("lanes", "level", "turns")),
                f"{key}: use a separate evidence file")
        start = point(xy[0], key)
        moved = False
        for p in xy[1:]:
            end = point(p, key)
            moved |= start != end
        require(moved, f"{key}: zero-length edge")
        edges[key] = (kind, start, end)
        nodes[start].append(key)
        if end != start:
            nodes[end].append(key)
        classes[CLASSES[kind]] += 1
        if key in decisions:
            elevations[key] = levels(decisions[key], len(xy))
    require(edges, "Empty street index")
    require(not decisions.keys() - edges.keys(), "Review references an unknown TLID")

    accepted = queued = pending = 0
    with ExitStack() as stack:
        outputs = {}
        if out_dir:
            folder = Path(out_dir)
            folder.mkdir(parents=True, exist_ok=True)
            for name in ("queue", "reviewed", "turns"):
                outputs[name] = stack.enter_context((folder / (name + ".ndjson")).open("x", encoding="utf-8"))

        def write(name, record):
            if outputs:
                print(json.dumps(record, separators=(",", ":"), allow_nan=False), file=outputs[name])

        for row in rows(index):
            key = row["id"]
            kind, a, b = edges[key]
            review = decisions.get(key, {})
            need = [field for field in ("lanes", "structure", "level") if field not in review]
            if kind == "S1100" and "freeway" not in review:
                need.append("freeway")
            if None in elevations.get(key, (None, None)):
                need.append("endpoint-elevations")
            missing.update(need)
            problems, choices = [], {}
            for end, node in enumerate((a, b)):
                label = ENDS[end]
                targets = review.get("turns", {}).get(label)
                incoming = review.get("lanes", {}).get(("backward", "forward")[end])
                if incoming == 0:
                    if targets:
                        problems.append([label, None, "wrong-way-inbound"])
                    continue
                if targets is None:
                    peers = [k for k in nodes[node] if k != key]
                    if peers:
                        choices[label] = peers
                        pending += 1
                    continue
                for target in targets:
                    reason = turn_problem(key, end, target, edges, decisions, elevations)
                    if reason:
                        problems.append([label, target, reason])
                    else:
                        accepted += 1
                        write("turns", {"from": key, "end": label, "to": target, "lonlat": node})
            invalid.update(p[-1] for p in problems)
            if need or choices or problems:
                queued += 1
                write("queue", {"id": key, "name": row.get("name"), "class": CLASSES[kind],
                                "need": need, "sharedEndpoints": choices, "invalid": problems})
            if review:
                # Never promote a proposed turn from a sidecar into the road record.
                merged = {**row, **review, "turns": None}
                write("reviewed", merged)
    return {"edges": len(edges), "classes": dict(classes), "reviewedEdges": len(decisions),
            "freewayCandidates": classes["primary"],
            "verifiedFreewayEdges": sum(r.get("freeway") is True for r in decisions.values()),
            "queueEdges": queued, "missing": dict(missing), "pendingTurnEnds": pending,
            "invalidTurns": dict(invalid), "acceptedTurns": accepted}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("index")
    parser.add_argument("--reviews")
    parser.add_argument("--out-dir")
    parser.add_argument("--strict", action="store_true", help="Fail if any queued work remains")
    args = parser.parse_args()
    try:
        summary = audit(args.index, args.reviews, args.out_dir)
    except (OSError, ValueError) as exc:
        parser.error(str(exc))
    print(json.dumps(summary, sort_keys=True))
    if summary["invalidTurns"] or (args.strict and summary["queueEdges"]):
        raise SystemExit(1)

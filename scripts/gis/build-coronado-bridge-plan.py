#!/usr/bin/env python3
"""Compile exact-source Coronado alignment into a private, inactive X/Z deck and lanes.

Consumes #659 freeway-candidate.json. No elevation is inferred from pseudo-levels.
The compiler never writes world files or redistributes GIS-derived geometry.
"""
import argparse
import bisect
import hashlib
import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
FRAME = {"origin": [-117.163, 32.716], "horizontalScale": .125}
FILES = {"Roads_Freeway.geojson", "Roads_Highway.geojson",
         "Roads_Freeway_Ramp.geojson", "Roads_Freeway_Transition.geojson"}
MOVEMENTS = ("I-5 NB -> Bridge SB", "I-5 SB -> Bridge SB",
             "Bridge NB -> I-5 NB", "Bridge NB -> I-5 SB")

def distance(a, b):
    return math.dist(a, b)

def polyline_length(line):
    return sum(distance(a, b) for a, b in zip(line, line[1:]))

def verify_line(points):
    if len(points) < 2 or any(len(p) != 2 or not all(math.isfinite(v) for v in p) for p in points):
        raise ValueError("Invalid source polyline")
    if any(distance(a, b) < 1e-6 for a, b in zip(points, points[1:])):
        raise ValueError("Duplicate source points")

def require_path(record, label):
    if not record or not record.get("edges"):
        raise ValueError(f"Missing {label} route")
    points = [tuple(p) for p in record["pointsXZ"]]
    verify_line(points)
    edges = record["edges"]
    if any(a["to"] != b["from"] for a, b in zip(edges, edges[1:])):
        raise ValueError(f"Disconnected {label} provider node/level chain")
    if abs(polyline_length(points) - record["lengthGameM"]) > .002:
        raise ValueError(f"Incorrect {label} source length")
    return points

def at_x(line, xs, x):
    idx = bisect.bisect_left(xs, x)
    if idx < len(line) and xs[idx] == x:
        return line[idx][1]
    if idx == 0 or idx == len(line):
        raise ValueError("Out-of-range source correspondence")
    a, b = line[idx-1], line[idx]
    return a[1] + (b[1] - a[1]) * (x-a[0])/(b[0]-a[0])

def point_segment(p, a, b):
    dx, dz = b[0]-a[0], b[1]-a[1]
    t = max(0., min(1., ((p[0]-a[0])*dx + (p[1]-a[1])*dz) / (dx*dx+dz*dz)))
    return distance(p, (a[0]+t*dx, a[1]+t*dz))

def point_line(p, line):
    return min(point_segment(p, a, b) for a, b in zip(line, line[1:]))

def simplify(line, tolerance=.2):
    """Keep exact endpoints and bound the source chord approximation."""
    def reduce(lo, hi):
        if hi == lo+1:
            return [line[lo], line[hi]]
        error, index = max((point_segment(line[k], line[lo], line[hi]), k)
                           for k in range(lo+1, hi))
        if error <= tolerance:
            return [line[lo], line[hi]]
        return reduce(lo, index)[:-1] + reduce(index, hi)
    return reduce(0, len(line)-1)

def sampled(line, max_spacing=4):
    result = [line[0]]
    for a, b in zip(line, line[1:]):
        n = math.ceil(distance(a, b)/max_spacing)
        result.extend(tuple(a[k]+(b[k]-a[k])*j/n for k in range(2)) for j in range(1, n+1))
    return result

def cross(a, b, c):
    return (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])

def strict_cross(a,b,c,d):
    return cross(a,b,c)*cross(a,b,d) < -1e-9 and cross(c,d,a)*cross(c,d,b) < -1e-9

def validate_ribbon(rows):
    """Reject inverted, zero-area or self-crossed plan ribbons, including offsets."""
    quads = [(a[0], b[0], b[-1], a[-1]) for a,b in zip(rows,rows[1:])]
    # One expected winding; use both triangulations so concave/bow-tied cells fail.
    for a,b,c,d in quads:
        if min(cross(a,b,c),cross(a,c,d),cross(a,b,d),cross(b,c,d)) <= 1e-8:
            raise ValueError("Folded or degenerate bridge ribbon")
    # Edge intersections between nonadjacent sections (includes outer boundary).
    for i, a in enumerate(quads):
        for j in range(i+2, len(quads)):
            b=quads[j]
            if any(strict_cross(p,q,r,s) for p,q in zip(a,a[1:]+a[:1])
                   for r,s in zip(b,b[1:]+b[:1])):
                raise ValueError("Self-crossed bridge ribbon")

def offsets(line, ds):
    # Source runs west -> east. Positive offsets are on the right in game X/Z.
    normals=[]
    for a,b in zip(line,line[1:]):
        l=distance(a,b)
        normals.append((-(b[1]-a[1])/l, (b[0]-a[0])/l))
    rows=[]
    for i,p in enumerate(line):
        a,b=normals[max(0,i-1)],normals[min(i,len(normals)-1)]
        denom=1+a[0]*b[0]+a[1]*b[1]
        if denom < 1.75:
            raise ValueError("Bridge offset miter exceeds curvature allowance")
        normal=((a[0]+b[0])/denom,(a[1]+b[1])/denom)
        rows.append([tuple(p[k]+d*normal[k] for k in range(2)) for d in ds])
    return rows

def old_bridge_rows(installed):
    owners=[o for o in installed["objects"] if o["id"] in ("bay-bridge-0","bay-bridge-1")]
    if len(owners)!=2:
        raise ValueError("Missing stable compiled bridge owners")
    rows=[]
    for owner in sorted(owners,key=lambda o:o["id"]):
        t=owner["terrain"]
        if t["columns"]!=2 or owner["yaw"]!=0 or not owner["solid"]:
            raise ValueError("Unexpected stable bridge pavement representation")
        points=[tuple(owner["position"][i]+p[i]*owner["size"][i] for i in (0,2))
                for p in t["points"]]
        part=[tuple((a[i]+b[i])/2 for i in range(2)) for a,b in zip(points[::2],points[1::2])]
        if rows and distance(rows[-1],part[0]) > .03:
            raise ValueError("Old compiled bridge seam broken")
        rows.extend(part[1:] if rows else part)
    return rows[::-1]  # east->west authored, west->east review

def compile_plan(data, old=None, tolerance=.2, lanes_nb=3):
    if data.get("activation") != "inactive" or any(data.get("frame",{}).get(k)!=v for k,v in FRAME.items()):
        raise ValueError("Incorrect reference frame or unexpected active data")
    hashes=data.get("sourceSHA256",{})
    if set(hashes) != FILES or any(not isinstance(v,str) or len(v)!=64 or
        any(c not in "0123456789abcdef" for c in v) for v in hashes.values()):
        raise ValueError("Missing or invalid source hash inventory")
    if lanes_nb not in (2,3):
        raise ValueError("Bridge fixed direction split must be 3/2 or 2/3")
    nb,sb = (data["corridors"].get(k,[]) for k in ("Bridge NB","Bridge SB"))
    if len(nb)!=1 or len(sb)!=1:
        raise ValueError("Ambiguous/disconnected bridge directions")
    north = require_path(nb[0],"Bridge NB")
    south = require_path(sb[0],"Bridge SB")[::-1]
    nx,sx = [p[0] for p in north],[p[0] for p in south]
    if any(b<=a for xs in (nx,sx) for a,b in zip(xs,xs[1:])):
        raise ValueError("Bridge directions lack single-valued east-west correspondence")
    lo,hi=max(nx[0],sx[0]),min(nx[-1],sx[-1])
    if lo>=hi or max(abs(nx[0]-sx[0]),abs(nx[-1]-sx[-1])) > 4:
        raise ValueError("Unmatched source bridge endpoints")
    xs=sorted({lo,hi,*[x for x in nx+sx if lo<x<hi]})
    exact=[(x,(at_x(north,nx,x)+at_x(south,sx,x))/2) for x in xs]
    controls=simplify(exact,tolerance)
    line=sampled(controls)
    err=max(point_line(p,line) for p in exact)
    if err>tolerance+1e-8:
        raise ValueError("Exceeded source alignment tolerance")
    # Full vehicle scale road. 5 × 3.65 m, with 0.375 m outside curb margin on
    # each side. Preserve the aggregate source corridor, not two overlapping roads.
    lane_width=3.65
    width=19.0
    first=-5*lane_width/2
    bounds=[first+i*lane_width for i in range(6)]
    deck_rows=offsets(line,[-width/2,width/2])
    validate_ribbon(deck_rows)
    lanes_rows=offsets(line,[first+(i+.5)*lane_width for i in range(5)])
    lane_boundaries=offsets(line,bounds)
    for i in range(5):
        validate_ribbon([[r[i],r[i+1]] for r in lane_boundaries])
    lanes=[]
    for i in range(5):
        lane=[row[i] for row in lanes_rows]
        # Positive X/Z offset lies to the right of eastbound traffic.
        is_nb=i>=5-lanes_nb
        lanes.append({"id":f"bay-bridge-{'NB' if is_nb else 'SB'}-{i+1}",
                      "direction":"NB" if is_nb else "SB",
                      "widthM":lane_width,"pointsXZ":lane if is_nb else lane[::-1]})
    movement_records={}
    for movement in MOVEMENTS:
        r=data.get("rampMovements",{}).get(movement)
        pts=require_path(r,movement)
        route=nb[0] if movement.startswith("Bridge") else sb[0]
        if movement.startswith("Bridge"):
            if route["edges"][-1]["to"] != r["edges"][0]["from"]:
                raise ValueError(f"Wrong bridge source node for {movement}")
            bridge_socket=pts[0]
        else:
            if r["edges"][-1]["to"] != route["edges"][0]["from"]:
                raise ValueError(f"Wrong bridge source node for {movement}")
            bridge_socket=pts[-1]
        movement_records[movement]={"pointsXZ":pts,"edges":r["edges"],
            "planSpanM":r["lengthGameM"],"gapToSharedBridgeSocketM":distance(bridge_socket,line[-1]),
            "activation":"held: physically fit this ramp and merged lane mouth, elevation and levels"}
    metrics={"sourceDirectionLengthM":{"NB":polyline_length(north),"SB":polyline_length(south)},
             "sharedPlanLengthM":polyline_length(line),"maxSourceMidlineChordErrorM":err,
             "sourceXTailM":[abs(nx[0]-sx[0]),abs(nx[-1]-sx[-1])],
             "maxSourceCenterSeparationAtSameXGameM":max(abs(at_x(north,nx,x)-at_x(south,sx,x)) for x in xs),
             "deckRows":len(deck_rows),"ribbonTriangles":2*(len(deck_rows)-1),
             "laneCountNB":lanes_nb,"laneCountSB":5-lanes_nb}
    if old is not None:
        previous=old_bridge_rows(old)
        metrics["oldBridgeSocketShiftGameM"]={"island":distance(previous[0],line[0]),
                                             "mainland":distance(previous[-1],line[-1])}
        metrics["oldBridgeMaxOffsetToCandidateM"]=max(point_line(p,line) for p in previous)
        metrics["oldBridgeLengthM"]=polyline_length(previous)
    result={"activation":"inactive","frame":data["frame"],"sourceSHA256":hashes,
            "bridgeOwnerIds":["bay-bridge-0","bay-bridge-1"],
            "landingOwnerIds":["coronado-village-apron","bay-village-0","bay-park-0"],
            "approachOwnerPrefix":"bin-barrio-approach-",
            "widthM":width,"laneWidthM":lane_width,
            "sourceDirectionPointsXZ":{"NB":north,"SB":south[::-1]},
            "exactSharedSourceMidlineXZ":exact,"centerlineXZ":line,
            "deckRowsXZ":deck_rows,"laneBoundaryRowsXZ":lane_boundaries,
            "lanes":lanes,"rampMovements":movement_records,"metrics":metrics,
            "holds":["Physical land/shoreline and dry approach placement", "Source- or design-bound vertical profile, boat and road clearances",
                     "Piers and full-width deck collision/paint, grade and native drive tests",
                     "Rebuild approach sockets, local village junction, route IDs, navigation and installed world together",
                     "Validate separate Barrio Logan street approach; not inferred from four freeway ramp chains"]}
    if old is not None:
        result["oldCompiledBridgeXZ"]=previous
        result["oldCompiledMapGitBlobSHA"]=old["sha"]
    return result

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("candidate",type=Path)
    p.add_argument("--old",type=Path,help="Private old bridge owner subset for measured displacement")
    p.add_argument("--output",type=Path,required=True)
    p.add_argument("--nb-lanes",type=int,default=3,choices=(2,3))
    args=p.parse_args()
    if args.output.resolve().is_relative_to(ROOT):
        p.error("Source-derived plan must not be written inside the repository")
    src=args.candidate.read_bytes()
    plan=compile_plan(json.loads(src),json.loads(args.old.read_text()) if args.old else None,lanes_nb=args.nb_lanes)
    plan["freewayCandidateSHA256"]=hashlib.sha256(src).hexdigest()
    args.output.write_text(json.dumps(plan,separators=(",",":"))+"\n")
    print(json.dumps(plan["metrics"],indent=2))
if __name__=="__main__":
    main()

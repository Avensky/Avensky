#!/usr/bin/env python3
"""Review-only cross-track source alignment/width probe, not collision evidence."""
import argparse
import bisect
import collections
import json
import math
from pathlib import Path


def classifier(coast):
    if coast.get("activation") != "inactive":
        raise ValueError("Only review candidate input is accepted")
    x0,z0,x1,z1=coast["domain"]
    bands=coast["bands"]
    ends=[b["z1"] for b in bands]
    if not bands or bands[0]["z0"] != z0 or ends[-1] != z1:
        raise ValueError("Incomplete coastal domain")
    if any(b["z0"] >= b["z1"] for b in bands) or any(a["z1"] != b["z0"] for a,b in zip(bands,bands[1:])):
        raise ValueError("Coastal bands are not contiguous")
    def classify(x,z):
        if not x0<=x<=x1 or not z0<=z<z1:
            return "outside"
        b=bands[bisect.bisect_right(ends,z)]
        t=(z-b["z0"])/(b["z1"]-b["z0"])
        for a,c,d,e,k in b["spans"]:
            if a+(d-a)*t<=x<=c+(e-c)*t:
                return k
        return "unknown"
    return classify


def sample(points,step=1.0):
    """Midpoint stations on continuous polyline arclength, not per vertex."""
    if not math.isfinite(step) or step<=0:
        raise ValueError("Invalid sample interval")
    next_station=step/2
    station=0
    for a,b in zip(points,points[1:]):
        d=math.dist(a,b)
        if d==0:
            continue
        nx=(b[1]-a[1])/d
        nz=-(b[0]-a[0])/d
        while next_station<station+d:
            t=(next_station-station)/d
            yield a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,nx,nz
            next_station+=step
        station+=d


def screen(classify,lines,width,step=1.):
    if not math.isfinite(width) or width <= 0:
        raise ValueError("Invalid road width")
    halfwidth=width/2
    cnt=collections.Counter()
    for line in lines:
        if len(line)<2 or any(len(p)!=2 or not all(math.isfinite(v) for v in p) for p in line):
            raise ValueError("Invalid route")
        for x,z,nx,nz in sample(line,step):
            cnt["samples"]+=1
            cnt["center_"+classify(x,z)]+=1
            edges=[classify(x+halfwidth*nx*side,z+halfwidth*nz*side) for side in (-1,1)]
            for k in edges:
                cnt["outer_"+k]+=1
            if any(k!="land" for k in edges):
                cnt["either_outer_not_land"]+=1
    if not cnt["samples"]:
        raise ValueError("No route sample stations")
    cnt.setdefault("either_outer_not_land",0)
    return dict(cnt)


def connected_circuit(c):
    if c.get("activation") != "inactive":
        raise ValueError("Only review candidate input is accepted")
    route=c["circuit"]
    if not route:
        raise ValueError("Empty circuit")
    for a,b in zip(route,route[1:]+route[:1]):
        if a["to"] != b["from"] or math.dist(a["points"][-1],b["points"][0])>1e-6:
            raise ValueError("Circuit is not source-contiguous; do not invent a connector")
    return [p for r in route for p in r["points"]]


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--coast",type=Path,required=True)
    p.add_argument("--strand",type=Path,required=True)
    p.add_argument("--circuit",type=Path,required=True)
    p.add_argument("--strand-width",type=float,required=True)
    p.add_argument("--circuit-width",type=float,required=True)
    args=p.parse_args()
    coast,strand,circuit=[json.loads(path.read_text()) for path in (args.coast,args.strand,args.circuit)]
    if coast["frameRevision"] != strand["sourceRevision"] or coast["frame"]["horizontalScale"] != strand["worldScale"] or strand["worldScale"] != circuit["horizontalScale"]:
        raise ValueError("Incompatible source frame")
    if strand.get("activation") != "inactive":
        raise ValueError("Only review candidate input is accepted")
    classify=classifier(coast)
    result={"activation":"inactive","stepGameM":1,"strandWidthGameM":args.strand_width,
            "strand":screen(classify,[strand["connectedReference"]["points"]],args.strand_width),
            "circuitWidthGameM":args.circuit_width,
            "circuit":screen(classify,[connected_circuit(circuit)],args.circuit_width)}
    print(json.dumps(result,indent=2))


if __name__=="__main__":
    main()

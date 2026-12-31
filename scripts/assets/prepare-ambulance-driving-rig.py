#!/usr/bin/env python3
"""Apply only a root-frame conversion to a pinned private ambulance GLB."""
import argparse
from copy import deepcopy
import importlib.util
import json
from pathlib import Path

spec=importlib.util.spec_from_file_location("glb",Path(__file__).with_name("prepare-emergency-lenses.py"))
g=importlib.util.module_from_spec(spec);spec.loader.exec_module(g)

def prepare(source,receipt,output):
    assert Path(source).resolve()!=Path(output).resolve()
    d,b,sha=g.read(source);r=json.loads(Path(receipt).read_text())
    assert sha==r["candidateSha256"] and r["nodeTransformsUnchanged"]
    original=deepcopy(d)
    # The reviewed A09 physics frame has a nominal chassis origin 1.403m
    # above the road; the incoming model's nose faces -Z. Wrap, never bake
    # or alter the existing wheel/door hierarchy.
    root=len(d["nodes"])
    scene=d["scenes"][d.get("scene",0)]
    assert len(d["scenes"])==1 and scene["nodes"]
    d["nodes"].append({"name":"AvenskyAmbulanceDrivingFrame","children":scene["nodes"][:],
                       "rotation":[0,1,0,0],"translation":[0,1.403,0]})
    scene["nodes"]=[root]
    assert d["nodes"][:-1]==original["nodes"]
    assert all(d[k]==original[k] for k in original if k not in ("nodes","scenes"))
    digest=g.write(output,d,b)
    assert g.read(output)==(d,b,digest)
    return {"sourceSha256":sha,"candidateSha256":digest,"bytes":Path(output).stat().st_size,
            "oldNodesUnchanged":True,"binaryUnchanged":True,"rootYawDegrees":180,"rootLiftM":1.403}
if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    for arg in ("source","receipt","output","report"):p.add_argument(arg)
    a=p.parse_args();r=prepare(a.source,a.receipt,a.output);Path(a.report).write_text(json.dumps(r,indent=2)+"\n");print(json.dumps(r,indent=2))

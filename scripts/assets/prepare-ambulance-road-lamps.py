#!/usr/bin/env python3
"""Split reviewed road lamp faces on the exact private plate candidate.
Only confirmed upper headlights, rear tail/brake and dedicated indicators.
Unclassified emergency/scene/reverse chambers are left unpowered.
"""
import argparse
from collections import defaultdict
from copy import deepcopy
import importlib.util
import json
from pathlib import Path
import struct

spec=importlib.util.spec_from_file_location("glb",Path(__file__).with_name("prepare-emergency-lenses.py"))
g=importlib.util.module_from_spec(spec);spec.loader.exec_module(g)
ROLES={"headlamp-upper-clear":"head","front-indicator":"turn","rear-indicator":"turn","rear-tail-brake-candidate":"tail"}

def prepare(source, review, lens_receipt, plate_receipt, output):
    assert Path(source).resolve()!=Path(output).resolve()
    d,b,sha=g.read(source);original=deepcopy(d);data=bytearray(b)
    r=json.loads(Path(review).read_text());l=json.loads(Path(lens_receipt).read_text());p=json.loads(Path(plate_receipt).read_text())
    assert sha==p["candidateSha256"] and p["sourceSha256"]==l["candidateSha256"] and l["sourceSha256"]==r["source_sha256"]
    assert l["nodeTransformsUnchanged"] and p["nodeTransformsUnchanged"] and p["sourceMeshesUnchanged"]
    mappings=defaultdict(dict);sizes={}
    for row in r["roles"]:
        if row["role"] not in ROLES:continue
        n=row["node"];mid=row["material"];mesh=d["meshes"][d["nodes"][n]["mesh"]]
        matches=[(i,q) for i,q in enumerate(mesh["primitives"]) if q.get("material")==mid and d["accessors"][q["indices"]]["count"]==row["indexCount"] and d["accessors"][q["attributes"]["POSITION"]]["count"]==row["vertexCount"]]
        assert len(matches)==1,"reviewed original primitive not uniquely preserved"
        i,q=matches[0];key=(n,i);side=row["side"];assert side in ("negative-x","positive-x")
        name=ROLES[row["role"]]+":"+("left" if side=="negative-x" else "right")
        for f in row["triangles"]:
            assert isinstance(f,int) and 0<=f<row["indexCount"]//3 and f not in mappings[key]
            mappings[key][f]=name
        sizes[name]=sizes.get(name,0)+len(row["triangles"])
    assert set(sizes)=={f"{role}:{side}" for role in ("head","turn","tail") for side in ("left","right")}
    def append(vals,component):
        data.extend(b"\0"*(-len(data)%4));offset=len(data);fmt={5121:"B",5123:"H",5125:"I"}[component]
        data.extend(struct.pack("<"+fmt*len(vals),*vals))
        v=len(d["bufferViews"]);d["bufferViews"].append({"buffer":0,"byteOffset":offset,"byteLength":len(data)-offset,"target":34963})
        a=len(d["accessors"]);d["accessors"].append({"bufferView":v,"componentType":component,"count":len(vals),"type":"SCALAR"});return a
    for (n,i),mapping in sorted(mappings.items(),reverse=True):
        meshid=d["nodes"][n]["mesh"];assert sum(x.get("mesh")==meshid for x in d["nodes"])==1
        mesh=d["meshes"][meshid];q=mesh["primitives"][i];a=d["accessors"][q["indices"]];v=d["bufferViews"][a["bufferView"]]
        assert not a.get("sparse") and not v.get("byteStride") and q.get("mode",4)==4
        fmt={5121:"B",5123:"H",5125:"I"}[a["componentType"]]
        inds=struct.unpack_from("<"+fmt*a["count"],b,v.get("byteOffset",0)+a.get("byteOffset",0))
        bins=defaultdict(list)
        for j in range(len(inds)//3):bins[mapping.get(j)].extend(inds[j*3:j*3+3])
        replacements=[]
        for name,values in bins.items():
            x=deepcopy(q);x["indices"]=append(values,a["componentType"])
            if name:
                m=deepcopy(d["materials"][q["material"]]);assert not m.get("emissiveTexture")
                m["name"]=f"AvenskyRoadLamp:{name}:{q['material']}";m["emissiveFactor"]=[0,0,0]
                x["material"]=len(d["materials"]);d["materials"].append(m)
            replacements.append(x)
        assert sum(len(x) for x in bins.values())==len(inds)
        mesh["primitives"][i:i+1]=replacements
    data.extend(b"\0"*(-len(data)%4));d["buffers"][0]["byteLength"]=len(data)
    assert d["nodes"]==original["nodes"] and data[:len(b)]==b and d["materials"][:len(original["materials"])]==original["materials"]
    digest=g.write(output,d,data)
    assert g.read(output)==(d,bytes(data),digest)
    return {"sourceSha256":sha,"candidateSha256":digest,"roadTriangles":sum(sizes.values()),"roles":sizes,"nodeTransformsUnchanged":True,"originalBinaryUnchanged":True,"bytes":Path(output).stat().st_size}

if __name__=="__main__":
    a=argparse.ArgumentParser(description=__doc__)
    for arg in ("source","review","lens_receipt","plate_receipt","output","receipt"):a.add_argument(arg)
    p=a.parse_args();result=prepare(p.source,p.review,p.lens_receipt,p.plate_receipt,p.output)
    Path(p.receipt).write_text(json.dumps(result,indent=2)+"\n");print(json.dumps(result,indent=2))

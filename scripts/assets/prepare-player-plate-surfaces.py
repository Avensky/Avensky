#!/usr/bin/env python3
"""Add conformal registration surfaces on an authorized private fitted GLB.
The A10 lens receipt links the exact input to the reviewed mounting report.
Existing source geometry, materials, transforms and bytes are not replaced.
"""
import argparse
from copy import deepcopy
from pathlib import Path
import importlib.util
import json
import math
import struct

spec=importlib.util.spec_from_file_location("lenses",Path(__file__).with_name("prepare-emergency-lenses.py"))
glb=importlib.util.module_from_spec(spec);spec.loader.exec_module(glb)

def prepare(source, review, lens_receipt, output):
    assert Path(output).resolve() not in [Path(p).resolve() for p in [source,review,lens_receipt]]
    d,b,sha=glb.read(source)
    r=json.loads(Path(review).read_text());receipt=json.loads(Path(lens_receipt).read_text())
    assert sha==receipt["candidateSha256"] and r["source_sha256"]==receipt["sourceSha256"]
    assert receipt["nodeTransformsUnchanged"] and receipt["originalBinaryUnchanged"]
    assert "raw" in r["coordinate_system"].lower() or "donor-local" in r["coordinate_system"].lower()
    original=deepcopy(d); data=bytearray(b)
    sides=set()
    def append(values,fmt,kind,component,target,width,limits=False):
        data.extend(b"\0"*(-len(data)%4));start=len(data)
        data.extend(struct.pack("<"+fmt*len(values),*values))
        v=len(d["bufferViews"])
        d["bufferViews"].append({"buffer":0,"byteOffset":start,"byteLength":len(data)-start,"target":target})
        a={"bufferView":v,"componentType":component,"count":len(values)//width,"type":kind}
        if limits:
            a["min"]=[min(values[j::width]) for j in range(width)]
            a["max"]=[max(values[j::width]) for j in range(width)]
        n=len(d["accessors"]);d["accessors"].append(a);return n
    for plate in r["plates"]:
        side=plate["side"];assert side in ["front","rear"] and side not in sides;sides.add(side)
        assert plate["sample_count"]>=325 and 0<plate["min_backing_gap_mm"]<=plate["max_backing_gap_mm"]<4
        assert plate["max_obstruction_mm"]==0
        node=plate["node"];host=d["nodes"][node]
        assert "mesh" in host and not any(x in host for x in ["matrix","rotation","scale"])
        # Reviewed fit is donor-local x lateral, +y forward, z up; attach
        # directly to its original holder's translation so the entire rig moves together.
        shift=host.get("translation",[0,0,0]);x,_,z=plate["center_donor_xyz"]
        w,h=plate["width_m"],plate["height_m"]
        assert .22<=w<=.35 and .1<=h<=.18 and 1.8<=w/h<=2.2
        cols,rows=plate["profile_cols"],plate["profile_rows"];profile=plate["profile_donor_y_m"]
        assert (cols,rows)==(9,5) and len(profile)==rows and all(len(row)==cols for row in profile)
        sign=1 if side=="front" else -1
        pos=[];norm=[];uv=[];indices=[]
        for j in range(rows):
            v=j/(rows-1)
            for i in range(cols):
                u=i/(cols-1);y=profile[j][i]
                assert math.isfinite(y)
                pos.extend((x+(u-.5)*w-shift[0],y-shift[1],z+(v-.5)*h-shift[2]))
                norm.extend((0,sign,0))
                # Raw +Y front faces the viewer with -X at image right;
                # glTF texture V=0 is top. Rear uses +X at image right.
                uv.extend((1-u if sign==1 else u,1-v))
        for j in range(rows-1):
            for i in range(cols-1):
                a=j*cols+i;b0=a+1;c=a+cols;dd=c+1
                indices.extend((a,c,b0,b0,c,dd) if sign==1 else (a,b0,c,b0,dd,c))
        attrs={"POSITION":append(pos,"f","VEC3",5126,34962,3,True),
               "NORMAL":append(norm,"f","VEC3",5126,34962,3),
               "TEXCOORD_0":append(uv,"f","VEC2",5126,34962,2)}
        idx=append(indices,"H","SCALAR",5123,34963,1)
        tag="AvenskyPlayerPlate:"+side
        mat=len(d["materials"]);d["materials"].append({"name":tag,"pbrMetallicRoughness":{"baseColorFactor":[.82,.80,.74,1],"roughnessFactor":.43,"metallicFactor":.06}})
        mesh=len(d["meshes"]);d["meshes"].append({"name":tag,"primitives":[{"attributes":attrs,"indices":idx,"material":mat}]})
        holder=len(d["nodes"]);d["nodes"].append({"name":tag,"mesh":mesh})
        host.setdefault("children",[]).append(holder)
    assert sides=={"front","rear"}
    data.extend(b"\0"*(-len(data)%4));d["buffers"][0]["byteLength"]=len(data)
    assert data[:len(b)]==b and d["materials"][:len(original["materials"])]==original["materials"]
    assert d["meshes"][:len(original["meshes"])]==original["meshes"]
    for i,n in enumerate(original["nodes"]):
        assert {k:v for k,v in n.items() if k!="children"}=={k:v for k,v in d["nodes"][i].items() if k!="children"}
        assert d["nodes"][i].get("children",[])[:len(n.get("children",[]))]==n.get("children",[])
    digest=glb.write(output,d,data)
    checked,checkbin,checksha=glb.read(output)
    assert checked==d and checkbin==data and checksha==digest
    return {"sourceSha256":sha,"candidateSha256":digest,"bytes":Path(output).stat().st_size,"plates":2,
            "vertices":90,"triangles":128,"sourceMeshesUnchanged":True,"sourceBinaryUnchanged":True,"nodeTransformsUnchanged":True}

if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    for arg in ["source","review","lens_receipt","output","receipt"]:p.add_argument(arg)
    a=p.parse_args()
    assert Path(a.receipt).resolve() not in [Path(x).resolve() for x in [a.source,a.review,a.lens_receipt,a.output]]
    result=prepare(a.source,a.review,a.lens_receipt,a.output)
    Path(a.receipt).write_text(json.dumps(result,indent=2)+"\n");print(json.dumps(result,indent=2))

#!/usr/bin/env python3
"""Replace the reviewed isolated grille badge with original Avensky geometry.
Private review pins the exact source, primitive counts and badge position.
"""
import argparse
from copy import deepcopy
import importlib.util
import json
from pathlib import Path
import struct

spec=importlib.util.spec_from_file_location("glb",Path(__file__).with_name("prepare-emergency-lenses.py"))
g=importlib.util.module_from_spec(spec);spec.loader.exec_module(g)

def prepare(source,review,output):
    assert Path(source).resolve()!=Path(output).resolve()
    d,b,sha=g.read(source);r=json.loads(Path(review).read_text());assert sha==r["sourceSha256"]
    original=deepcopy(d);data=bytearray(b);n=r["node"];host=d["nodes"][n];mesh=d["meshes"][host["mesh"]]
    assert sum(x.get("mesh")==host["mesh"] for x in d["nodes"])==1
    removed=[]
    for target in r["badgePrimitives"]:
        matches=[i for i,p in enumerate(mesh["primitives"]) if p.get("material")==target["material"] and d["accessors"][p["indices"]]["count"]==target["indexCount"] and d["accessors"][p["attributes"]["POSITION"]]["count"]==target["vertexCount"]]
        assert len(matches)==1;removed.append(matches[0])
    assert len(set(removed))==2
    # Reviewed badge is on the donor +Y grille plane. A new rectangular
    # graphite plaque and original angular A mark replace the bowtie.
    cx,y,cz=r["center"];w,h=r["size"];assert .15<w<.30 and .05<h<.13
    def append(vals,fmt,kind,component,target,width,limits=False):
        data.extend(b"\0"*(-len(data)%4));offset=len(data);data.extend(struct.pack("<"+fmt*len(vals),*vals))
        v=len(d["bufferViews"]);d["bufferViews"].append({"buffer":0,"byteOffset":offset,"byteLength":len(data)-offset,"target":target})
        a={"bufferView":v,"componentType":component,"count":len(vals)//width,"type":kind}
        if limits:a.update(min=[min(vals[j::width]) for j in range(width)],max=[max(vals[j::width]) for j in range(width)])
        idx=len(d["accessors"]);d["accessors"].append(a);return idx
    def face(points,yoffset,color,name):
        vertices=[v for x,z in points for v in (cx+x*w,y+yoffset,cz+z*h)]
        # Each triangle is independently wound toward +Y.
        for i in range(0,len(vertices),9):
            ax,_,az,bx,_,bz,cx1,_,cz1=vertices[i:i+9]
            if (bx-ax)*(cz1-az)-(bz-az)*(cx1-ax)>0:
                vertices[i+3:i+6],vertices[i+6:i+9]=vertices[i+6:i+9],vertices[i+3:i+6]
        count=len(vertices)//3
        pos=append(vertices,"f","VEC3",5126,34962,3,True)
        norm=append([0,1,0]*count,"f","VEC3",5126,34962,3)
        material=len(d["materials"]);d["materials"].append({"name":name,"pbrMetallicRoughness":{"baseColorFactor":color,"roughnessFactor":.48,"metallicFactor":.35}})
        return {"attributes":{"POSITION":pos,"NORMAL":norm},"material":material}
    def quad(a,b,c,d):return [a,b,c,a,c,d]
    plaque=quad((-.5,-.5),(.5,-.5),(.5,.5),(-.5,.5))
    mark=quad((-.25,-.32),(-.035,.34),(.035,.34),(-.15,-.32))+quad((-.035,.34),(.035,.34),(.25,-.32),(.15,-.32))+quad((-.11,-.06),(.11,-.06),(.145,-.17),(-.145,-.17))
    for i in sorted(removed,reverse=True):mesh["primitives"].pop(i)
    mesh["primitives"] += [face(plaque,0,[.015,.028,.045,1],"AvenskyGrillePlaque"),face(mark,.0015,[.75,.87,.94,1],"AvenskyGrilleMark")]
    data.extend(b"\0"*(-len(data)%4));d["buffers"][0]["byteLength"]=len(data)
    assert d["nodes"]==original["nodes"] and data[:len(b)]==b
    assert all(x==original["meshes"][i] for i,x in enumerate(d["meshes"]) if i!=host["mesh"])
    digest=g.write(output,d,data);assert g.read(output)==(d,bytes(data),digest)
    return {"sourceSha256":sha,"candidateSha256":digest,"bytes":Path(output).stat().st_size,"removedBadgePrimitives":len(removed),"newOriginalBrandPrimitives":2,"nodeTransformsUnchanged":True,"originalBinaryUnchanged":True}
if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    for arg in ("source","review","output","receipt"):p.add_argument(arg)
    a=p.parse_args();r=prepare(a.source,a.review,a.output);Path(a.receipt).write_text(json.dumps(r,indent=2)+"\n");print(json.dumps(r,indent=2))

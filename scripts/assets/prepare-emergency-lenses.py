#!/usr/bin/env python3
"""Split exact, reviewed indexed lens faces into tagged materials in a private GLB.

No geometry, source texture, transform or other material is changed. The
source and review report must stay on the licensed asset host.
"""
import argparse
from collections import defaultdict
from copy import deepcopy
import hashlib
import json
from pathlib import Path
import struct

SIDES = {"negative-x", "positive-x", "center"}
PREFIX = "AvenskyEmergencyLens:"

def read(path):
    raw = Path(path).read_bytes()
    magic, version, size = struct.unpack_from("<4sII", raw)
    assert (magic, version, size) == (b"glTF", 2, len(raw))
    length, kind = struct.unpack_from("<I4s", raw, 12)
    assert kind == b"JSON"
    doc = json.loads(raw[20:20+length])
    n, kind = struct.unpack_from("<I4s", raw, 20+length)
    assert kind == b"BIN\0" and 28+length+n == size
    assert len(doc["buffers"]) == 1 and doc["buffers"][0]["byteLength"] == n
    return doc, raw[28+length:], hashlib.sha256(raw).hexdigest()

def write(path, doc, data):
    js = json.dumps(doc, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    raw = struct.pack("<4sII", b"glTF", 2, 28+len(js)+len(data))
    raw += struct.pack("<I4s", len(js), b"JSON") + js
    raw += struct.pack("<I4s", len(data), b"BIN\0") + data
    Path(path).write_bytes(raw)
    return hashlib.sha256(raw).hexdigest()

def prepare(source, review, output):
    assert Path(source).resolve() != Path(output).resolve()
    d, binary, sha = read(source)
    r = json.loads(Path(review).read_text())
    assert r["source_sha256"] == sha, "review must match exact source bytes"
    original = deepcopy(d)
    data = bytearray(binary)
    roles = defaultdict(dict)
    protected = defaultdict(set)
    for role in r["roles"]:
        node, primitive = role["node"], role["primitive"]
        key = (node, primitive)
        p = d["meshes"][d["nodes"][node]["mesh"]]["primitives"][primitive]
        assert d["accessors"][p["indices"]]["count"] == role["indexCount"]
        assert d["accessors"][p["attributes"]["POSITION"]]["count"] == role["vertexCount"]
        assert p["material"] == role["material"]
        faces = role["triangles"]
        assert len(set(faces)) == len(faces)
        assert all(isinstance(i,int) and 0 <= i < role["indexCount"]//3 for i in faces)
        if not role["role"].startswith("emergency-red-"):
            protected[key].update(faces)
            continue
        assert role["side"] in SIDES and faces
        for i in faces:
            assert i not in roles[key], "overlapping emergency lenses"
            roles[key][i] = role["side"]
    assert roles and set().union(*(set(m.values()) for m in roles.values())) == SIDES
    material_ids = {}
    def append_indices(values, component):
        fmt = {5121:"B",5123:"H",5125:"I"}[component]
        data.extend(b"\0" * (-len(data)%4))
        offset=len(data)
        data.extend(struct.pack("<"+fmt*len(values), *values))
        view=len(d["bufferViews"])
        d["bufferViews"].append({"buffer":0,"byteOffset":offset,"byteLength":len(data)-offset,"target":34963})
        index=len(d["accessors"])
        d["accessors"].append({"bufferView":view,"componentType":component,"count":len(values),"type":"SCALAR"})
        return index
    count=0
    # Reverse primitive order so replacing a primitive cannot invalidate a later index.
    for (node, number), mapping in sorted(roles.items(),reverse=True):
        assert not set(mapping).intersection(protected[node,number]), "ordinary lighting overlap"
        mesh_id=d["nodes"][node]["mesh"]
        assert sum(n.get("mesh")==mesh_id for n in d["nodes"])==1, "shared mesh; split explicitly first"
        mesh=d["meshes"][mesh_id]
        p=mesh["primitives"][number]
        assert p.get("mode",4)==4 and not p.get("extensions")
        a=d["accessors"][p["indices"]]; v=d["bufferViews"][a["bufferView"]]
        assert not a.get("sparse") and not v.get("byteStride") and a["count"]%3==0
        fmt={5121:"B",5123:"H",5125:"I"}[a["componentType"]]
        indices=struct.unpack_from("<"+fmt*a["count"], binary,v.get("byteOffset",0)+a.get("byteOffset",0))
        bins=defaultdict(list)
        for i in range(a["count"]//3):
            bins[mapping.get(i)].extend(indices[3*i:3*i+3])
        assert sum(map(len,bins.values()))==len(indices)
        new=[]
        for side, values in bins.items():
            q=deepcopy(p); q["indices"]=append_indices(values,a["componentType"])
            if side is not None:
                key=(p["material"],side)
                if key not in material_ids:
                    material=deepcopy(d["materials"][p["material"]])
                    assert not material.get("emissiveTexture") and not material.get("extensions",{}).get("KHR_materials_emissive_strength")
                    material["name"]=PREFIX+side+":"+str(p["material"])
                    material["emissiveFactor"]=[0,0,0]
                    material_ids[key]=len(d["materials"]);d["materials"].append(material)
                q["material"]=material_ids[key]
                count+=len(values)//3
            new.append(q)
        mesh["primitives"][number:number+1]=new
    data.extend(b"\0" * (-len(data)%4))
    d["buffers"][0]["byteLength"]=len(data)
    assert d["nodes"]==original["nodes"]
    assert data[:len(binary)]==binary
    assert d["materials"][:len(original["materials"])]==original["materials"]
    for key in ("textures","images","samplers","scenes"):
        assert d.get(key)==original.get(key)
    digest=write(output,d,data)
    checked, checkedbin, checksha=read(output)
    assert checked==d and checkedbin==data and checksha==digest
    return {"sourceSha256":sha,"candidateSha256":digest,"bytes":Path(output).stat().st_size,
            "lensTriangles":count,"splitPrimitives":len(roles),"taggedMaterials":len(material_ids),
            "originalBinaryUnchanged":True,"nodeTransformsUnchanged":True}

if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("source");p.add_argument("review");p.add_argument("output");p.add_argument("receipt")
    a=p.parse_args()
    assert Path(a.receipt).resolve() not in (Path(a.source).resolve(),Path(a.review).resolve(),Path(a.output).resolve())
    report=prepare(a.source,a.review,a.output)
    Path(a.receipt).write_text(json.dumps(report,indent=2)+"\n")
    print(json.dumps(report,indent=2))

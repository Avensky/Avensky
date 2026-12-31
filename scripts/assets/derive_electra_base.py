"""Derive a private civilian touring GLB from the pinned City donor.

No original bytes enter Git. Preserve articulation, morph targets, authored
wheel/seat fit and stand animation. Reuse the touring luggage, replace police
lenses with non-emergency auxiliary lamps and passive red reflectors, and
remove patrol UV overlays, microphone lead and the center radio aerial.
"""
import argparse
import hashlib
import json
from pathlib import Path
import struct

DONOR = "f3f80ebc8adccff902d913281b4de882869f8f924e1155c9cdca470c690877d3"
BASE_NAME = "electra-glide-touring.glb"


def derive(raw):
    if hashlib.sha256(raw).hexdigest() != DONOR:
        raise ValueError("City donor digest mismatch")
    magic, version, total, length, kind = struct.unpack_from("<4sIII4s", raw)
    if (magic, version, total, kind) != (b"glTF", 2, len(raw), b"JSON"):
        raise ValueError("invalid donor GLB")
    doc = json.loads(raw[20:20+length])
    binary = bytearray(raw[28+length:])
    nodes = doc["nodes"]
    mats = doc["materials"]
    by_name = {m["name"]: m for m in mats}
    for name, color, metal, rough in [
        ("white__prim_env_6_spec_", [.045, .085, .13, 1], .28, .24),
        ("white__sec_env_6_spec_", [.018, .025, .034, 1], .18, .28),
    ]:
        m = by_name[name]
        m["name"] = "Touring midnight blue" if "prim" in name else "Touring graphite trim"
        m["pbrMetallicRoughness"] = dict(baseColorFactor=color, metallicFactor=metal, roughnessFactor=rough)
        m.pop("extensions", None)
    def material(name, color, metal, rough):
        mats.append({"name":name,"doubleSided":True,"pbrMetallicRoughness":
                     {"baseColorFactor":color,"metallicFactor":metal,"roughnessFactor":rough}})
        return len(mats)-1
    aux = material("Touring clear auxiliary lens", [.74,.76,.68,1], .28,.20)
    reflector = material("Touring passive red reflector", [.32,.012,.008,1], .14,.25)
    # Replace the red/blue lens shapes rather than leaving open lamp housings.
    for node in nodes:
        name = node["name"]
        if name.startswith("PATROL_"):
            _, color, end = name.split("_")
            node["name"] = f"TOUR_{'AUX' if end == 'FRONT' else 'REFLECTOR'}_{'L' if color == 'BLUE' else 'R'}"
            for p in doc["meshes"][node["mesh"]]["primitives"]:
                p["material"] = aux if end == "FRONT" else reflector
        if name == "FRAME":
            node["extras"]["variant"] = "Touring"

    for mesh in doc["meshes"]:
        # Decals are separate MASK geometry, never a paint shell.
        mesh["primitives"] = [p for p in mesh["primitives"]
            if not mats[p["material"]]["name"].startswith(("hpolice", "rac1__"))]
        for p in mesh["primitives"]:
            if mats[p["material"]]["name"].startswith(("blue__env", "med__env")):
                p["material"] = reflector

    # The City donor has a narrow center antenna and two mounts on the trunk,
    # welded into FRAME primitives. Only drop triangles entirely within the
    # measured center aerial envelopes; retain the touring box and fittings.
    frame = next(n for n in nodes if n["name"] == "FRAME")
    for p in doc["meshes"][frame["mesh"]]["primitives"]:
        if mats[p["material"]]["name"] not in ("bron__env_26_spec_", "black1__env_4_spec_"):
            continue
        ia, pa = (doc["accessors"][i] for i in (p["indices"], p["attributes"]["POSITION"]))
        iv, pv = (doc["bufferViews"][a["bufferView"]] for a in (ia,pa))
        assert pa["componentType"] == 5126 and pa["type"] == "VEC3"
        assert "byteStride" not in pv and "byteStride" not in iv
        pos_start = pv.get("byteOffset",0) + pa.get("byteOffset",0)
        index_start = iv.get("byteOffset",0) + ia.get("byteOffset",0)
        fmt = {5123:"H",5125:"I"}[ia["componentType"]]
        width = struct.calcsize(fmt)
        ids = struct.unpack_from("<"+fmt*ia["count"],binary,index_start)
        def antenna(i):
            x,y,z = struct.unpack_from("<fff",binary,pos_start+12*i)
            return abs(x)<.02 and y>1.02 and (-1.186<z<-1.145 or -1.028<z<-.985)
        kept = [i for t in range(0,len(ids),3) if not all(antenna(i) for i in ids[t:t+3]) for i in ids[t:t+3]]
        if len(kept) != len(ids):
            off = len(binary)
            packed = struct.pack("<"+fmt*len(kept),*kept)
            binary.extend(packed)
            binary.extend(b"\0"*((-len(binary))%4))
            new_view = dict(iv,byteOffset=off,byteLength=len(packed))
            doc["bufferViews"].append(new_view)
            ia.update(bufferView=len(doc["bufferViews"])-1,byteOffset=0,count=len(kept),min=[min(kept)],max=[max(kept)])

    # Prune the deleted microphone and every unused mesh, texture and binary
    # view, retaining sparse morph views and animation accessors.
    def compact(key, used):
        old = doc[key]
        ids = sorted(set(used))
        doc[key] = [old[i] for i in ids]
        return {i:j for j,i in enumerate(ids)}
    keep_nodes = [i for i,n in enumerate(nodes) if n["name"] != "MIC_LEAD"]
    ns = compact("nodes",keep_nodes)
    for scene in doc["scenes"]:
        scene["nodes"] = [ns[i] for i in scene["nodes"] if i in ns]
    for node in doc["nodes"]:
        if "children" in node: node["children"] = [ns[i] for i in node["children"] if i in ns]
    for clip in doc["animations"]:
        for channel in clip["channels"]: channel["target"]["node"] = ns[channel["target"]["node"]]
    ms = compact("meshes",[n["mesh"] for n in doc["nodes"]])
    for node in doc["nodes"]: node["mesh"] = ms[node["mesh"]]
    prims = [p for m in doc["meshes"] for p in m["primitives"]]
    mm = compact("materials",[p["material"] for p in prims])
    for p in prims: p["material"] = mm[p["material"]]
    infos = []
    for mat in doc["materials"]:
        infos.extend(v for k,v in mat.get("pbrMetallicRoughness",{}).items() if k.endswith("Texture"))
        infos.extend(v for k,v in mat.items() if k.endswith("Texture"))
    ts = compact("textures",[info["index"] for info in infos])
    for info in infos: info["index"] = ts[info["index"]]
    ims = compact("images",[t["source"] for t in doc["textures"]])
    for t in doc["textures"]: t["source"] = ims[t["source"]]
    fields = [(p,"indices") for p in prims]
    for p in prims:
        fields += [(p["attributes"],k) for k in p["attributes"]]
        for target in p.get("targets",[]): fields += [(target,k) for k in target]
    for anim in doc["animations"]:
        for sampler in anim["samplers"]: fields += [(sampler,"input"),(sampler,"output")]
    ac = compact("accessors",[o[k] for o,k in fields])
    for o,k in fields: o[k] = ac[o[k]]
    views = [(im,"bufferView") for im in doc["images"]]
    for a in doc["accessors"]:
        if "bufferView" in a: views.append((a,"bufferView"))
        if "sparse" in a: views += [(a["sparse"][k],"bufferView") for k in ("indices","values")]
    bv = compact("bufferViews",[o[k] for o,k in views])
    for o,k in views: o[k] = bv[o[k]]
    out = bytearray()
    for v in doc["bufferViews"]:
        off = v.get("byteOffset",0)
        data = binary[off:off+v["byteLength"]]
        assert len(data) == v["byteLength"]
        v["byteOffset"] = len(out)
        out.extend(data)
        out.extend(b"\0"*((-len(out))%4))
    doc["buffers"][0]["byteLength"] = len(out)
    js = json.dumps(doc, separators=(",",":")).encode()
    js += b" "*((-len(js))%4)
    return struct.pack("<4sIII4s",b"glTF",2,28+len(js)+len(out),len(js),b"JSON")+js+struct.pack("<I4s",len(out),b"BIN\0")+out


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("donor",type=Path)
    parser.add_argument("output",type=Path)
    args = parser.parse_args()
    result = derive(args.donor.read_bytes())
    args.output.write_bytes(result)
    print(json.dumps({"size":len(result),"sha256":hashlib.sha256(result).hexdigest()}))

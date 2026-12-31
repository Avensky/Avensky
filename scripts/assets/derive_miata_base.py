#!/usr/bin/env python3
"""Derive the clean Miata base from its two exact private donor GLBs.

The source has modified parts. This is an original, stock-style baseline,
not an assertion of exact OEM geometry. Preserve the chassis, contacts,
lights, door and dashboard geometry, accessor identities and binary payload.
Never overwrite donors.
"""
import argparse
import copy
import hashlib
import json
import struct
from pathlib import Path

DONORS = {
    "garage": (42611340, "1f44d46be81b18078d6a8a3aac365be89c497e705ae4c988bef6ab33400ceb22"),
    "driving": (27829120, "b07899b24c1fa80741006e02c1b019df82513ac30abb082f9bc1c61482dea6dd"),
}

# Four discrete aftermarket interior emblems and the painted intercooler
# face. The radiator, steering wheel, seats and shift assembly stay intact.
DETACH = {
    "RLA_miata_radiator_RLA_SR20_intercooler_0",
    "RLA_miata_steeringwheel_a_RLA_miata_mazdaspeed_badge_0",
    "RLA_miata_shift_knob_a_RLA_miata_mazdaspeed_badge_0",
    "RLA_miata_seat_passenger_a_RLA_miata_mazdaspeed_badge_0",
    "RLA_miata_seat_driver_a_RLA_miata_mazdaspeed_badge_0",
    "RLA_miata_wrenchsteer_base",
}

# Linear PBR colors. No geometry or optical textures are substituted.
# The original alloy mesh remains; the black tire and caliper use sensible
# non-purple finishes. Keep the full paint, light and glazing bindings.
FINISH = {
    "RRpbrMatteBlack": ([.018,.018,.018,1], 0, .86),
    "RLA_miata_alcantara": ([.033,.033,.033,1], 0, .84),
    "RLA_miata_seats": ([.056,.056,.056,1], 0, .86),
    "RRpbrMatteRedDark": ([.035,.035,.035,1], 0, .85),
    "Scene_-_Root.002": ([.016,.016,.016,1], 0, .93),
    "amdb11_misc_chrome.002": ([.37,.37,.37,1], .78, .34),
    "amdb11_caliper.002": ([.21,.21,.21,1], .55, .43),
}

def parse(data):
    magic, ver, total, n, kind = struct.unpack_from("<4sIIII", data)
    assert (magic, ver, total, kind) == (b"glTF",2,len(data),0x4E4F534A)
    assert n % 4 == 0 and 20+n+8 <= len(data)
    j = json.loads(data[20:20+n])
    tail = data[20+n:]
    length, kind = struct.unpack_from("<II",tail)
    assert kind == 0x004E4942 and length+8 == len(tail)
    assert len(j["buffers"]) == 1 and j["buffers"][0]["byteLength"] <= length
    return j,tail

def reachable(g):
    seen=set()
    pending=list(g["scenes"][g.get("scene",0)]["nodes"])
    while pending:
        i=pending.pop()
        assert 0<=i<len(g["nodes"])
        if i in seen: continue
        seen.add(i)
        pending.extend(g["nodes"][i].get("children",[]))
    return seen

def derive(data,kind):
    expected_n,expected_sha=DONORS[kind]
    assert len(data)==expected_n and hashlib.sha256(data).hexdigest()==expected_sha
    src,tail=parse(data)
    g=copy.deepcopy(src)
    nodes=g["nodes"]
    by_name={name:[i for i,x in enumerate(nodes) if x.get("name")==name] for name in DETACH}
    assert all(len(v)==1 for v in by_name.values())
    removed={v[0] for v in by_name.values()}
    # Keep all original nodes and transforms. Some importers instantiate
    # orphaned nodes at scene root, so strip only mesh references from the
    # six exact accessory subtrees instead of detaching them.
    pending=list(removed)
    while pending:
        for child in nodes[pending.pop()].get("children",[]):
            if child not in removed:
                removed.add(child)
                pending.append(child)
    assert len(removed)==11
    removed_meshes={i for i in removed if "mesh" in nodes[i]}
    assert len(removed_meshes)==10
    for i in removed_meshes:
        del nodes[i]["mesh"]
    active=reachable(g)
    assert active==reachable(src)
    assert all("mesh" in nodes[i] for i,x in enumerate(src["nodes"]) if "mesh" in x and x.get("name","").startswith(("RLA_miata_wheel","RLA_miata_headlight","RLA_miata_taillight","RLA_miata_signal","Object_4","amdb11_brakedisc","AL_")))
    for name,(color,metal,rough) in FINISH.items():
        m,=[x for x in g["materials"] if x.get("name")==name]
        m["pbrMetallicRoughness"].update(baseColorFactor=color,metallicFactor=metal,roughnessFactor=rough)
    # Preserve original paint registration and turntable dye behavior.
    alloy,=[x for x in g["materials"] if x.get("name")=="RRpbrAluminumSemiPolish"]
    alloy["pbrMetallicRoughness"]={"baseColorFactor":[.46,.46,.46,1],"metallicFactor":.78,"roughnessFactor":.34}
    alloy["extensions"]["KHR_materials_clearcoat"]={"clearcoatFactor":.15,"clearcoatRoughnessFactor":.4}
    stitch,=[x for x in g["materials"] if x.get("name")=="RLA_miata_stitch"]
    stitch["pbrMetallicRoughness"].update(baseColorFactor=[.09,.09,.09,1],roughnessFactor=.9)
    # Source, packed donor, and every binary/accessor remain unchanged.
    for key in ("buffers","bufferViews","accessors","meshes","images","textures","samplers","scenes"):
        assert g.get(key)==src.get(key), key
    for i,(a,b) in enumerate(zip(src["nodes"],nodes)):
        assert ({k:v for k,v in a.items() if k!="mesh"} if i in removed_meshes else a)==b
    raw=json.dumps(g,separators=(",",":"),ensure_ascii=False).encode("utf-8")
    raw+=b" "*((-len(raw))%4)
    out=struct.pack("<4sIIII",b"glTF",2,20+len(raw)+len(tail),len(raw),0x4E4F534A)+raw+tail
    reloaded,checked_tail=parse(out)
    assert checked_tail==tail and reloaded==g
    return out,{"kind":kind,"size":len(out),"sha256":hashlib.sha256(out).hexdigest(),"removed_mesh_references":len(removed_meshes),"binary_payload_unchanged":True}

def main():
    a=argparse.ArgumentParser()
    a.add_argument("kind",choices=DONORS)
    a.add_argument("source",type=Path)
    a.add_argument("output",type=Path)
    args=a.parse_args()
    assert args.source.resolve()!=args.output.resolve()
    out,receipt=derive(args.source.read_bytes(),args.kind)
    with args.output.open("xb") as f: f.write(out)
    print(json.dumps(receipt))

if __name__=="__main__": main()

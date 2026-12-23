"""Rebuild reviewed GLB derivatives from immutable Fleet Objects members."""
import hashlib
import json
from pathlib import Path
import struct
import zlib

REVISIONS = Path(__file__).with_name("fleet-revisions.json")


def digest(data):
    return hashlib.sha256(data).hexdigest()


def grain(alloy):
    # Tileable packed roughness maps. Red and blue leave AO and metal intact.
    def chunk(tag, data):
        return struct.pack(">I", len(data))+tag+data+struct.pack(">I", zlib.crc32(tag+data))
    raw = bytearray()
    for y in range(96):
        raw.append(0)
        for x in range(96):
            n = (x*1567+y*1237+x*y*199) % 41
            g = (182+((y*19) % 48)+n//2) if alloy else (208+n)
            raw.extend((255,g,255))
    stream = b"\x78\x01\x01"+struct.pack("<HH",len(raw),65535-len(raw))+raw+struct.pack(">I",zlib.adler32(raw))
    return (b"\x89PNG\r\n\x1a\n"+chunk(b"IHDR",struct.pack(">IIBBBBB",96,96,8,2,0,0,0))+
            chunk(b"IDAT",stream)+chunk(b"IEND",b""))


def rebuild(data, vehicle):
    end = 20+struct.unpack_from("<I",data,12)[0]
    doc = json.loads(data[20:end])
    if data[end+4:end+8] != b"BIN\0" or len(doc["buffers"]) != 1:
        raise ValueError("Expected a self-contained GLB")
    binary = bytearray(memoryview(data)[end+8:end+8+doc["buffers"][0]["byteLength"]])
    mats = doc["materials"]
    meshes = doc["meshes"]

    def append(payload):
        binary.extend(bytes(-len(binary)%4))
        views = doc["bufferViews"]
        views.append(dict(buffer=0,byteOffset=len(binary),byteLength=len(payload)))
        binary.extend(payload)
        return len(views)-1

    def finish(slot, color, metal, rough):
        pbr = mats[slot].setdefault("pbrMetallicRoughness",{})
        pbr.update(baseColorFactor=[*color,1],metallicFactor=metal,roughnessFactor=rough)

    def material(name, color, metal, rough):
        slot = len(mats)
        mats.append(dict(name=name,doubleSided=True))
        finish(slot,color,metal,rough)
        return slot

    def mapping(p, axes):
        attrs = p["attributes"]
        a = doc["accessors"][attrs["POSITION"]]
        v = doc["bufferViews"][a["bufferView"]]
        if a["componentType"] != 5126 or "TEXCOORD_0" in attrs:
            raise ValueError("Unexpected position or UV stream")
        offset = v.get("byteOffset",0)+a.get("byteOffset",0)
        stride = v.get("byteStride",12)
        out = bytearray(a["count"]*4)
        # Normalized shorts keep the added data to four bytes per vertex.
        u,w = axes
        for i in range(a["count"]):
            xyz = struct.unpack_from("<fff",binary,offset+i*stride)
            s = (xyz[u]-a["min"][u])/(a["max"][u]-a["min"][u])
            t = (xyz[w]-a["min"][w])/(a["max"][w]-a["min"][w])
            struct.pack_into("<HH",out,i*4,max(0,min(65535,round(s*65535))),
                             max(0,min(65535,round(t*65535))))
        attrs["TEXCOORD_0"] = len(doc["accessors"])
        doc["accessors"].append(dict(bufferView=append(out),componentType=5123,
             normalized=True,count=a["count"],type="VEC2"))

    def assign(mesh, slot):
        candidates = [p for p in meshes[mesh]["primitives"] if "material" not in p]
        if len(candidates)!=1:
            raise ValueError("Unexpected primitive assignment")
        candidates[0]["material"] = slot

    if vehicle == "review-wrx-sti-sti":
        p = meshes[32]["primitives"][0]
        if p["material"]!=12:
            raise ValueError("Back window trim changed")
        mapping(p,(0,2))
        m = mats[12]
        for info in (m["normalTexture"],m["pbrMetallicRoughness"]["baseColorTexture"],
                     m["pbrMetallicRoughness"]["metallicRoughnessTexture"]):
            info["texCoord"] = 0
        cover = material("Rear light lens",[.48,.026,.019],0,.18)
        mats[cover].update(alphaMode="BLEND")
        mats[cover]["pbrMetallicRoughness"]["baseColorFactor"][3] = .42
        assign(77,cover)
        assign(78,material("Rear light surround",[.038,.042,.048],.12,.38))
    elif vehicle == "review-model-3-standard-source":
        trim = material("Vertex finish",[1,1,1],.06,.49)
        for mesh in (32,33,104,151,159,166,168,181,182):
            assign(mesh,trim)
    elif vehicle == "review-sierra-2500-hd-double-cab":
        assign(14,material("Plate hardware",[.27,.29,.32],.78,.33))
        assign(16,material("Tire trim",[.018,.02,.022],0,.79))
    elif vehicle == "review-tacoma-baja":
        rubber = material("Baja tire rubber",[.019,.021,.024],0,.92)
        rim = material("Baja machined spokes",[.32,.36,.41],.82,.38)
        for slot in (rubber,rim):
            images = doc.setdefault("images",[])
            textures = doc.setdefault("textures",[])
            images.append(dict(bufferView=append(grain(slot==rim)),mimeType="image/png"))
            textures.append(dict(source=len(images)-1))
            mats[slot]["pbrMetallicRoughness"]["metallicRoughnessTexture"] = dict(index=len(textures)-1)
        # Four running wheels and the two bed spares. Do not recolor shared paint.
        for mesh in (151,158,159,161,165,166):
            for p in meshes[mesh]["primitives"]:
                if p["material"] in (4,5):
                    mapping(p,(0,1) if mesh<165 else (0,2))
                    p["material"] = rubber if p["material"]==4 else rim
    elif vehicle == "review-corvette-stingray-c8-2019":
        finish(0,[.16,.17,.185],.68,.34)
        finish(6,[.026,.029,.034],0,.53)
        finish(15,[.063,.067,.072],.08,.43)
        for k in (12,34):
            finish(k,[.97,.33,.025],.02,.21)
        for k in (28,33):
            finish(k,[.45,.008,.012],.02,.21)
        finish(39,[.40,.43,.48],.78,.31)
        finish(44,[.62,.66,.72],.94,.17)
    elif vehicle == "review-bmw-m3-e46-m2-motoring":
        finish(2,[.13,.15,.17],.74,.5)
        finish(3,[.46,.49,.53],.81,.27)
        finish(29,[.32,.30,.27],.79,.47)
        finish(30,[.53,.51,.47],.88,.24)
    elif vehicle == "review-land-cruiser-lc300-vxr":
        finish(26,[.65,.70,.75],.94,.095)
        mats[26].pop("extensions",None)
    else:
        raise ValueError("Not a reviewed revision")
    doc["buffers"][0]["byteLength"] = len(binary)
    binary.extend(bytes(-len(binary)%4))
    meta = json.dumps(doc,ensure_ascii=True,separators=(",",":"),allow_nan=False).encode()
    meta += b" "*(-len(meta)%4)
    return (struct.pack("<4sIII4s",b"glTF",2,28+len(meta)+len(binary),len(meta),b"JSON")+
            meta+struct.pack("<I4s",len(binary),b"BIN\0")+binary)

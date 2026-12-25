"""Export the approved Silver Strand terrain changes from a recovered Harbor Loop checkpoint."""
import argparse
import hashlib
import json
from pathlib import Path
import struct
import zipfile

def digest(data):
    return hashlib.sha256(data).hexdigest()

def extract(checkpoint, destination):
    with zipfile.ZipFile(checkpoint) as archive:
        manifest = json.loads(archive.read("MANIFEST.json"))
        def member(name):
            value = archive.read(name)
            if digest(value) != manifest.get(name):
                raise ValueError(f"Checkpoint hash mismatch for {name}")
            return value
        release = json.loads(member("v52integration/delta-manifest.json"))
        receipt = json.loads(member("v52integration/terrain-visual-receipt.json"))
        if receipt["pack_sha256"] != release["pack_sha256"]:
            raise ValueError("Terrain and collision refer to different revisions")
        glb = member("v52integration/" + receipt["file"])
        if digest(glb) != receipt["sha256"]:
            raise ValueError("Unexpected visual terrain")
    return export(release, glb, destination)

def export(release, glb, destination):
    # These are the four Silver Strand repair batches. The remaining batches cover
    # Palm Avenue, I-5 and the separate bridge deck.
    keys = set()
    for batch in release["sources"]:
        family = batch["ground_file"]
        if family.startswith(("v52junction/silver/", "v52west/", "v52survey/crossing/")) or family == "v52survey/land-proposal.npz":
            keys.update(tuple(k) for k in batch["updated_tiles"])
    magic, version, total, length, kind = struct.unpack_from("<4sIII4s", glb)
    if (magic, version, total, kind) != (b"glTF", 2, len(glb), b"JSON"):
        raise ValueError("Invalid terrain GLB")
    model = json.loads(glb[20:20 + length])
    size, chunk_type = struct.unpack_from("<I4s", glb, 20 + length)
    payload = memoryview(glb)[28 + length:]
    if chunk_type != b"BIN\0" or len(payload) != size:
        raise ValueError("Invalid terrain binary chunk")

    binary = bytearray()
    views, accessors, meshes, nodes = [], [], [], []
    cached = {}
    def accessor(index):
        item = model["accessors"][index]
        view = model["bufferViews"][item["bufferView"]]
        offset, size = view.get("byteOffset", 0), view["byteLength"]
        data = bytes(payload[offset:offset + size])
        if len(data) != size or size % 4:
            raise ValueError("Invalid surface buffer view")
        record = {k: v for k, v in item.items() if k != "bufferView"}
        signature = (json.dumps(record, sort_keys=True), view["target"], data)
        if signature not in cached:
            cached[signature] = len(accessors)
            views.append(dict(buffer=0, byteOffset=len(binary), byteLength=size, target=view["target"]))
            accessors.append(dict(record, bufferView=len(views)-1))
            binary.extend(data)
        return cached[signature]

    for node in model["nodes"]:
        key = (node["extras"]["west"], node["extras"]["north"])
        if key not in keys:
            continue
        primitive, = model["meshes"][node["mesh"]]["primitives"]
        pos = primitive["attributes"]["POSITION"]
        if (model["accessors"][pos]["count"], model["accessors"][pos]["type"]) != (121, "VEC3"):
            raise ValueError(f"Unexpected 1 m terrain grid for {key}")
        nodes.append(dict(node, mesh=len(meshes)))
        meshes.append(dict(primitives=[dict(attributes=dict(POSITION=accessor(pos)), indices=accessor(primitive["indices"]), mode=4)]))
    if not nodes:
        raise ValueError("No registered Silver Strand terrain in this checkpoint")
    result = dict(asset={"version":"2.0"}, scene=0, scenes=[{"nodes":list(range(len(nodes)))}],
                  nodes=nodes, meshes=meshes, buffers=[{"byteLength":len(binary)}], bufferViews=views, accessors=accessors,
                  extras={"map":"binational_practice","worldScale":1,"cellSizeMeters":10,"postSpacingMeters":1,
                          "sourceCollisionSha256":release["pack_sha256"],"stagingActive":False})
    doc = json.dumps(result,separators=(",",":")).encode()
    doc += b" " * (-len(doc) % 4)
    out = struct.pack("<4sIII4s",b"glTF",2,28+len(doc)+len(binary),len(doc),b"JSON")+doc+struct.pack("<I4s",len(binary),b"BIN\0")+binary
    Path(destination).write_bytes(out)
    return dict(cells=len(nodes), byte_length=len(out), sha256=digest(out))

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("v52_archive",type=Path)
    parser.add_argument("destination",type=Path)
    args = parser.parse_args()
    print(json.dumps(extract(args.v52_archive,args.destination),indent=2))

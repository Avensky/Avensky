"""Report GLB material coverage per placement, keeping model data in memory."""
import hashlib
import json
import struct
import subprocess
import sys


def open_model(data):
    magic, version, length, size, kind = struct.unpack_from("<4sIIII", data)
    if (magic, version, length, kind) != (b"glTF", 2, len(data), 0x4E4F534A):
        raise ValueError("invalid GLB")
    model = json.loads(data[20:20 + size])
    return model, memoryview(data)[28 + size:]


def inspect(model, binary, node):
    meshes = model.get("meshes", [])
    if node is not None:
        pending, visited, indices = [node], set(), set()
        while pending:
            index = pending.pop()
            if index in visited:
                continue
            visited.add(index)
            obj = model["nodes"][index]
            pending.extend(obj.get("children", []))
            if "mesh" in obj:
                indices.add(obj["mesh"])
        meshes = [meshes[i] for i in indices]
    primitives = [p for mesh in meshes for p in mesh["primitives"]]
    if not primitives:
        raise ValueError("no mesh")
    materials = [model["materials"][i] if i is not None else {}
                 for i in {p.get("material") for p in primitives}]
    modes = {m.get("alphaMode", "OPAQUE") for m in materials}
    roles, images, issues = set(), set(), set()

    def check(value):
        if isinstance(value, list):
            for section in value:
                check(section)
        if not isinstance(value, dict):
            return
        for key, item in value.items():
            if key.endswith("Texture") and isinstance(item, dict) and "index" in item:
                roles.add(key)
                texture = model["textures"][item["index"]]
                sources = [texture["source"]] if "source" in texture else []
                sources.extend(ext["source"] for ext in texture.get("extensions", {}).values() if "source" in ext)
                if not sources:
                    issues.add("missing image source")
                for source in sources:
                    images.add(source)
                    image = model["images"][source]
                    if "bufferView" not in image:
                        issues.add("check URI")
                        continue
                    view = model["bufferViews"][image["bufferView"]]
                    offset, length = view.get("byteOffset", 0), view["byteLength"]
                    if view["buffer"] or offset < 0 or length <= 0 or offset + length > len(binary):
                        issues.add("invalid image range")
            else:
                check(item)

    check(materials)
    transmission = any(m.get("extensions", {}).get("KHR_materials_transmission", {}).get("transmissionFactor", 0) > 0 for m in materials)
    return dict(alpha=sorted(modes), transmission=transmission, roles=sorted(roles),
                textureCount=len(images), issues=sorted(issues))


def audit(entry):
    digest = entry["sha256"]
    response = subprocess.run(["aws", "s3", "cp", "s3://caring-vegan/staging/objects/" + digest,
                               "-", "--only-show-errors", "--no-progress"], capture_output=True)
    if response.returncode:
        print("UNREAD", digest, response.returncode)
        return False
    data = response.stdout
    if len(data) != entry["size"] or hashlib.sha256(data).hexdigest() != digest:
        print("MISMATCH", digest)
        return False
    print("VERIFIED", digest, len(data))
    model, binary = open_model(data)
    ok = True
    for item in entry["items"]:
        try:
            result = inspect(model, binary, item["node"])
        except (ValueError, IndexError, KeyError, TypeError):
            result = {"issues": ["check node or material reference"]}
            ok = False
        print("MATERIAL", item["id"], json.dumps(result, separators=(",", ":")))
    return ok


if __name__ == "__main__":
    with open(sys.argv[1], encoding="utf8") as stream:
        batch = json.load(stream)
    results = [audit(entry) for entry in batch]
    sys.exit(0 if all(results) else 1)

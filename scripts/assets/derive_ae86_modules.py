"""Build private AE86 packs. Only the printed release manifest belongs in Git."""
import hashlib
import json

# Node IDs refer to the original exports. Preserve ancestor transforms and
# the stable material and node extras used for mount checks.
PARTS = {
    "pandem": ("pandem-v1", [144, 145, 153, 155, 158, 159, 160, 161]),
    "mesa": ("project-d", [6, 27, 29, 30]),
}


def derive(data, pin, selected):
    if len(data) != pin["size"] or hashlib.sha256(data).hexdigest() != pin["sha256"]:
        raise ValueError("Unexpected donor revision")
    length = int.from_bytes(data[12:16], "little")
    src = json.loads(data[20:20 + length])
    if (set(src) - {"asset", "extensionsUsed", "scene", "scenes", "nodes", "meshes",
                    "materials", "textures", "images", "samplers", "accessors", "bufferViews", "buffers"}
            or src.get("extensionsUsed") != ["KHR_materials_specular"] or len(src["buffers"]) != 1):
        raise ValueError("Expected a static, single-buffer donor")
    binary = bytearray()
    result = {"asset": {"version": "2.0", "generator": "Avensky AE86 parts"},
              "scene": 0, "extensionsUsed": src["extensionsUsed"]}
    remap = {}

    def take(table, index):
        if (table, index) in remap:
            return remap[table, index]
        obj = dict(src[table][index])
        rows = result.setdefault(table, [])
        remap[table, index] = len(rows)
        rows.append(obj)
        if table == "nodes":
            if index in selected:
                obj["mesh"] = take("meshes", obj["mesh"])
            else:
                obj.pop("mesh", None)
            children = [take("nodes", c) for c in obj.pop("children", []) if c in kept]
            if children:
                obj["children"] = children
        elif table == "meshes":
            for p in obj["primitives"]:
                p["material"] = take("materials", p["material"])
                p["indices"] = take("accessors", p["indices"])
                p["attributes"] = {k: take("accessors", v) for k, v in p["attributes"].items()}
        elif table == "materials":
            for parent in (obj, obj.get("pbrMetallicRoughness", {}),
                           obj.get("extensions", {}).get("KHR_materials_specular", {})):
                for key, value in parent.items():
                    if key.endswith("Texture"):
                        value["index"] = take("textures", value["index"])
        elif table == "textures":
            obj["source"] = take("images", obj["source"])
            obj["sampler"] = take("samplers", obj["sampler"])
        elif table in ("accessors", "images"):
            if "uri" in obj or "sparse" in obj:
                raise ValueError("Expected embedded views")
            obj["bufferView"] = take("bufferViews", obj["bufferView"])
        elif table == "bufferViews":
            offset = 28 + length + obj.get("byteOffset", 0)
            binary.extend(b"\x00" * (-len(binary) % 4))
            obj["byteOffset"] = len(binary)
            binary.extend(data[offset:offset + obj["byteLength"]])
        return remap[table, index]

    kept = set(selected)
    parents = {child: i for i, node in enumerate(src["nodes"]) for child in node.get("children", [])}
    for index in selected:
        while index in parents:
            index = parents[index]
            kept.add(index)
    roots = src["scenes"][src["scene"]]["nodes"]
    result["scenes"] = [{"nodes": [take("nodes", i) for i in roots if i in kept]}]
    if sum("mesh" in n for n in result["nodes"]) != len(selected):
        raise ValueError("Missing an attachment")
    result["buffers"] = [{"byteLength": len(binary)}]
    binary.extend(b"\x00" * (-len(binary) % 4))
    doc = json.dumps(result, sort_keys=True, separators=(",", ":")).encode()
    doc += b" " * (-len(doc) % 4)
    def word(size):
        return size.to_bytes(4, "little")

    return (b"glTF" + word(2) + word(28 + len(doc) + len(binary))
            + word(len(doc)) + b"JSON" + doc + word(len(binary)) + b"BIN\x00" + bytes(binary))


def entry(kit, payload):
    return {"url": f"/models/vehicles/land/sports-cars/ae86-{kit}/model.glb",
            "size": len(payload), "sha256": hashlib.sha256(payload).hexdigest()}


if __name__ == "__main__":
    import sys
    from pathlib import Path
    source, output = map(Path, sys.argv[1:])
    catalog = Path(__file__).resolve().parents[2] / "frontend/scripts/pending-fleet.json"
    rows = {item["id"]: item for item in json.loads(catalog.read_text())}
    manifest = []
    for kit, (slug, nodes) in PARTS.items():
        row = rows["review-trueno-ae86-" + slug]
        blob = derive((source / (row["id"] + ".glb")).read_bytes(), row, nodes)
        target = output / entry(kit, blob)["url"].lstrip("/")
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(blob)
        manifest.append(entry(kit, blob))
    print(json.dumps(manifest, indent=2))

"""Mount the hardware and instantiate two spare wheels without brakes."""
from copy import deepcopy
from hashlib import sha256
import json
import struct




def require(ok, message):
    if not ok:
        raise ValueError(message)


def read_glb(blob):
    magic, version, total, n, kind = struct.unpack_from("<4sIII4s", blob)
    require((magic, version, total, kind) == (b"glTF", 2, len(blob), b"JSON"), "Expected glTF 2 GLB")
    doc = json.loads(blob[20:20+n])
    size, kind = struct.unpack_from("<I4s", blob, 20+n)
    binary = blob[28+n:]
    require(kind == b"BIN\0" and len(binary) == size and size % 4 == 0, "Invalid binary chunk")
    require(len(doc["buffers"]) == 1 and "uri" not in doc["buffers"][0], "Needs an embedded buffer")
    return doc, binary


def build(donor, kit):
    DONOR = sha256(donor).hexdigest()
    car, base = read_glb(donor)
    require(any(n.get("name") == "Tacoma_TRD_SingleCab_LongBed" for n in car["nodes"]), "Build the single cab first")
    part, extra = read_glb(kit)
    require(not set(part).intersection(("textures", "images", "skins", "animations", "cameras", "extensionsRequired")),
            "Expected static, material-only kit")
    require(set(part.get("extensionsUsed", [])) <= set(car["extensionsUsed"]), "Unexpected kit extension")
    # Blender revisions can swap the export order of the two spare mounts.
    # Preserve the workshop ordering so instanced mesh names stay stable.
    order = ["SPARE_L", "SPARE_R", "Sprint_Hardware"]
    require(len(part["nodes"]) == 3 and
            part["scenes"][part["scene"]]["nodes"] == [0, 1, 2] and
            all("children" not in node for node in part["nodes"]), "Unexpected kit hierarchy")
    part["nodes"].sort(key=lambda node: order.index(node["name"]))
    require([node["name"] for node in part["nodes"]] == order, "Unexpected kit mounts")
    offsets = {key: len(car[key]) for key in ("nodes", "meshes", "accessors", "materials", "bufferViews")}
    for view in part["bufferViews"]:
        require(view["buffer"] == 0 and "extensions" not in view, "Expected an uncompressed view")
        view["byteOffset"] = view.get("byteOffset", 0) + len(base)
    for a in part["accessors"]:
        require("sparse" not in a, "Unexpected sparse data")
        a["bufferView"] += offsets["bufferViews"]
    for mesh in part["meshes"]:
        for p in mesh["primitives"]:
            require("extensions" not in p and "targets" not in p, "Expected static geometry")
            p["indices"] += offsets["accessors"]
            p["material"] += offsets["materials"]
            for key in p["attributes"]:
                p["attributes"][key] += offsets["accessors"]
    for n in part["nodes"]:
        if "mesh" in n:
            n["mesh"] += offsets["meshes"]
        if "children" in n:
            n["children"] = [i+offsets["nodes"] for i in n["children"]]
    for key in offsets:
        car[key].extend(part[key])
    nodes = car["nodes"]

    def unique(name):
        matches = [i for i,n in enumerate(nodes) if n.get("name") == name]
        require(len(matches) == 1, "Missing or duplicate " + name)
        return matches[0]

    def spare_copy(i, side):
        n = deepcopy(nodes[i])
        require("brake" not in n.get("name", "").lower(), "Brake found on spare branch")
        n["name"] = "Stowed_" + side + "_" + n.get("name", str(i))
        if "children" in n:
            n["children"] = [spare_copy(j, side) for j in n["children"]]
        # Mesh references stay unchanged. There is no second vertex or texture payload.
        nodes.append(n)
        return len(nodes)-1

    for side in ["L","R"]:
        socket = nodes[unique("SPARE_"+side)]
        require(not socket.get("children") and "mesh" not in socket, "Spare socket must be empty")
        wheel = unique("Tire_Rear_Left")
        require(wheel in nodes[unique("Tire_Empty_Rear_Left")]["children"], "Wrong donor pivot")
        socket["children"] = [spare_copy(wheel, side)]
    mounts = [i+offsets["nodes"] for i in part["scenes"][part.get("scene", 0)]["nodes"]]
    car["scenes"][car["scene"]]["nodes"].append(len(nodes))
    nodes.append({"name": "Avensky_Baja_Sprint", "children": mounts,
                  "extras": {"removable": True, "sourceSha256": DONOR, "kitSha256": sha256(kit).hexdigest()}})
    binary = base + extra
    car["buffers"][0]["byteLength"] = len(binary)
    metadata = json.dumps(car, ensure_ascii=False, separators=(",", ":")).encode()
    metadata += b" " * (-len(metadata) % 4)
    header = struct.pack("<4sIII4s", b"glTF", 2, 28+len(metadata)+len(binary), len(metadata), b"JSON")
    return header + metadata + struct.pack("<I4s", len(binary), b"BIN\0") + binary

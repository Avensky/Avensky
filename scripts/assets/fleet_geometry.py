"""Lossless layout changes for the four pinned driving models. No image processing."""
from collections import defaultdict
from copy import deepcopy
from hashlib import sha256
import json
from pathlib import Path
import sys

import numpy as np

if __name__ == "__main__":
    sys.path.insert(0, str(Path(__file__).resolve().parent))
from derive_fleet_drive import PACKED
from ninja_drive_maps import pack, require, unpack


def view_bytes(view, binary):
    off, size = view.get("byteOffset", 0), view["byteLength"]
    require(view["buffer"] == 0 and size > 0 and 0 <= off <= len(binary) - size, "view range")
    return binary[off:off + size]


def elements(accessor, view, data):
    require("sparse" not in accessor and "extensions" not in accessor, "dense only")
    components = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[accessor["type"]]
    dtype = np.dtype({5121: "u1", 5122: "<i2", 5123: "<u2", 5125: "<u4", 5126: "<f4"}[accessor["componentType"]])
    width = components * dtype.itemsize
    stride = view.get("byteStride", width)
    off, n = accessor.get("byteOffset", 0), accessor["count"]
    require(n > 0 and off >= 0 and off % dtype.itemsize == 0 and stride >= width and
            off + (n - 1) * stride + width <= len(data), "accessor range")
    return np.ndarray((n, components), dtype=dtype, buffer=data, offset=off,
                      strides=(stride, dtype.itemsize))


def usages(doc):
    bounds, roles = {}, {}
    for mesh in doc["meshes"]:
        for primitive in mesh["primitives"]:
            require(primitive.get("mode", 4) == 4 and "targets" not in primitive, "triangles only")
            attributes = primitive["attributes"]
            count = doc["accessors"][attributes["POSITION"]]["count"]
            for role, i in attributes.items():
                require(doc["accessors"][i]["count"] == count, "vertex count")
                role = "TEXCOORD" if role.startswith("TEXCOORD_") else role
                require(roles.setdefault(i, role) == role, "incompatible roles")
            j = primitive["indices"]
            bounds[j] = min(bounds.get(j, count), count)
    require(bounds.keys().isdisjoint(roles), "mixed index and vertex use")
    return bounds, roles


def narrow(values, count):
    require(values.shape[1] == 1 and len(values) % 3 == 0 and values.dtype in ("<u4", "<u2"),
            "index layout")
    largest = int(values.max())
    require(largest < count, "out-of-bounds index")
    # WebGL reserves 65535 as the fixed restart value for uint16.
    return values.astype("<u2", copy=False) if largest < 65535 else values


def compact(view, data, slots, accessors, bounds, roles):
    # Only repack tightly packed streams. Leave interleaved attributes,
    # animation data, images and unused views byte-for-byte intact.
    if not slots or view.get("target") not in (34962, 34963):
        return bytes(data)
    rows = []
    for slot in slots:
        a = accessors[slot]
        values = elements(a, view, data)
        if values.strides[0] != values.shape[1] * values.itemsize:
            return bytes(data)
        if slot in bounds:
            require(view["target"] == 34963 and "byteStride" not in view and not a.get("normalized"), "index view")
            values = narrow(values, bounds[slot])
            a["componentType"] = 5123 if values.itemsize == 2 else 5125
            role = "indices"
        else:
            require(view["target"] == 34962 and slot in roles, "attribute view")
            role = roles[slot]
        rows.append((a, (role, a["type"], a["componentType"], a.get("normalized", False)), values.tobytes()))

    packed, offsets, constants = bytearray(), {}, {}
    for a, key, raw in sorted(rows, key=lambda row: -len(row[2])):
        width = len(raw) // a["count"]
        unit = raw[:width]
        constant = unit * a["count"] == raw
        # Longest first permits shorter constant arrays to share its prefix.
        # A bytes key requires actual byte equality, including signed zeros.
        table, token = (constants, (key, unit)) if constant else (offsets, (key, raw))
        if token not in table:
            packed.extend(bytes(-len(packed) % 4))
            table[token] = len(packed)
            packed.extend(raw)
        a["byteOffset"] = table[token]
    return bytes(packed)


def verify(doc, source, output):
    other, packed = unpack(output)
    bounds, _ = usages(doc)
    signature = sha256()
    narrowed = 0
    for slot, a in enumerate(doc["accessors"]):
        b = other["accessors"][slot]
        v, w = doc["bufferViews"][a["bufferView"]], other["bufferViews"][b["bufferView"]]
        before = elements(a, v, view_bytes(v, source))
        after = elements(b, w, view_bytes(w, packed))
        if b["componentType"] != a["componentType"]:
            require(slot in bounds and a["componentType"] == 5125 and b["componentType"] == 5123 and
                    int(after.max()) < 65535, "unexpected conversion")
            after = after.astype("<u4")
            narrowed += 1
        raw = before.tobytes()
        require(raw == after.tobytes(), "changed vertex or index")
        signature.update(len(raw).to_bytes(8, "little"))
        signature.update(raw)
        b["componentType"] = a["componentType"]
        if "byteOffset" in a:
            b["byteOffset"] = a["byteOffset"]
        else:
            b.pop("byteOffset", None)
    image_views = {image["bufferView"] for image in doc["images"]}
    for j, view in enumerate(doc["bufferViews"]):
        candidate = other["bufferViews"][j]
        if j in image_views or view.get("target") not in (34962, 34963):
            require(view_bytes(view, source) == view_bytes(candidate, packed), "changed non-mesh payload")
        for k in ("byteOffset", "byteLength"):
            if k in view:
                candidate[k] = view[k]
            else:
                candidate.pop(k, None)
    other["buffers"][0]["byteLength"] = len(source)
    require(other == doc, "changed scene or accessor metadata")
    return signature.hexdigest(), narrowed


def convert(data):
    doc, source = unpack(data)
    bounds, roles = usages(doc)
    output = deepcopy(doc)
    slots, seen, binary = defaultdict(list), {}, bytearray()
    for i, a in enumerate(doc["accessors"]):
        slots[a["bufferView"]].append(i)
    for i, view in enumerate(output["bufferViews"]):
        raw = compact(view, view_bytes(view, source), slots[i], output["accessors"], bounds, roles)
        key = (view.get("target"), view.get("byteStride"), raw)
        if key not in seen:
            binary.extend(bytes(-len(binary) % 4))
            seen[key] = len(binary)
            binary.extend(raw)
        view.update(byteOffset=seen[key], byteLength=len(raw))
    output["buffers"][0]["byteLength"] = len(binary)
    result = pack(output, binary)
    signature, narrowed = verify(doc, source, result)
    return result, signature, narrowed


if __name__ == "__main__":
    try:
        model, src, dst = sys.argv[1:]
        spec, expected = PACKED[model]
        data = Path(src).read_bytes()
        require(len(data) == spec.size and sha256(data).hexdigest() == spec.sha, "unexpected source")
        doc, _ = unpack(data)
        require(len(doc["images"]) == spec.images and doc["images"][0]["bufferView"] == spec.first_view and
                doc["bufferViews"][spec.first_view]["byteOffset"] == spec.prefix, "image layout")
        result, geometry, narrowed = convert(data)
        require(narrowed == expected and len(result) < len(data), "unexpected layout")
        with Path(dst).open("xb") as f:
            f.write(result)
        print(json.dumps(dict(vehicle=model, sha256=sha256(result).hexdigest(), size=len(result),
                              saved=len(data) - len(result), geometry=geometry, narrowed=narrowed)))
    except Exception as error:
        # Never log the failing vendor data or any private file path.
        tb = error.__traceback__
        while tb.tb_next:
            tb = tb.tb_next
        print("stage=" + str(tb.tb_lineno))
        sys.exit(1)

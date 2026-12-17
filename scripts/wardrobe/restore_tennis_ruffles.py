"""Restore the private tennis skirt's authored folds without re-exporting the dress.

The accepted sleeve weights, contact poses, seated morph, textures and rig stay
byte-for-byte as shipped. Inputs and output are pinned to this one revision.
Run with --original, --current, --output and optional --receipt private paths.
"""
import argparse
import hashlib
import json
import math
from pathlib import Path
import struct


ORIGINAL_SHA256 = "835e4e5efc23e601d4418d5fc62b59a8bcf1ae9017afcc7c677446f329767696"
CURRENT_SHA256 = "ed08efc2b1648715f7f6b46ea688cf5d29a6d65c777e5929f4d1d4b8a2490ede"
RESTORED_SHA256 = "ca312277b85fad7d13a57e5e7aa111a5b2655432cca26c4fa1be8365993a9541"


class FitError(ValueError):
    pass


def digest(data):
    return hashlib.sha256(data).hexdigest()


def read_glb(data):
    if len(data) < 28 or struct.unpack_from("<4sII", data) != (b"glTF", 2, len(data)):
        raise FitError("Expected a complete glTF 2 binary")
    length, kind = struct.unpack_from("<I4s", data, 12)
    end = 20 + length
    if kind != b"JSON" or length % 4 or end + 8 > len(data):
        raise FitError("Invalid JSON chunk")
    bin_length, kind = struct.unpack_from("<I4s", data, end)
    if kind != b"BIN\0" or bin_length % 4 or end + 8 + bin_length != len(data):
        raise FitError("Expected exactly one embedded binary chunk")
    try:
        doc = json.loads(data[20:end])
    except (ValueError, UnicodeError) as error:
        raise FitError("Invalid glTF JSON") from error
    if doc.get("buffers") != [{"byteLength": bin_length}]:
        raise FitError("Unexpected embedded buffer layout")
    return doc, end + 8, bin_length


def attribute(doc, semantic, bin_length):
    meshes = doc.get("meshes", [])
    if len(meshes) != 1 or len(meshes[0].get("primitives", [])) != 2:
        raise FitError("Expected the opaque and sheer tennis primitives")
    primitives = meshes[0]["primitives"]
    ids = [p.get("attributes", {}).get(semantic) for p in primitives]
    if ids[0] is None or ids[0] != ids[1]:
        raise FitError("The two primitives must share " + semantic)
    accessor = doc["accessors"][ids[0]]
    if (accessor.get("type") != "VEC3" or accessor.get("componentType") != 5126
            or "sparse" in accessor or accessor.get("normalized")):
        raise FitError("Expected ordinary float VEC3 " + semantic)
    view = doc["bufferViews"][accessor["bufferView"]]
    count, stride = accessor["count"], view.get("byteStride", 12)
    relative = accessor.get("byteOffset", 0)
    start = view.get("byteOffset", 0) + relative
    if (view.get("buffer") != 0 or count < 1 or stride < 12 or stride % 4
            or start < 0 or start % 4
            or relative + (count - 1) * stride + 12 > view["byteLength"]
            or view.get("byteOffset", 0) + view["byteLength"] > bin_length):
        raise FitError("Attribute exceeds its embedded buffer view")
    return start, stride, count


def _restore_geometry(original, current):
    """Internal byte patcher; public entry point also verifies pinned hashes."""
    old, old_start, old_length = read_glb(original)
    new, new_start, new_length = read_glb(current)
    if {k: v for k, v in old.items() if k != "nodes"} != {k: v for k, v in new.items() if k != "nodes"}:
        raise FitError("Geometry, material or rig descriptors do not match")
    def without_contact(nodes):
        result = json.loads(json.dumps(nodes))
        for node in result:
            node.get("extras", {}).pop("tennisContactPoses", None)
        return result
    if without_contact(old.get("nodes", [])) != without_contact(new.get("nodes", [])):
        raise FitError("Actor nodes differ beyond the accepted contact poses")
    layouts = {s: attribute(old, s, old_length) for s in ("POSITION", "NORMAL")}
    if any(layout != attribute(new, s, new_length) for s, layout in layouts.items()):
        raise FitError("Source and current attribute layouts differ")
    if layouts["POSITION"][2] != layouts["NORMAL"][2]:
        raise FitError("Position and normal vertex counts differ")
    output, changed = bytearray(current), []
    counts, max_distance = {}, 0.0
    pos_offset, pos_stride, _ = layouts["POSITION"]
    for semantic, (offset, stride, count) in layouts.items():
        counts[semantic] = 0
        for vertex in range(count):
            before = old_start + offset + vertex * stride
            after = new_start + offset + vertex * stride
            source = original[before:before + 12]
            current_value = current[after:after + 12]
            if source == current_value:
                continue
            x, y, z = struct.unpack_from("<3f", original, old_start + pos_offset + vertex * pos_stride)
            if not (abs(x) < .175 and .75 < y < .95 and z > .02):
                raise FitError("Unexpected geometry change outside the front skirt")
            source_values, current_values = struct.unpack("<3f", source), struct.unpack("<3f", current_value)
            if not all(math.isfinite(v) for v in (*source_values, *current_values)):
                raise FitError("Non-finite geometry")
            if semantic == "POSITION":
                max_distance = max(max_distance, math.dist(source_values, current_values))
            output[after:after + 12] = source
            changed.append((after, after + 12))
            counts[semantic] += 1
    # Compare the complement of the edited spans, including all interleaved
    # weights/UVs, JSON contact records, normals outside the skirt and images.
    previous = 0
    for start, end in sorted(changed):
        if start < previous or output[previous:start] != current[previous:start]:
            raise FitError("An unrelated byte changed")
        previous = end
    if output[previous:] != current[previous:]:
        raise FitError("An unrelated byte changed")
    return bytes(output), {"changed_vertices": counts, "max_restoration_mm": round(max_distance * 1000, 6)}


def restore(original, current):
    if digest(original) != ORIGINAL_SHA256:
        raise FitError("Original tennis dress does not match the reviewed source")
    if digest(current) != CURRENT_SHA256:
        raise FitError("Current tennis dress does not match the accepted sleeve revision")
    output, evidence = _restore_geometry(original, current)
    if digest(output) != RESTORED_SHA256 or evidence["changed_vertices"] != {"POSITION": 395, "NORMAL": 396}:
        raise FitError("Restoration does not match the reviewed result")
    evidence.update({
        "id": "local-tennis-dress", "original_sha256": ORIGINAL_SHA256,
        "current_sha256": CURRENT_SHA256, "sha256": RESTORED_SHA256, "size": len(output),
        "preserved_byte_for_byte": ["JSON and contact poses", "sleeve skinning", "seated morph",
                                    "UVs and textures", "indices and rig", "all other vertex data"],
    })
    return output, evidence


def write_private(path, data):
    if path.exists():
        if path.read_bytes() == data:
            path.chmod(0o600)
            return
        raise FitError("Refusing to overwrite a different private output")
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    with path.open("xb") as stream:
        path.chmod(0o600)
        stream.write(data)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("original", "current", "output"):
        parser.add_argument("--" + name, type=Path, required=True)
    parser.add_argument("--receipt", type=Path)
    args = parser.parse_args()
    output = args.output.resolve()
    receipt = (args.receipt or output.with_suffix(".receipt.json")).resolve()
    repository = Path(__file__).resolve().parents[2]
    if any(p.is_relative_to(repository) for p in (output, receipt)):
        raise FitError("Keep private outputs outside the public repository")
    if len({output, receipt, args.original.resolve(), args.current.resolve()}) != 4:
        raise FitError("Input, output and receipt paths must be distinct")
    data, evidence = restore(args.original.read_bytes(), args.current.read_bytes())
    write_private(output, data)
    write_private(receipt, (json.dumps(evidence, indent=2) + "\n").encode())
    print(json.dumps(evidence, indent=2))


if __name__ == "__main__":
    try:
        main()
    except (FitError, OSError, KeyError, IndexError) as error:
        raise SystemExit(str(error)) from None

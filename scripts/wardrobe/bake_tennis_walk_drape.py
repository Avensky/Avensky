"""Bake a continuous front-panel drape into the reviewed private tennis walk poses.

Requires NumPy. Run after rebuild_tennis_front_drape.py with --dress, --actor,
--output and optional --receipt private paths. No models belong in Git.

The temporary smoothed weights are an authoring target only. Inverse skinning
expresses that target in the existing walk-correction format. The complete GLB
binary, original binding, standing poses and seated poses remain unchanged.
Other emotes using the standing library retain their previous leg deformation.
"""
import argparse
import json
from pathlib import Path
import struct

import numpy as np

from restore_tennis_ruffles import FitError, digest, read_glb, write_private
from rebuild_tennis_front_drape import FRONT_DRAPE_SHA256


ACTOR_SHA256 = "d9d139faaef9b34a0b0b92fe1eb9b7c2d15dceae54f3e19776fdee65dc69c686"
BAKED_SHA256 = "55e67238bd008e92cd25972bcf4283716eb718d2d6838a1b93e51978d284b0a2"
JOINTS = ("pelvis", "spine_01", "spine_02", "spine_03", "clavicle_l", "clavicle_r",
          "upperarm_l", "upperarm_r", "lowerarm_l", "lowerarm_r", "thigh_l", "thigh_r", "calf_l", "calf_r")


def array(doc, binary, accessor_id):
    accessor = doc["accessors"][accessor_id]
    view = doc["bufferViews"][accessor["bufferView"]]
    if accessor.get("sparse") or accessor.get("normalized") or view.get("buffer") != 0:
        raise FitError("Expected a dense, unnormalized embedded accessor")
    dtype = np.dtype({5121: "u1", 5123: "<u2", 5125: "<u4", 5126: "<f4"}[accessor["componentType"]])
    width = {"SCALAR": 1, "VEC3": 3, "VEC4": 4, "MAT4": 16}[accessor["type"]]
    stride = view.get("byteStride", dtype.itemsize * width)
    result = np.ndarray((accessor["count"], width), dtype=dtype, buffer=binary,
                        offset=view.get("byteOffset", 0) + accessor.get("byteOffset", 0),
                        strides=(stride, dtype.itemsize)).copy()
    if not np.isfinite(result).all():
        raise FitError("Non-finite input geometry")
    return result


def smoothstep(value, lo, hi):
    t = np.clip((value - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def front_weight(position):
    x, y, z = position.T
    return (smoothstep(z, .025, .070) * (1 - smoothstep(abs(x), .115, .175))
            * smoothstep(y, .735, .790) * (1 - smoothstep(y, .920, .952)))


def lower_side_ease(position):
    # Preserve thigh clearance at the low outer front. The central fold and
    # upper panel keep their full correction; this changes neither rest shape
    # nor the standing/seated records.
    return (1 - .75 * smoothstep(abs(position[:, 0]), .085, .120)
            * (1 - smoothstep(position[:, 1], .830, .880)))


def smooth_front(position, field):
    """Share influence across folds in panel x/y coordinates, preserving the cut."""
    mask = front_weight(position)
    _, unique, inverse = np.unique(np.round(position * 1e5).astype(int), axis=0,
                                   return_index=True, return_inverse=True)
    samples = unique[(position[unique, 1] > .72) & (position[unique, 1] < .985)
                     & (position[unique, 2] > .020)]
    fitted = field.copy()
    radius = .04
    for vertex in np.flatnonzero(mask):
        distance = np.sum((position[samples, :2] - position[vertex, :2]) ** 2, axis=1)
        nearby = samples[distance <= radius * radius]
        weight = (1 - distance[distance <= radius * radius] / (radius * radius)) ** 2
        average = np.sum(field[nearby] * weight[:, None], axis=0) / weight.sum()
        fitted[vertex] = field[vertex] * (1 - mask[vertex]) + average * mask[vertex]
    # Keep the same four-influence format and give coincident UV seam vertices
    # one field. These temporary arrays are never written to the garment.
    fitted = fitted[unique]
    np.put_along_axis(fitted, np.argsort(fitted, axis=1)[:, :-4], 0, axis=1)
    fitted /= fitted.sum(axis=1)[:, None]
    return fitted[inverse]


def quaternion_matrix(quaternion):
    x, y, z, w = np.asarray(quaternion) / np.linalg.norm(quaternion)
    return np.array([[1 - 2 * (y*y + z*z), 2 * (x*y - z*w), 2 * (x*z + y*w)],
                     [2 * (x*y + z*w), 1 - 2 * (x*x + z*z), 2 * (y*z - x*w)],
                     [2 * (x*z - y*w), 2 * (y*z + x*w), 1 - 2 * (x*x + y*y)]])


def skin_matrices(actor, inverse_binds, pose):
    rotations = {}
    for name, xyz in zip(JOINTS, np.asarray(pose).reshape(14, 3)):
        rotations[name] = np.append(xyz, np.sqrt(max(0, 1 - np.dot(xyz, xyz))))
    parents = {child: i for i, node in enumerate(actor["nodes"]) for child in node.get("children", [])}
    cache = {}
    def world(index):
        if index in cache:
            return cache[index]
        node = actor["nodes"][index]
        if "matrix" in node:
            matrix = np.asarray(node["matrix"]).reshape(4, 4).T
        else:
            matrix = np.eye(4)
            matrix[:3, :3] = quaternion_matrix(rotations.get(node.get("name"), node.get("rotation", [0, 0, 0, 1])))
            matrix[:3, :3] *= node.get("scale", [1, 1, 1])
            matrix[:3, 3] = node.get("translation", [0, 0, 0])
        if index in parents:
            matrix = world(parents[index]) @ matrix
        cache[index] = matrix
        return matrix
    return np.asarray([world(i) for i in actor["skins"][0]["joints"]]) @ inverse_binds


def replace_walk(data, new_walk):
    """Replace only the walk array; leave all embedded asset bytes untouched."""
    doc, start, _ = read_glb(data)
    pose_sets = [n["extras"]["tennisContactPoses"] for n in doc["nodes"]
                 if "tennisContactPoses" in n.get("extras", {})]
    if len(pose_sets) != 1 or len(new_walk) != len(pose_sets[0]["walk"]):
        raise FitError("Unexpected tennis pose library")
    for before, after in zip(pose_sets[0]["walk"], new_walk):
        if {k: v for k, v in before.items() if k != "moves"} != {k: v for k, v in after.items() if k != "moves"}:
            raise FitError("An existing pose changed")
        previous = {i: (x, y, z) for i, x, y, z in zip(*[iter(before["moves"])] * 4)}
        replacement = {i: (x, y, z) for i, x, y, z in zip(*[iter(after["moves"])] * 4)}
        if any(replacement.get(i) != move for i, move in previous.items()):
            raise FitError("An accepted walk correction changed")
    pose_sets[0]["walk"] = new_walk
    encoded = json.dumps(doc, separators=(",", ":"), ensure_ascii=False).encode()
    encoded += b" " * (-len(encoded) % 4)
    binary = data[start:]
    return (struct.pack("<4sIIII", b"glTF", 2, 28 + len(encoded) + len(binary), len(encoded), 0x4e4f534a)
            + encoded + struct.pack("<II", len(binary), 0x004e4942) + binary)


def bake(dress, actor_data):
    if digest(dress) != FRONT_DRAPE_SHA256 or digest(actor_data) != ACTOR_SHA256:
        raise FitError("Use the reviewed front foundation and matched Vesper actor")
    doc, start, _ = read_glb(dress)
    actor, actor_start, _ = read_glb(actor_data)
    attrs = doc["meshes"][0]["primitives"][0]["attributes"]
    position = array(doc, dress[start:], attrs["POSITION"]).astype(float)
    joints = array(doc, dress[start:], attrs["JOINTS_0"]).astype(int)
    weights = array(doc, dress[start:], attrs["WEIGHTS_0"]).astype(float)
    weights /= weights.sum(axis=1)[:, None]
    names = [doc["nodes"][i]["name"] for i in doc["skins"][0]["joints"]]
    if names != [actor["nodes"][i]["name"] for i in actor["skins"][0]["joints"]] or len(names) != 88:
        raise FitError("The reviewed Vesper rig does not match")
    field = np.zeros((len(position), len(names)))
    for channel in range(4):
        field[np.arange(len(position)), joints[:, channel]] += weights[:, channel]
    fitted = smooth_front(position, field)
    changed = np.flatnonzero(np.max(abs(fitted - field), axis=1) > 1e-6)
    if np.any(front_weight(position[changed]) <= 0):
        raise FitError("The influence field changed outside the free front panel")
    inverse = array(actor, actor_data[actor_start:], actor["skins"][0]["inverseBindMatrices"])
    inverse = inverse.reshape(-1, 4, 4).transpose(0, 2, 1)
    poses = next(n["extras"]["tennisContactPoses"] for n in doc["nodes"] if "tennisContactPoses" in n.get("extras", {}))
    if len(poses["walk"]) != 73:
        raise FitError("Expected the reviewed 73 walking samples")
    new_walk, maximum, additions = [], 0.0, 0
    for take in poses["walk"]:
        matrices = skin_matrices(actor, inverse, take["pose"])
        original_skin = np.einsum("vj,jab->vab", field[changed], matrices)
        target_skin = np.einsum("vj,jab->vab", fitted[changed], matrices)
        remap = np.linalg.inv(original_skin) @ target_skin
        points = np.column_stack((position[changed], np.ones(len(changed))))
        moves = np.einsum("vab,vb->va", remap, points)[:, :3] - position[changed]
        moves *= lower_side_ease(position[changed])[:, None]
        maximum = max(maximum, float(np.linalg.norm(moves, axis=1).max()))
        rounded = np.rint(moves * 100000).astype(int)
        records = {i: (x, y, z) for i, x, y, z in zip(*[iter(take["moves"])] * 4)}
        for vertex, movement in zip(changed, rounded):
            if not np.any(abs(movement) >= 12):
                continue
            if int(vertex) in records:
                raise FitError("The front correction overlaps an accepted contact adjustment")
            records[int(vertex)] = tuple(map(int, movement))
            additions += 1
        new_walk.append({**take, "moves": [value for i, move in sorted(records.items()) for value in (i, *move)]})
    if not np.isfinite(maximum) or maximum > .021:
        raise FitError("Unexpected front correction beyond the reviewed range")
    output = replace_walk(dress, new_walk)
    if digest(output) != BAKED_SHA256:
        raise FitError("Walk bake does not match the reviewed correction")
    evidence = {"id": "local-tennis-dress", "input_sha256": FRONT_DRAPE_SHA256, "actor_sha256": ACTOR_SHA256,
                "sha256": digest(output), "size": len(output), "walk_samples": 73,
                "front_vertices": len(changed), "added_sample_moves": additions, "maximum_move_mm": round(maximum * 1000, 6),
                "preserved": ["complete embedded binary", "standing and seated records", "all existing walk moves", "all other JSON"],
                "scope": "Walking samples only; generic standing-library emotes retain their previous leg deformation."}
    return output, evidence


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("dress", "actor", "output"):
        parser.add_argument("--" + name, type=Path, required=True)
    parser.add_argument("--receipt", type=Path)
    args = parser.parse_args()
    output = args.output.resolve()
    receipt = (args.receipt or output.with_suffix(".receipt.json")).resolve()
    repository = Path(__file__).resolve().parents[2]
    if any(p.is_relative_to(repository) for p in (output, receipt)):
        raise FitError("Keep private outputs outside the public repository")
    if len({output, receipt, args.dress.resolve(), args.actor.resolve()}) != 4:
        raise FitError("Input, output and receipt paths must be distinct")
    result, evidence = bake(args.dress.read_bytes(), args.actor.read_bytes())
    write_private(output, result)
    write_private(receipt, (json.dumps(evidence, indent=2) + "\n").encode())
    print(json.dumps(evidence, indent=2))


if __name__ == "__main__":
    try:
        main()
    except (FitError, OSError, KeyError, IndexError, np.linalg.LinAlgError) as error:
        raise SystemExit(str(error)) from None

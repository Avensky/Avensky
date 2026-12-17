"""Measure long shoulder bridges and lower-lock skin contact on the fitted Vesper rig."""

import argparse
import json
import math
from pathlib import Path
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree


def load(path, mesh_name):
    bpy.ops.import_scene.gltf(filepath=str(path.resolve()))
    objects = bpy.context.selected_objects
    mesh = next(
        obj
        for obj in objects
        if obj.type == "MESH"
        and obj.name.split(".")[0] in (mesh_name, mesh_name + " strands")
    )
    rig = next(obj for obj in objects if obj.type == "ARMATURE")
    return mesh, rig


def world_positions(obj):
    posed = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
    positions = np.empty(3 * len(posed.data.vertices), dtype=np.float32)
    posed.data.vertices.foreach_get("co", positions)
    matrix = np.asarray(posed.matrix_world)
    return positions.reshape(-1, 3) @ matrix[:3, :3].T + matrix[:3, 3]


def rotate_head(rigs, yaw):
    for rig in rigs:
        rig.pose.bones["head"].matrix_basis = Matrix.Identity(4)
    bpy.context.view_layer.update()
    for rig in rigs:
        bone = rig.pose.bones["head"]
        world = rig.matrix_world @ bone.matrix
        pivot = Matrix.Translation(world.translation)
        rotation = Matrix.Rotation(math.radians(yaw), 4, "Z")
        bone.matrix = (
            rig.matrix_world.inverted() @ pivot @ rotation @ pivot.inverted() @ world
        )
    bpy.context.view_layer.update()


def profile_bridges(hair, positions):
    """Measure whole runs of short segments, as seen from the side of the shoulder."""
    attribute = next((a for a in hair.data.attributes if a.name.lower() == "_avensky_groom"), None)
    if attribute is None:
        return {}
    tags = np.empty((len(positions), 3), dtype=np.float32)
    attribute.data.foreach_get("vector", tags.ravel())
    loose = np.isin(tags[:, 2], (2, 3, 6))
    tags, vertices = tags[loose], positions[loose]
    if not len(tags):
        return {}
    order = np.lexsort((tags[:, 0], tags[:, 1], tags[:, 2]))
    tags, vertices = tags[order], vertices[order]
    # Each ring shares (along-curve, strand variation, section).
    rings = np.flatnonzero(np.r_[True, np.any(np.diff(tags, axis=0), axis=1)])
    centers = np.add.reduceat(vertices, rings, axis=0) / np.diff(np.r_[rings, len(tags)])[:, None]
    strands = tags[rings, 1:]
    ends = np.flatnonzero(np.r_[True, np.any(np.diff(strands, axis=0), axis=1), True])
    spans = []
    for start, stop in zip(ends, ends[1:]):
        curve = centers[start:stop]
        largest = 0.0
        for index in np.flatnonzero((curve[:, 2] >= 1.34) & (curve[:, 2] <= 1.485)):
            run = curve[index:]
            height = np.maximum.accumulate(run[:, 2]) - np.minimum.accumulate(run[:, 2])
            largest = max(largest, float(np.max(np.abs(run[height <= 0.013, 1] - run[0, 1]))))
        spans.append(largest)
    return {"shoulder_bridge_strands": sum(span >= 0.035 for span in spans),
            "widest_shoulder_bridge_mm": round(1000 * max(spans, default=0), 1)}


def measure(body, hair, rigs):
    rest = world_positions(hair)
    lower = (rest[:, 2] > 1.06) & (rest[:, 2] < 1.475)
    edges = np.array([edge.vertices[:] for edge in hair.data.edges])
    left, right = edges.T
    span = rest[left] - rest[right]
    length = np.linalg.norm(span, axis=1)
    flat = (
        lower[left]
        & lower[right]
        & (length > 0.065)
        & (abs(span[:, 2]) < 0.18 * length)
    )
    result = {
        "long_flat_edges": int(flat.sum()),
        **profile_bridges(hair, rest),
        "lower_vertices": int(lower.sum()),
        "poses": {},
    }
    triangles = [list(poly.vertices) for poly in body.data.polygons]
    for yaw in (0, -25, 25):
        if not lower.any():
            break
        rotate_head(rigs, yaw)
        skin = BVHTree.FromPolygons(world_positions(body), triangles)
        distances = []
        for vertex in world_positions(hair)[lower]:
            vertex = Vector(vertex)
            hit, normal, _, distance = skin.find_nearest(vertex)
            distances.append(distance if (vertex - hit).dot(normal) >= 0 else -distance)
        mm = np.array(distances) * 1000
        result["poses"][str(yaw)] = {
            "inside_by_more_than_1_mm": int(np.sum(mm < -1)),
            "minimum_clearance_mm": round(float(mm.min()), 2),
        }
    return result


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    for name in ("body", "hair", "recipe"):
        ap.add_argument("--" + name, required=True, type=Path)
    args = ap.parse_args(
        sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else None
    )
    recipe = json.loads(args.recipe.read_text())
    bpy.ops.wm.read_factory_settings(use_empty=True)
    body, actor_rig = load(args.body, "BODY_WARDROBE")
    hair, cut_rig = load(args.hair, recipe["mesh"])
    print(json.dumps(measure(body, hair, (actor_rig, cut_rig)), indent=2))


if __name__ == "__main__":
    main()

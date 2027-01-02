"""Prepare Randonavt's CC BY 4.0 Tatra 815 for staging. Run in Blender:

    blender --background --disable-autoexec --python rig_staging_tatra.py -- source.glb output.glb

The exported front wheels still contain the source tilt. Before staging, run
frontend/scripts/garage-wheel-alignment.mjs on the reviewed original rig. A new
export digest needs its own review. Check the aligned file with AVENSKY_TATRA_GLB
set to its absolute path and node --test frontend/tests/garage-wheel-axes.test.mjs.
"""
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Vector

SCALE = 0.71
GROUND_OFFSET = 0.185
CREDIT = {
    "title": "Tatra 815 dump truck",
    "author": "Randonavt (https://sketchfab.com/Randonavt)",
    "license": "CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/)",
    "source": "https://sketchfab.com/3d-models/tatra-815-dump-truck-726508572966462d9a065120ef5ec129",
    "changes": "Rescaled, articulated wheels, dump bed and tailgate, reduced geometry and textures.",
}


def pivot(name, point, parent=None):
    node = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(node)
    node.parent = parent
    node.location = Vector(point) - (parent.location if parent else Vector())
    return node


def bind(obj, parent, world_point):
    obj.parent = parent
    obj.data.transform(Matrix.Translation(-Vector(world_point)))
    obj.location = (0, 0, 0)


def piece(source, name, indices):
    obj = bpy.data.objects.new(name, source.data.copy())
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.delete(bm, geom=[face for face in bm.faces if face.index not in indices], context="FACES")
    bm.to_mesh(obj.data)
    bm.free()
    return obj


def thin(obj, ratio):
    bpy.context.view_layer.objects.active = obj
    mod = obj.modifiers.new("Staging geometry reduction", "DECIMATE")
    mod.ratio = ratio
    bpy.ops.object.modifier_apply(modifier=mod.name)


def rig_wheels(axes):
    positions = [
        ("Front", -3.746, 1.484, 0.571),
        ("Middle", 1.477, 1.284, 0.615),
        ("Rear", 3.431, 1.29, 0.615),
    ]
    for index, (axle, y, x, z) in enumerate(positions):
        for side, sign in (("Left", -1.), ("Right", 1.)):
            point = (sign * x * SCALE, y * SCALE, (z + GROUND_OFFSET) * SCALE)
            axle_pivot = pivot(f"Tatra{axle}{side}", point)
            for src in axes:
                def at_axle(face):
                    p = face.center
                    band = 0 if p.y < -1.0 else 1 if p.y < 1.74 else 2
                    return band == index and sign * p.x > 0
                faces = {face.index for face in src.data.polygons if at_axle(face)}
                if faces:
                    wheel = piece(src, f"{axle}{side}_{src.name}", faces)
                    bind(wheel, axle_pivot, point)
                    thin(wheel, 0.28)
    for src in axes:
        bpy.data.objects.remove(src, do_unlink=True)


def rig_bed(bed):
    # Coordinates measured from the separate dump body and rear gate.
    point = (0, 3.1595, 1.19635)
    gate_point = (0, 3.34, 2.59)
    bed_pivot = pivot("TatraBedPivot", point)
    tail_pivot = pivot("TatraTailgatePivot", gate_point, bed_pivot)
    selected = set()
    for face in bed.data.polygons:
        if all(
            abs(bed.data.vertices[i].co.x) < 1.11 and
            bed.data.vertices[i].co.y > 3.313 and
            1.56 < bed.data.vertices[i].co.z < 2.61
            for i in face.vertices
        ):
            selected.add(face.index)
    assert len(selected) == 635, "source tailgate topology changed"
    door = piece(bed, "TatraTailgate", selected)
    box = piece(bed, "TatraDumpBody", set(range(len(bed.data.polygons))) - selected)
    bind(door, tail_pivot, gate_point)
    bind(box, bed_pivot, point)
    bpy.data.objects.remove(bed, do_unlink=True)


def main(source, output):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=source)
    bpy.context.view_layer.update()
    fit = Matrix.Translation((0, 0, SCALE * GROUND_OFFSET)) @ Matrix.Scale(SCALE, 4)
    meshes = [obj for obj in bpy.context.scene.objects if obj.type == "MESH"]
    for obj in meshes:
        if obj.parent.name.startswith(("phone_", "pillow_", "flags_", "Flags_rod_")):
            bpy.data.objects.remove(obj, do_unlink=True)
            continue
        matrix = fit @ obj.matrix_world
        obj.parent = None
        obj.matrix_world = Matrix.Identity(4)
        obj.data.transform(matrix)
        obj.data.update()
    for obj in list(bpy.context.scene.objects):
        if obj.type != "MESH":
            bpy.data.objects.remove(obj, do_unlink=True)
    rig_wheels([bpy.data.objects[name] for name in ("Object_19", "Object_20", "Object_21")])
    rig_bed(bpy.data.objects["Object_27"])
    for name in ("Object_4", "Object_8", "Object_18", "Object_41", "Object_43", "Object_45"):
        thin(bpy.data.objects[name], 0.42)
    for image in bpy.data.images:
        w, h = image.size
        if max(w, h) > 1024:
            scale = 1024 / max(w, h)
            image.scale(round(w * scale), round(h * scale))
            image.pack()
    marker = pivot("Tatra815Credit", (0, 0, 0))
    for key, value in CREDIT.items():
        marker[key] = value
    Path(output).parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=output, export_format="GLB", export_apply=True, export_extras=True,
        export_draco_mesh_compression_enable=True, export_draco_position_quantization=14,
    )


if __name__ == "__main__":
    main(*sys.argv[sys.argv.index("--") + 1:])

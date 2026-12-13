#!/usr/bin/env python3
"""Prepare the privately supplied Loft Interior 13 Blender scene for Avensky.

Run in Blender 4.3 (commercial inputs and outputs stay outside the repository)::

  blender --background --factory-startup --disable-autoexec --python-exit-code 1 --python \
    scripts/assets/prepare_loft_interior13.py -- \
    --blend /private/Loft_interior13blender.blend --output /private/loft-export \
    --repo /path/to/Avensky

Only this recipe, measured collision/placement metadata, and content digests are
public. It does not publish, activate a registry entry, or modify the source file.
All geometry is baked from the supplied world transforms before changing units.
The small, explicit budgets below apply only to this known scene.
The --python-exit-code flag makes Blender return failure when this script raises.
"""
import argparse
import hashlib
import json
import math
from pathlib import Path
import re
import sys

import bpy
from mathutils import Matrix, Vector


FURNITURE = [
    ("sofa-a", "sofa", "Sofa", "sofa", ["sofa_2", "pillow3", "pillow2", "sofawoods"]),
    ("sofa-b", "sofa", "Sofa", "sofa_3", ["sofa_4", "pillow3_2", "pillow2_2", "sofawoods_2"]),
    ("armchair", "armchair", "Armchair", "armchair", ["armchair_2", "pillow", "armchair_woodleg"]),
    ("dining-table", "dining-table", "Dining table", "chair_table", ["table", "bowl2"]),
    ("coffee-table", "coffee-table", "Coffee table", "sitting_group", ["coffe_tablemarble", "coffe_tablelegs", "bowl"]),
    ("bookshelf", "bookshelf", "Bookshelf", "bookshelf", ["bookshelf_2", "handle"]),
    ("tv-console", "tv-console", "TV console", "tvunit", ["tvunit_metals", "tvunit_2", "tv_leg", "tv_logo", "tv", "tv_scene"]),
    ("cabinet", "cabinet", "Low cabinet", "wall_cabinet", ["wall_cabinet_2", "wall_cabinet_glass", "wall_cabinet_wood"]),
    ("kitchen-island", "kitchen-island", "Kitchen island", "kitchen_island", ["kitchen_island_marble", "kitchen_island_cabinets"]),
    ("kitchen-stools", "kitchen-stools", "Kitchen stool set", "seat_7", ["seatTorus", "seatlegs_metal", "seatlegs", "seatwood"]),
    ("refrigerator", "refrigerator", "Refrigerator", "refrigirator", ["refrigeratorhandle", "refrigerator"]),
    ("robot-lamp", "robot-lamp", "Robot floor lamp", "sad_robot_lamp", ["sad_robot_lamp_2", "sad_robot_lamplight"]),
    ("rug", "rug", "Lounge rug", "sitting_group", ["carpet"]),
]
for _i, _parent in enumerate(["chair", "chair_Instance", "chair_Instance_1", "chair_Instance_2", "chair_Instance_3", "chair_Instance_4"]):
    _suffix = "" if _i == 0 else "_" + str(_i + 1)
    FURNITURE.append(("dining-chair-" + str(_i + 1), "dining-chair", "Dining chair", _parent,
                      [name + _suffix for name in ["seatSweep", "seat", "legs", "cylinderlegs", "legsback"]]))

TRIANGLE_BUDGET = {
    "sad_robot_lamp_2": 20000, "sofa_2": 15000, "sofa_4": 15000,
    "roof_pipes": 16000, "spot_light": 10000, "vent_pipes40x40": 10000,
    "wallspot_lightmetal": 8000, "armchair_2": 9000, "mezzanine_pipes": 8000,
    "oven_metal": 4000, "window_frame": 10000, "kitchen_Faucet_sink": 4000,
    "seatlegs_metal": 4000, "seatTorus": 2000, "lamp_black": 4000,
    "lamp_metals": 3000, "table": 3000, "pillow": 2000, "kitchenhanger": 2000,
    "refrigerator": 3000, "lamp_lights": 2000, "bowl2": 800, "bowl": 800,
    "seatwood": 2000, "sad_robot_lamplight": 1000, "seatlegs": 1600,
    "fire_extinguisher": 1600, "refrigeratorhandle": 1500, "door_handle": 1500,
}
FAMILY_BUDGET = {"seatSweep": 2600, "legs": 2200, "legsback": 1800,
                 "seat": 1100, "pillow2": 4200, "pillow3": 2800, "sofawoods": 2200}
BOX_FACES = [(0, 2, 1), (0, 3, 2), (4, 5, 6), (4, 6, 7),
             (0, 1, 5), (0, 5, 4), (1, 2, 6), (1, 6, 5),
             (2, 3, 7), (2, 7, 6), (3, 0, 4), (3, 4, 7)]


def plain_vector(value):
    return [round(float(x), 6) for x in value]


def bounds(points):
    return ([min(p[i] for p in points) for i in range(3)],
            [max(p[i] for p in points) for i in range(3)])


def box_vertices(lo, hi):
    x, y, z = lo
    X, Y, Z = hi
    return [(x, y, z), (X, y, z), (X, Y, z), (x, Y, z),
            (x, y, Z), (X, y, Z), (X, Y, Z), (x, Y, Z)]


def connected_components(obj):
    mesh = obj.data
    parents = list(range(len(mesh.vertices)))

    def find(v):
        while parents[v] != v:
            parents[v] = parents[parents[v]]
            v = parents[v]
        return v

    for e in mesh.edges:
        a, b = map(find, e.vertices)
        parents[b] = a
    result = {}
    for v in mesh.vertices:
        result.setdefault(find(v.index), []).append(obj.matrix_world @ v.co)
    return list(result.values())


def count_triangles(obj):
    obj.data.calc_loop_triangles()
    return len(obj.data.loop_triangles)


def material_role(name):
    if name in {"floor", "mezzanine_floor"}:
        return "floor"
    if name == "roof_2":
        return "roof"
    if name in {"backwall", "frontwall", "leftwall", "rightwall_2", "rightwall_columns",
                "middlewall1", "middlewall2", "Door", "door_handle", "window_frame",
                "window_concrete", "window_glass", "stair_fences", "mezzanine_metalsblack"}:
        return "walls"
    return "details"


def patch_materials(output):
    """Keep authored color/UV mapping; drop invalid normals and costly spec maps."""
    texture_dir = output / "_textures"
    texture_dir.mkdir(parents=True, exist_ok=True)
    for mat in bpy.data.materials:
        if not mat.node_tree:
            continue
        principled = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if not principled:
            continue
        for key in ["Normal", "Specular IOR Level"]:
            for link in list(principled.inputs[key].links):
                mat.node_tree.links.remove(link)
        if mat.name == "glass":
            principled.inputs["Base Color"].default_value = (0.60, 0.74, 0.84, 1)
            principled.inputs["Alpha"].default_value = 0.16
            principled.inputs["Roughness"].default_value = 0.16
            mat.surface_render_method = "DITHERED"
        if mat.name == "blackglass":
            principled.inputs["Alpha"].default_value = 0.78
            principled.inputs["Roughness"].default_value = 0.23
            mat.surface_render_method = "DITHERED"
    # Save and reload resized files so the glTF exporter cannot reuse original
    # packed 8K bytes. Only base-color images remain connected to the shaders.
    replacement = {}
    for mat in bpy.data.materials:
        if not mat.node_tree:
            continue
        for node in list(mat.node_tree.nodes):
            if node.type != "TEX_IMAGE" or not node.image:
                continue
            if not any(link.to_socket.name == "Base Color" for link in node.outputs["Color"].links):
                mat.node_tree.nodes.remove(node)
                continue
            original = node.image
            key = original.name
            if key not in replacement:
                width, height = original.size
                if not width or not height:
                    raise RuntimeError("Missing image: " + key)
                factor = min(1, 2048 / width, 2048 / height)
                if factor < 1:
                    original.scale(round(width * factor), round(height * factor))
                path = texture_dir / (re.sub(r"[^a-zA-Z0-9_-]", "_", Path(key).stem) + ".jpg")
                original.filepath_raw = str(path)
                original.file_format = "JPEG"
                original.save()
                replacement[key] = bpy.data.images.load(str(path), check_existing=False)
            node.image = replacement[key]
    return [{"name": image.name, "width": image.size[0], "height": image.size[1]}
            for image in replacement.values()]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--blend", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--repo", type=Path, required=True)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    repo, output = args.repo.resolve(), args.output.resolve()
    if output.is_relative_to(repo) or args.blend.resolve().is_relative_to(repo):
        raise ValueError("Commercial source and output must remain outside the public repository")
    output.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.open_mainfile(filepath=str(args.blend.resolve()), load_ui=False, use_scripts=False)
    original = {o.name: o for o in bpy.context.scene.objects if o.type == "MESH"}
    original_world = {name: o.matrix_world.copy() for name, o in original.items()}
    original_triangles = sum(count_triangles(o) for o in original.values())
    world_points = {name: [o.matrix_world @ v.co for v in o.data.vertices] for name, o in original.items()}
    world_bounds = {name: bounds(points) for name, points in world_points.items()}
    floor_min, floor_max = world_bounds["floor"]
    center_x = (floor_min[0] + floor_max[0]) / 2
    center_y = (floor_min[1] + floor_max[1]) / 2
    floor_z = floor_max[2]

    def room(point):
        return Vector((point[0] - center_x, point[2] - floor_z, -(point[1] - center_y)))

    colliders = []

    def add_mesh(role, vertices, faces, target=None, transform=room):
        (colliders if target is None else target).append({"role": role,
            "vertices": [plain_vector(transform(v)) for v in vertices],
            "indices": [list(face) for face in faces]})

    def add_box(role, lo, hi, target=None, transform=room):
        add_mesh(role, box_vertices(lo, hi), BOX_FACES, target, transform)

    # Broad, flat structural pieces have exact measured boxes. Concave internal
    # partitions retain their small triangle meshes so door openings stay empty.
    for name, role in [("floor", "floor"), ("backwall", "walls"), ("leftwall", "walls"),
                       ("rightwall_2", "walls"), ("roof_2", "roof"), ("mezzanine_floor", "floor")]:
        add_box(role, *world_bounds[name])
    for name, role in [("middlewall1", "walls"), ("middlewall2", "walls"), ("mezzanine_metalsblack", "walls")]:
        mesh = original[name].data
        mesh.calc_loop_triangles()
        add_mesh(role, world_points[name], [tuple(t.vertices) for t in mesh.loop_triangles])
    for name in ["rightwall_columns", "base_cabinet", "corner_cabinet", "corner_cabinet2", "wall_cabinets", "kitchen_marble"]:
        for component in connected_components(original[name]):
            lo, hi = bounds(component)
            if min(hi[i] - lo[i] for i in range(3)) > 0.002:
                add_box("walls", lo, hi)
    # Existing internal doors are static in this pilot. Their leaves are thin
    # collision slabs; the authored frames remain visible and in the partitions.
    for lo, hi in [((-3.272, -11.074, .208), (-2.434, -11.048, 2.225)),
                   ((-3.272, -11.074, 3.508), (-2.434, -11.048, 5.525)),
                   ((-1.106, -13.078, 3.508), (-1.080, -12.240, 5.525))]:
        add_box("walls", lo, hi)
    stair_components = connected_components(original["stair_fences"])
    treads = []
    for points in stair_components:
        lo, hi = bounds(points)
        size = [hi[i] - lo[i] for i in range(3)]
        if 1.02 < size[0] < 1.06 and .24 < size[1] < .26 and .04 < size[2] < .06:
            treads.append((lo, hi))
    if len(treads) != 18:
        raise RuntimeError("Expected exactly 18 measured stair treads")
    treads.sort(key=lambda pair: pair[1][2])
    for lo, hi in treads:
        add_box("floor", lo, hi)
    # Rapier's current native walker has no autostep. A narrow hidden walk ramp
    # covers the visible tread tops, with the same measured slope and corridor.
    first, last = treads[0], treads[-1]
    rise = treads[1][1][2] - first[1][2]
    run = first[1][1] - treads[1][1][1]
    gradient = rise / run
    lower_y = first[1][1] + (first[1][2] - floor_z) / gradient
    deck_z = world_bounds["mezzanine_floor"][1][2]
    ramp_end_y = lower_y - (deck_z - floor_z) / gradient
    x0, x1 = first[0][0], first[1][0]
    ramp = [(x0, ramp_end_y, deck_z - .02), (x1, ramp_end_y, deck_z - .02),
            (x1, lower_y, floor_z - .02), (x0, lower_y, floor_z - .02),
            (x0, ramp_end_y, deck_z), (x1, ramp_end_y, deck_z),
            (x1, lower_y, floor_z), (x0, lower_y, floor_z)]
    ramp_collider_index = len(colliders)
    add_mesh("floor", ramp, BOX_FACES)
    landing_y = world_bounds["mezzanine_floor"][1][1]
    landing_collider_index = len(colliders)
    add_box("floor", (x0, landing_y, deck_z - .05), (x1, ramp_end_y, deck_z))
    # Solid rail infill follows the visible handrail envelope and leaves the
    # stair entrance open. It prevents falling through decorative thin rods.
    for xa, xb in [(-3.853, -3.790), (-2.793, -2.730)]:
        rail = [(xa, -7.494, 3.49), (xb, -7.494, 3.49), (xb, -2.35, .209), (xa, -2.35, .209),
                (xa, -7.494, 4.376), (xb, -7.494, 4.376), (xb, -2.35, 1.138), (xa, -2.35, 1.138)]
        add_mesh("walls", rail, BOX_FACES)
    add_box("walls", (-2.730, -7.500, 3.50), (4.678, -7.430, 4.376))
    add_box("walls", (4.610, -14.287, 3.50), (4.678, -7.494, 4.376))

    # Cut a measured 1.2 x 2.3 m entrance through the previously solid front wall.
    front_min, front_max = world_bounds["frontwall"]
    entry_width, entry_height = 1.2, 2.3
    for lo, hi in [((front_min[0], front_min[1], front_min[2]), (center_x - .6, front_max[1], front_max[2])),
                   ((center_x + .6, front_min[1], front_min[2]), (front_max[0], front_max[1], front_max[2])),
                   ((center_x - .6, front_min[1], floor_z + entry_height), (center_x + .6, front_max[1], front_max[2]))]:
        add_box("walls", lo, hi)

    definitions, placements, source_groups = {}, [], []
    furniture_names = set()
    for instance, asset, label, parent, names in FURNITURE:
        furniture_names.update(names)
        basis = bpy.data.objects[parent].matrix_world
        yaw = math.atan2(basis[1][0], basis[0][0])
        inverse = Matrix.Rotation(-yaw, 3, "Z")
        local_points = [inverse @ p for name in names for p in world_points[name]]
        lo, hi = bounds(local_points)
        center = Vector(((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]))
        world_anchor = Matrix.Rotation(yaw, 3, "Z") @ center
        definitions.setdefault(asset, {"label": label, "names": names, "yaw": yaw,
                                      "center": center, "world_anchor": world_anchor})
        placements.append({"id": "loft13-" + instance, "asset": "loft13-" + asset,
                           "position": plain_vector(room(world_anchor)), "yaw": round(math.degrees(yaw), 6)})
        source_groups.append({"instance": instance, "asset": asset, "objects": names,
                              "source_anchor_z_up": plain_vector(world_anchor), "yaw": yaw})
    definitions = {"shell": {"label": "Loft Interior 13 shell", "names": sorted(set(original) - furniture_names),
                              "yaw": 0, "center": Vector((center_x, center_y, floor_z)),
                              "world_anchor": Vector((center_x, center_y, floor_z))}, **definitions}
    placements.insert(0, {"id": "loft13-shell", "asset": "loft13-shell", "position": [0, 0, 0], "yaw": 0})
    image_report = patch_materials(output)
    assets, manifest, export_metrics = [], [], []
    for name, definition in definitions.items():
        clones = []
        inverse = Matrix.Rotation(-definition["yaw"], 3, "Z")
        center = definition["center"]
        for object_name in definition["names"]:
            src = original[object_name]
            mesh = src.data.copy()
            obj = bpy.data.objects.new(object_name + "__export", mesh)
            bpy.context.scene.collection.objects.link(obj)
            for vertex, world in zip(mesh.vertices, world_points[object_name]):
                vertex.co = inverse @ world - center
            obj["avenskyRole"] = material_role(object_name) if name == "shell" else "details"
            obj["sourceObject"] = object_name
            bpy.context.view_layer.objects.active = obj
            obj.select_set(True)
            if object_name == "frontwall":
                bpy.ops.mesh.primitive_cube_add(size=1, location=(0, (front_min[1] + front_max[1]) / 2 - center_y, entry_height / 2 - .01))
                cutter = bpy.context.object
                cutter.dimensions = (entry_width, front_max[1] - front_min[1] + .4, entry_height + .02)
                bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
                bpy.context.view_layer.objects.active = obj
                mod = obj.modifiers.new("Loft walk-in opening", "BOOLEAN")
                mod.operation = "DIFFERENCE"
                mod.solver = "EXACT"
                mod.object = cutter
                bpy.ops.object.modifier_apply(modifier=mod.name)
                bpy.data.objects.remove(cutter, do_unlink=True)
            family = re.sub(r"_\d+$", "", object_name)
            target = TRIANGLE_BUDGET.get(object_name, FAMILY_BUDGET.get(family))
            before = count_triangles(obj)
            if target and before > target:
                modifier = obj.modifiers.new("Loft pilot triangle budget", "DECIMATE")
                modifier.decimate_type = "COLLAPSE"
                modifier.ratio = target / before
                modifier.use_collapse_triangulate = True
                bpy.ops.object.modifier_apply(modifier=modifier.name)
            clones.append(obj)
        bpy.ops.object.select_all(action="DESELECT")
        for obj in clones:
            obj.select_set(True)
        path = output / ("loft13-" + name + ".glb")
        bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB", use_selection=True,
                                  export_yup=True, export_extras=True, export_materials="EXPORT",
                                  export_cameras=False, export_lights=False, export_animations=False,
                                  export_image_format="AUTO", export_texcoords=True,
                                  export_normals=True, export_tangents=False)
        local_points = [Vector((v.co.x, v.co.z, -v.co.y)) for obj in clones for v in obj.data.vertices]
        lo, hi = bounds(local_points)
        shapes = colliders if name == "shell" else []
        # Furniture uses a modest local body box. The rug remains decorative;
        # thin ornamentation, handles, and lamps do not get dozens of colliders.
        if name != "shell" and name != "rug":
            collision_lo, collision_hi = list(lo), list(hi)
            if name in {"dining-table", "coffee-table"}:
                collision_hi[1] = min(collision_hi[1], .79 if name == "dining-table" else .34)
            add_box("walls", collision_lo, collision_hi, shapes, lambda p: p)
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        url = "/models/interiors/loft13/" + path.name
        assets.append({"id": "loft13-" + name, "label": definition["label"],
                       "category": "prefabs" if name == "shell" else "props", "collection": "Loft Interior 13",
                       **({"collision_kind": "authored-proxy"} if name not in {"shell", "rug"} else {}),
                       "source": "Owner-supplied Loft_interior13blender.blend", "solid": bool(shapes),
                       "description": "Measured loft pilot; private purchased render asset installed separately.",
                       "source_scale": 1, "origin": [0, 0, 0],
                       # The shared layout schema permits dimensions >= 2 cm.
                       # Actual bounds/mesh thickness remain unchanged for rugs.
                       "size": plain_vector([max(.02, hi[i] - lo[i]) for i in range(3)]),
                       "bounds": {"min": plain_vector(lo), "max": plain_vector(hi)},
                       "lods": [{"lod": 0, "url": url, "sha256": digest}], "colliders": shapes})
        manifest.append({"url": url, "sha256": digest, "size": path.stat().st_size})
        export_metrics.append({"id": "loft13-" + name, "triangles": sum(count_triangles(obj) for obj in clones),
                               "mesh_count": len(clones), "bytes": path.stat().st_size})
        print("LOFT_EXPORT", json.dumps(export_metrics[-1]), flush=True)
        for obj in clones:
            bpy.data.objects.remove(obj, do_unlink=True)
    catalog = {"format": "avenlab-placement-catalog", "version": 1, "assets": assets}
    shell = assets[0]
    layout = {"format": "avensky-loft-interior-layout", "version": 1,
              "placements": placements, "bounds": shell["bounds"], "spawn": [0, .05, -10.4],
              "entry": {"center": [0, 0, round(-(sum([front_min[1], front_max[1]]) / 2 - center_y), 6)],
                        "width": entry_width, "height": entry_height, "open": True},
              "stairs": {"treadCount": 18, "width": round(x1 - x0, 6), "rise": round(rise, 6),
                         "run": round(run, 6), "deckHeight": round(deck_z - floor_z, 6),
                         "rampColliderIndex": ramp_collider_index, "landingColliderIndex": landing_collider_index,
                         "rampStart": plain_vector(room(((x0 + x1) / 2, lower_y, floor_z))),
                         "rampEnd": plain_vector(room(((x0 + x1) / 2, ramp_end_y, deck_z))),
                         "landing": plain_vector(room(((x0 + x1) / 2, landing_y - .2, deck_z)))}}
    reports = [(repo / "avenlab-server/src/assets/models/loft-interior-13.json", catalog),
               (repo / "frontend/src/worldBuilder/generation/loftInterior13Layout.json", layout),
               (repo / "frontend/scripts/staging-loft-interior-13.json", manifest)]
    for path, value in reports:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(value, indent=2) + "\n")
    by_id = {entry["id"]: entry for entry in export_metrics}
    report = {"source": args.blend.name, "source_blend_sha256": hashlib.sha256(args.blend.read_bytes()).hexdigest(),
              "blender": bpy.app.version_string, "source_triangles": original_triangles,
              "rendered_triangles": sum(by_id[p["asset"]]["triangles"] for p in placements),
              "unique_asset_count": len(assets), "placement_count": len(placements),
              "normalization_z_up": {"center_x": center_x, "center_y": center_y, "ground_z": floor_z},
              "textures": image_report, "exports": export_metrics, "groups": source_groups,
              "material_notes": ["Authored color maps and Mapping transforms retained.",
                                 "Invalid grayscale-as-normal inputs omitted; no fabricated normal detail.",
                                 "Legacy specular images omitted in favor of authored scalar roughness.",
                                 "Window glass repaired from invisible black alpha-zero to mild transparent blue-grey."],
              "collision_notes": ["Measured 18 treads plus narrow walk ramp for native non-autostep capsule.",
                                  "Concave interior partitions retain openings; no room-size solid hull.",
                                  "Front exterior wall opened 1.2 x 2.3 m in both render and collision.",
                                  "Internal doors remain static; no interactive-door claim."]}
    (output / "export-report.json").write_text(json.dumps(report, indent=2) + "\n")
    (output / "staging-loft-interior-13.json").write_text(json.dumps(manifest, indent=2) + "\n")
    (output / "loftInterior13Layout.json").write_text(json.dumps(layout, indent=2) + "\n")
    (output / "loft-interior-13.json").write_text(json.dumps(catalog, indent=2) + "\n")
    print("LOFT_COMPLETE", json.dumps({k: report[k] for k in ["source_triangles", "rendered_triangles", "unique_asset_count", "placement_count"]}), flush=True)


if __name__ == "__main__":
    main()

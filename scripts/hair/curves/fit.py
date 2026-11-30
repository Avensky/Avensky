"""Fit evaluated Blender curves to Face4 and export private, rigged pilot meshes.

Use the Blender version in the recipe with auto-execution disabled.
All scene coordinates and tolerances are in metres, Z up and -Y forward.
"""

import argparse
import hashlib
import json
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, str(Path(__file__).resolve().parent))
from strand_color import bake_strand_table, vertex_colors


def surface(obj, polygons):
    points = [obj.matrix_world @ vertex.co for vertex in obj.data.vertices]
    return BVHTree.FromPolygons(points, [list(face.vertices) for face in polygons])


def open_groom(source, recipe):
    controls = recipe.get("node_controls")
    if not controls:
        bpy.ops.wm.open_mainfile(filepath=str(source), use_scripts=False)
        return
    # Apply the release's curve evaluation budget before Blender expands the groom.
    bpy.ops.wm.read_factory_settings(use_empty=True)
    names = {recipe["scalp"], *recipe["sections"], *recipe.get("accessories", [])}
    with bpy.data.libraries.load(str(source), link=False) as (available, selected):
        selected.objects = [name for name in available.objects if name.strip() in names]
    for obj in selected.objects:
        control = controls.get(obj.name.strip())
        if control:
            modifier = next(
                m
                for m in obj.modifiers
                if m.type == "NODES" and m.node_group.name == control["group"]
            )
            for socket, value in control["inputs"].items():
                if socket not in modifier:
                    raise ValueError(f"Missing geometry input {socket} on {obj.name}")
                modifier[socket] = value
        bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.update()


def source_sections(source, recipe):
    open_groom(source, recipe)
    scalp = bpy.data.objects[recipe["scalp"]]
    donor = surface(scalp, scalp.data.polygons)
    deps = bpy.context.evaluated_depsgraph_get()
    parts = {}
    for obj in bpy.context.scene.objects:
        if obj.type != "CURVES" or obj.hide_render:
            continue
        key = obj.name.strip()
        section = recipe["sections"][key]
        if obj.data.surface != scalp and not (
            obj.data.surface is None and key in recipe.get("free_sections", [])
        ):
            raise ValueError(f"Unexpected attachment surface on {key}")
        evaluated = obj.evaluated_get(deps)
        curves = evaluated.data
        coords = np.empty(3 * len(curves.points), dtype=np.float32)
        curves.attributes["position"].data.foreach_get("vector", coords)
        matrix = np.array(evaluated.matrix_world)
        world = coords.reshape(-1, 3) @ matrix[:3, :3].T + matrix[:3, 3]
        starts = [curve.first_point_index for curve in curves.curves]
        parts[key] = (
            section,
            world,
            np.array([*starts, len(world)]),
            len(obj.data.curves),
        )
    if parts.keys() != recipe["sections"].keys():
        raise ValueError("Recipe and visible source curve sections differ")
    accessories = []
    for name in recipe.get("accessories", []):
        obj = bpy.data.objects[name].evaluated_get(deps)
        data = obj.data
        data.calc_loop_triangles()
        vertices = np.array([obj.matrix_world @ v.co for v in data.vertices])
        faces = [list(tri.vertices) for tri in data.loop_triangles]
        nodes = obj.material_slots[0].material.node_tree.nodes
        source_socket = recipe.get("accessory_swatch", {}).get(name)
        if source_socket:
            node, io, socket = source_socket
            tint = getattr(nodes[node], io)[socket]
        else:
            shader = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
            tint = shader.inputs["Base Color"]
        if tint.is_linked and not tint.is_output:
            raise ValueError(f"Bake the accessory texture for {name} before export")
        accessories.append((name, vertices, faces, tuple(tint.default_value)))
    mat = next(m for m in bpy.data.materials if m.name.strip() == recipe["material"])
    output = next(
        n
        for n in mat.node_tree.nodes
        if n.type == "OUTPUT_MATERIAL"
        and n.target == recipe.get("material_output", "CYCLES")
    )
    hair = output.inputs["Surface"].links[0].from_node
    if hair.type == "GROUP":
        return (
            parts,
            donor,
            bake_strand_table(output.inputs["Surface"].links[0]),
            accessories,
        )
    if hair.type == "BSDF_PRINCIPLED" and not hair.inputs["Base Color"].is_linked:
        return (
            parts,
            donor,
            np.array(hair.inputs["Base Color"].default_value[:3]),
            accessories,
        )
    if (
        hair.type != "BSDF_HAIR_PRINCIPLED"
        or hair.inputs["Color"].is_linked
        or hair.parametrization != "COLOR"
    ):
        raise ValueError(
            "This pilot needs a direct, constant hair color. Bake this source shader separately."
        )
    return parts, donor, np.array(hair.inputs["Color"].default_value[:3]), accessories


def load_wearer(args, recipe):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=str(args.face), use_anim=False)
    original = bpy.data.objects["Face4"]

    # Use skin triangles only. Exclude facial features and the low lateral ear
    # shells before asking for near-root correspondences on the skull.
    def skull_face(p):
        x, y, z = original.matrix_world @ p.center
        return p.material_index == original.material_slots.find("Face") and (
            z > 1.585 or (y > -0.038 and z > 1.505 and abs(x) < 0.067)
        )

    target = surface(original, (p for p in original.data.polygons if skull_face(p)))
    scalp_skin = (
        surface(
            original,
            (
                p
                for p in original.data.polygons
                if p.material_index == original.material_slots.find("Face")
            ),
        )
        if "underlayer" in recipe
        else None
    )
    source_bounds = np.array(
        [original.matrix_world @ v.co for v in original.data.vertices]
    )
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(args.rig))
    face = bpy.data.objects["HEAD_FACE4"]
    shipped = np.array([face.matrix_world @ v.co for v in face.data.vertices])
    for reduce in (np.min, np.max):
        if not np.allclose(
            reduce(shipped, axis=0), reduce(source_bounds, axis=0), atol=0.0005
        ):
            raise ValueError("Face4 differs from the shipped neutral rig")
    rig = next(o for o in bpy.context.scene.objects if o.type == "ARMATURE")
    if len(rig.data.bones) != 88 or "head" not in rig.data.bones:
        raise ValueError("Expected Vesper's neutral 88-joint skeleton")
    texture = bpy.data.images.load(str(args.base_color))
    if min(texture.size) < 1024:
        raise ValueError("Expected original high-resolution Face BaseColor")
    for slot in face.material_slots:
        if slot.name == "MAT_SkinFace":
            shader = next(
                n for n in slot.material.node_tree.nodes if n.type == "BSDF_PRINCIPLED"
            )
            shader.inputs["Base Color"].links[0].from_node.image = texture
    # Keep the torso shell separate from the scalp. Shoulders support loose
    # lengths while the source part and fringe keep their authored curve.
    shells = [
        surface(obj, obj.data.polygons)
        for obj in bpy.context.scene.objects
        if obj.type == "MESH"
        and obj.name.startswith(("BODY_", "CLOTH_TOP_", "CLOTH_ARMS_"))
    ]
    support = recipe.get("shoulder_contact")
    if support:
        shells = []
        for file, name in (
            (args.body, support["body_mesh"]),
            (args.top, support["top_mesh"]),
        ):
            if not file:
                raise ValueError(f"Supply the wardrobe collision mesh {name}")
            bpy.ops.import_scene.gltf(filepath=str(file))
            # Imported objects may be suffixed if an earlier scene already used the name.
            obj = next(
                o
                for o in bpy.context.selected_objects
                if o.type == "MESH" and o.name.split(".")[0] == name
            )
            shells.append(surface(obj, obj.data.polygons))
    return target, rig, shells, scalp_skin


def fit_strand(points, donor, target, recipe, attached=True):
    scale = recipe["source_scale"]
    offset = np.array(recipe["vesper_crown"]) - scale * np.array(recipe["source_crown"])
    mapped = points * scale + offset
    along = np.r_[0.0, np.cumsum(np.linalg.norm(np.diff(mapped, axis=0), axis=1))]
    if not attached:
        return mapped, along, None, None
    ref, _, _, gap = donor.find_nearest(Vector(points[0]))
    delta = np.zeros(3)
    before = after = None
    if gap <= 0.018:
        origin = scale * np.array(ref) + offset
        match, _, _, before = target.find_nearest(Vector(origin))
        delta = np.array(match) - origin
        delta *= min(1.0, recipe["root_limit_m"] / max(before, 1e-9))
        after = float(np.linalg.norm(np.array(match) - origin - delta))
        t = np.clip(along / recipe["falloff_m"], 0, 1)
        mapped += (1 - t * t * (3 - 2 * t))[:, None] * delta
    return mapped, along, before, after


def settle_on_outfit(points, shells, width):
    deltas = np.zeros(len(points))
    # Keep each lock on its authored shoulder. A radial push can fan a back
    # lock sideways across a puff sleeve. Sample front/back depth at fixed X.
    signs = np.where(points[:, 1] >= -0.014, 1.0, -1.0)
    for i, point in enumerate(points):
        if point[2] > 1.49:
            continue
        direction = Vector((0.0, signs[i], 0.0))
        outside = Vector((point[0], -0.014, point[2])) + 0.58 * direction
        depth = (outside - Vector(point)).dot(direction)
        hits = [shell.ray_cast(outside, -direction, 0.58)[3] for shell in shells]
        for hit in hits:
            if hit is not None:
                deltas[i] = max(deltas[i], depth - hit + width + 0.002)
    # Bridge neckline folds without making a sharp corner in the wave.
    span = 0.85 * np.linalg.norm(np.diff(points, axis=0), axis=1)
    for i in range(1, len(points)):
        deltas[i] = max(deltas[i], deltas[i - 1] - span[i - 1])
    for i in range(len(points) - 2, -1, -1):
        deltas[i] = max(deltas[i], deltas[i + 1] - span[i])
    points[:, 1] += signs * deltas


def settle_over_shoulder(points, shells, radius, support):
    # Rotate the contact direction continuously over the shoulder crest. Opposing
    # depth projections at the same X/Z slice put neighbouring samples on opposite sides.
    center_y, center_z = support["pivot_yz_m"]
    direction = np.zeros_like(points)
    direction[:, 1] = points[:, 1] - center_y
    direction[:, 2] = np.maximum(points[:, 2] - center_z, support["crest_rounding_m"])
    direction /= np.maximum(np.linalg.norm(direction, axis=1, keepdims=True), 1e-9)
    distance = np.zeros(len(points))
    for i, (point, outward) in enumerate(zip(points, direction)):
        if point[2] > support["ceiling_m"]:
            continue
        normal = Vector(outward)
        origin = Vector(point) + 0.55 * normal
        for shell in shells:
            hit, face_normal, _, depth = shell.ray_cast(origin, -normal, 0.70)
            if hit is None or face_normal.dot(normal) <= 0.08:
                continue
            # Expand along the ray enough to retain normal clearance even on a slope.
            margin = (radius + support["clearance_m"]) / max(
                face_normal.dot(normal), 0.22
            )
            distance[i] = max(distance[i], 0.55 - depth + margin)
    # Spread support along arc length so a garment seam cannot introduce a kink.
    span = 0.60 * np.linalg.norm(np.diff(points, axis=0), axis=1)
    for i in range(1, len(points)):
        distance[i] = max(distance[i], distance[i - 1] - span[i - 1])
    for i in range(len(points) - 2, -1, -1):
        distance[i] = max(distance[i], distance[i + 1] - span[i])
    points += direction * distance[:, None]
    if support.get("body_clearance_m"):
        # Concave neck and back folds can sit between successive shoulder rays.
        # Correct only the part of a lock within the skin's clearance envelope.
        for i, point in enumerate(points):
            if point[2] > support["ceiling_m"]:
                continue
            match, normal, _, gap = shells[0].find_nearest(Vector(point))
            if gap > 0.032:
                continue
            signed = (Vector(point) - match).dot(normal)
            margin = radius + support["body_clearance_m"]
            if signed < margin:
                points[i] += np.asarray(normal) * (margin - signed)


def drape_loose_lock(points, shells, radius, support):
    """Keep a cascading lock on one side of the shoulder without lifting its crest."""
    settings = support["downward_tail"]
    top = settings["start_m"]
    below = points[:, 2] < settings["shoulder_m"]
    if not below.any():
        settle_over_shoulder(points, shells, radius, support)
        return
    # Use the authored lower curl to choose the chest or back once for the whole lock.
    sign = 1 if np.median(points[below, 1]) >= support["pivot_yz_m"][0] else -1
    normal = Vector((0, sign, 0))
    displacement = np.zeros(len(points))
    for i, (x, y, z) in enumerate(points):
        if z >= top:
            continue
        for shell in shells:
            origin = Vector((x, sign * 0.60, z))
            hit, face_normal, _, _ = shell.ray_cast(origin, -normal, 0.76)
            if hit is None or face_normal.dot(normal) <= 0:
                continue
            margin = (radius + support["clearance_m"]) / max(0.25, face_normal.dot(normal))
            displacement[i] = max(displacement[i], sign * (hit.y - y) + margin)
    # Spread the depth correction primarily over vertical travel. Individual short
    # segments then follow the torso instead of collecting into a flat shoulder shelf.
    step = np.abs(np.diff(points[:, 2])) * settings["depth_per_drop"]
    for i in range(1, len(points)):
        displacement[i] = max(displacement[i], displacement[i - 1] - step[i - 1])
    for i in range(len(points) - 2, -1, -1):
        displacement[i] = max(displacement[i], displacement[i + 1] - step[i])
    blend = np.clip((top - points[:, 2]) / settings["blend_m"], 0, 1)
    points[:, 1] += sign * displacement * blend**2 * (3 - 2 * blend)


def simplify(points, lengths, tolerance):
    keep = {0, len(points) - 1}
    spans = [(0, len(points) - 1)]
    while spans:
        lo, hi = spans.pop()
        if hi - lo < 2:
            continue
        line = points[hi] - points[lo]
        segment = points[lo + 1 : hi] - points[lo]
        f = np.clip(segment @ line / max(line @ line, 1e-12), 0, 1)
        distances = np.linalg.norm(segment - f[:, None] * line, axis=1)
        peak = int(np.argmax(distances))
        if distances[peak] <= tolerance:
            if lengths[hi] - lengths[lo] <= 0.045:
                continue
            mid = (hi + lo) // 2
        else:
            mid = lo + 1 + peak
        keep.add(mid)
        spans.extend(((lo, mid), (mid, hi)))
    return sorted(keep)


def tube(
    points, along, step, radius, shells, drape=None, support=None,
    taper_power=3, tip_radius_fraction=0.04, rear_fall=None,
):
    length = along[-1]
    if length < 0.0003:
        return
    # Sample by arc length. Keep tighter sampling for short curls.
    count = max(4, int(np.ceil(length / step)) + 1)
    dist = np.linspace(0.0, length, count)
    p = np.stack([np.interp(dist, along, axis) for axis in points.T], axis=1)
    if drape:
        # Carry the crossing lock over one shoulder with a continuous offset.
        # Fade back into the authored centerline at the free ends.
        high, low = drape["heights_m"]
        onset, release = drape["fade_m"]
        start = np.clip((high - p[:, 2]) / onset, 0, 1)
        end = np.clip((p[:, 2] - low) / release, 0, 1)
        weight = (start**2 * (3 - 2 * start)) * (end**2 * (3 - 2 * end))
        p[:, :2] += weight[:, None] * np.asarray(drape["offset_xy_m"])
    if rear_fall:
        top, fade = rear_fall["fade_z_m"]
        weight = np.clip((top - p[:, 2]) / fade, 0, 1)
        excess = np.maximum(p[:, 1] - rear_fall["depth_m"], 0)
        # Curve the loose locks toward the back before testing body clearance.
        # The rounded start keeps individual curls as they enter the rear silhouette.
        bend = excess**2 / (excess + 0.018)
        p[:, 1] -= rear_fall["strength"] * bend * weight**2 * (3 - 2 * weight)
    if support and support.get("downward_tail"):
        drape_loose_lock(p, shells, radius, support)
    elif support:
        settle_over_shoulder(p, shells, radius, support)
    elif not drape:
        settle_on_outfit(p, shells, radius)
    keep = simplify(p, dist, radius * 0.44)
    p, dist = p[keep], dist[keep]
    tangent = np.gradient(p, axis=0)
    tangent /= np.maximum(np.linalg.norm(tangent, axis=1, keepdims=True), 1e-10)
    # Three sides retain volume from either profile without transparent card sorting.
    axis = np.eye(3)[np.argmin(np.abs(tangent[0]))]
    right = np.zeros_like(p)
    for i, direction in enumerate(tangent):
        axis = axis - direction * np.dot(axis, direction)
        axis /= max(np.linalg.norm(axis), 1e-10)
        right[i] = axis
    up = np.cross(tangent, right)
    t = dist / length
    width = (
        radius
        * (0.90 + 0.10 * np.sin(t * np.pi))
        * (1 - (1 - tip_radius_fraction) * t**taper_power)
        * np.minimum(1, 0.55 + 4 * t)
    )
    angles = np.arange(3) * (2 * np.pi / 3)
    cross = (
        right[:, None, :] * np.cos(angles)[None, :, None]
        + up[:, None, :] * np.sin(angles)[None, :, None]
    )
    return (p[:, None, :] + width[:, None, None] * cross).reshape(-1, 3), np.repeat(
        t, 3
    )


def attach_accessory(source, rig, recipe):
    name, vertices, faces, color = source
    scale = recipe["source_scale"]
    offset = np.array(recipe["vesper_crown"]) - scale * np.array(recipe["source_crown"])
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata((vertices * scale + offset).tolist(), [], faces)
    mesh.validate()
    mesh.polygons.foreach_set("use_smooth", np.ones(len(mesh.polygons), dtype=bool))
    material = bpy.data.materials.new(name)
    # Blender 5's glTF exporter reads the surface node, not the viewport swatch.
    material.use_nodes = True
    surface = material.node_tree.nodes.get("Principled BSDF")
    surface.inputs["Base Color"].default_value = color
    mesh.materials.append(material)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.parent = rig
    obj.matrix_parent_inverse = rig.matrix_world.inverted()
    obj.modifiers.new("Vesper bind", "ARMATURE").object = rig
    obj.vertex_groups.new(name="head").add(list(range(len(vertices))), 1, "REPLACE")
    obj.select_set(True)
    return obj


def group_gltf_parts(path, label, names, accessories):
    # Blender puts each skinned object directly beneath the armature. The
    # runtime binds the entire named cut, so group just its sibling meshes.
    import struct

    raw = path.read_bytes()
    length = struct.unpack_from("<I", raw, 12)[0]
    doc = json.loads(raw[20 : 20 + length])
    for name, _, _, expected in accessories:
        material = next(mat for mat in doc["materials"] if mat["name"] == name)
        color = material.get("pbrMetallicRoughness", {}).get(
            "baseColorFactor", [1, 1, 1, 1]
        )
        if not np.allclose(color, expected, atol=1e-6):
            raise ValueError(f"{name} lost its source color in {path.name}")
    parts = [
        i for i, n in enumerate(doc["nodes"]) if n.get("name") in names and "skin" in n
    ]
    if len(parts) != len(names):
        raise ValueError("Incomplete skinned accessory export")
    parent = next(n for n in doc["nodes"] if set(parts).issubset(n.get("children", [])))
    parent["children"] = [i for i in parent["children"] if i not in parts] + [
        len(doc["nodes"])
    ]
    doc["nodes"].append({"name": label, "children": parts})
    payload = json.dumps(doc, separators=(",", ":")).encode()
    payload += b" " * (-len(payload) % 4)
    tail = raw[20 + length :]
    path.write_bytes(
        struct.pack(
            "<4sIIII",
            b"glTF",
            2,
            20 + len(payload) + len(tail),
            len(payload),
            0x4E4F534A,
        )
        + payload
        + tail
    )


def tube_faces(count, offset, cap_tip=False):
    rings = offset + np.arange(0, count - 3, 3)[:, None]
    sides = np.arange(3)
    a = rings + sides
    b = rings + (sides + 1) % 3
    walls = (
        np.stack((a, b, b + 3), axis=-1).reshape(-1, 3),
        np.stack((a, b + 3, a + 3), axis=-1).reshape(-1, 3),
    )
    if cap_tip:
        # Close the cut end in the direction of the transported tangent.
        return (*walls, np.arange(offset + count - 3, offset + count)[None, :])
    return walls


def skin_ray(skin, center, azimuth, polar):
    d = np.array(
        [
            np.sin(azimuth) * np.sin(polar),
            -np.cos(azimuth) * np.sin(polar),
            np.cos(polar),
        ]
    )
    hit, normal, _, _ = skin.ray_cast(Vector(center + 0.20 * d), Vector(-d), 0.20)
    return hit, normal


def hairline_angle(skin, center, azimuth, outline, jitter=0):
    degree = abs((np.degrees(azimuth) + 180) % 360 - 180)
    height = np.interp(degree, outline[:, 0], outline[:, 1]) + jitter
    radial = np.array([np.sin(azimuth), -np.cos(azimuth), 0.0])
    edge_center = np.array([*center[:2], height])
    hit, _, _, _ = skin.ray_cast(
        Vector(edge_center + radial * 0.20), Vector(-radial), 0.20
    )
    if hit is None:
        raise ValueError("Hairline missed the wearer's skin")
    edge = np.asarray(hit) - center
    return np.arctan2(np.linalg.norm(edge[:2]), edge[2])


def scalp_underlayer(skin, color, settings):
    """Sample Face4 along the hairline and lay a fine, tinted base below the guides."""
    center = np.array([0.0001, -0.018, 1.568])
    columns, rows = 128, 18
    verts, faces, tags, colors = [], [], [], []
    outline = np.asarray(settings["hairline_deg_z_m"])
    for col in range(columns):
        azimuth = 2 * np.pi * (col + 0.5) / columns
        degree = abs((np.degrees(azimuth) + 180) % 360 - 180)
        stop = hairline_angle(skin, center, azimuth, outline)
        for row in range(rows):
            t = (row + 1) / rows
            theta = t * stop
            # Sweep the underlayer pigment in the same direction as the combed roots.
            phi = azimuth + settings["sweep_rad"] * (1 - t)
            hit, normal = skin_ray(skin, center, phi, theta)
            if hit is None:
                raise ValueError("Scalp underlayer missed the wearer's skin")
            verts.append(np.asarray(hit) + np.asarray(normal) * 0.0009)
            section = 6 if degree > 108 else 2 if np.sin(azimuth) < 0 else 3
            tags.append([0.08 + 0.22 * t, 0.5, section])
            pigment = vertex_colors(color, np.array([0.20 + 0.25 * t]), 0.47)[0]
            pigment[:3] *= (
                0.81 + 0.07 * np.sin(azimuth * 42) + 0.04 * np.cos(azimuth * 61)
            )
            colors.append(pigment)
        nxt = ((col + 1) % columns) * rows
        for row in range(rows - 1):
            a, b = col * rows + row, nxt + row
            faces.extend([(a, a + 1, b), (a + 1, b + 1, b)])
    pole = len(verts)
    hit, normal, _, _ = skin.ray_cast(
        Vector((center[0], center[1], 1.72)), Vector((0, 0, -1)), 0.2
    )
    verts.append(np.asarray(hit) + np.asarray(normal) * 0.0009)
    tags.append(tags[0])
    colors.append(colors[0])
    faces.extend(
        (pole, col * rows, ((col + 1) % columns) * rows) for col in range(columns)
    )
    # Add individually tapered, combed roots over the front and temple hairline.
    # Their ends pass beneath the source guides. They remain when the optional
    # fringe or crown braid is hidden and share the adjacent side's dye controls.
    rng = np.random.default_rng(7021)
    roots = settings["hairline_strands"]
    for index in range(roots):
        phi = np.radians(-108 + (index + rng.uniform()) * 216 / roots)
        theta = hairline_angle(skin, center, phi, outline, rng.uniform(-0.0012, 0.0014))
        side = 1 if phi >= 0 else -1
        t = np.linspace(0, 1, 11)
        # Wave roots turn away from the part; ponytail roots sweep toward the tie.
        az = phi + side * settings["root_sweep_rad"] * t**1.35
        polar = theta - rng.uniform(0.32, 0.58) * t
        points = []
        for azimuth, angle, u in zip(az, polar, t):
            hit, n = skin_ray(skin, center, azimuth, angle)
            if hit is None:
                break
            points.append(
                np.asarray(hit)
                + np.asarray(n) * (0.0007 + 0.0045 * np.sin(u * np.pi * 0.70))
            )
        if len(points) < 4:
            continue
        points = np.array(points)
        along = np.r_[0, np.cumsum(np.linalg.norm(np.diff(points, axis=0), axis=1))]
        strand = tube(points, along, 0.005, rng.uniform(0.00035, 0.00057), [])
        if strand is None:
            continue
        geometry, u = strand
        variation = rng.random()
        for strip in tube_faces(len(u), len(verts)):
            faces.extend(strip)
        verts.extend(geometry)
        tags.extend(
            np.column_stack(
                (
                    u * 0.45,
                    np.full(len(u), variation),
                    np.full(len(u), 2 if side < 0 else 3),
                )
            )
        )
        pigment = vertex_colors(color, u * 0.45, variation)
        pigment[:, :3] *= 0.85 + 0.35 * variation
        colors.extend(np.clip(pigment, 0, 1))
    return np.array(verts), np.array(faces), np.array(tags), np.array(colors)


def make_lod(
    parts,
    donor,
    target,
    rig,
    shells,
    color,
    accessories,
    recipe,
    tier,
    folder,
    scalp_skin,
):
    stride, step, width = recipe["lods"][tier]
    verts, faces, tags, colors, errors = [], [], [], [], []
    offset = 0
    section_counts = {}
    support = recipe.get("shoulder_contact", {})
    section_width = recipe.get("width_scale", {})
    strand_tips = recipe.get("strand_tips", {})
    rear_fall = recipe.get("rear_fall", {})
    for key, (section, world, starts, _) in parts.items():
        tips = strand_tips if key not in recipe.get("preserve_strand_tips", []) else {}
        tip_default = "braid_tip_radius_fraction" if section == 4 else "tip_radius_fraction"
        tip_radius_fraction = recipe.get("tip_radius_fraction", tips.get(tip_default, 0.04))
        taper_power = recipe.get("taper_power", tips.get("taper_power", 3))
        cap_tip = bool(tips) or "tip_radius_fraction" in recipe
        # Fixed seed per section keeps repeat exports stable. Include the small
        # crown braid on every LOD and preserve its tightly wound turns.
        rng = np.random.default_rng(
            int.from_bytes(hashlib.sha256(key.encode()).digest()[:4], "little")
        )
        section_stride = max(
            1, round(stride * recipe.get("stride_scale", {}).get(key, 1))
        )
        indices = rng.permutation(len(starts) - 1)[::section_stride]
        section_counts[key] = 0
        for index in indices:
            p, along, before, after = fit_strand(
                world[starts[index] : starts[index + 1]],
                donor,
                target,
                recipe,
                key not in recipe.get("free_sections", []),
            )
            if before is not None:
                errors.append([before, after])
            lift = recipe.get("overlay_m", {}).get(key)
            if lift:
                # Lift the authored weave as one band. Ease into its attachment points.
                normal = p - np.array([0.0, -0.018, 1.568])
                normal /= np.maximum(
                    np.linalg.norm(normal, axis=1, keepdims=True), 1e-9
                )
                ramp = np.clip(np.minimum(along, along[-1] - along) / 0.018, 0, 1)
                p += normal * (lift * ramp**2 * (3 - 2 * ramp))[:, None]
            result = tube(
                p,
                along,
                step * recipe["step_scale"].get(key, 1),
                width * section_width.get(key, 1),
                shells,
                recipe.get("front_drape", {}).get(key),
                support if key in support.get("sections", []) else None,
                taper_power=taper_power,
                tip_radius_fraction=tip_radius_fraction,
                rear_fall=rear_fall if key in rear_fall.get("sections", []) else None,
            )
            if result is None:
                continue
            section_counts[key] += 1
            vertices, t = result
            verts.append(vertices)
            variation = float(rng.random())
            tags.append(
                np.column_stack(
                    (t, np.full(t.size, variation), np.full(t.size, section))
                )
            )
            pigment = vertex_colors(color, t, variation)
            pigment[:, :3] *= recipe.get("pigment_scale", {}).get(key, 1)
            colors.append(np.clip(pigment, 0, 1))
            faces.extend(tube_faces(len(t), offset, cap_tip=cap_tip))
            offset += len(vertices)
    if "underlayer" in recipe:
        base, base_faces, base_tags, base_colors = scalp_underlayer(
            scalp_skin, color, recipe["underlayer"]
        )
        verts.append(base)
        faces.append(base_faces + offset)
        tags.append(base_tags)
        colors.append(base_colors)
    vertices, triangles = np.concatenate(verts), np.concatenate(faces)
    mesh = bpy.data.meshes.new(recipe["mesh"])
    # Bulk arrays keep the denser hero exports within Blender's memory budget.
    mesh.vertices.add(len(vertices))
    mesh.loops.add(triangles.size)
    mesh.polygons.add(len(triangles))
    mesh.vertices.foreach_set("co", vertices.astype(np.float32).ravel())
    mesh.polygons.foreach_set(
        "loop_start", np.arange(0, triangles.size, 3, dtype=np.int32)
    )
    mesh.polygons.foreach_set("vertices", triangles.astype(np.int32).ravel())
    mesh.update(calc_edges=True)
    mesh.polygons.foreach_set("use_smooth", np.ones(len(triangles), dtype=bool))
    if "lock_normal_blend" in recipe:
        # At phone resolution a pixel covers several triangular strands. Light them
        # partly as one lock while retaining the authored relief of the crown braid.
        normals = np.empty_like(vertices, dtype=np.float32)
        mesh.vertices.foreach_get("normal", normals.ravel())
        envelope = vertices - np.array([0.0, -0.006, 1.56])
        envelope[:, 1] *= 0.78
        envelope[:, 2] = np.maximum(0, envelope[:, 2]) * 0.92
        envelope /= np.maximum(np.linalg.norm(envelope, axis=1, keepdims=True), 1e-8)
        weight = np.full((len(vertices), 1), recipe["lock_normal_blend"])
        weight[np.concatenate(tags)[:, 2] == 0] *= 0.48
        normals = normals * (1 - weight) + envelope * weight
        normals /= np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-8)
        mesh.normals_split_custom_set_from_vertices(normals)
    attr = mesh.attributes.new("_AVENSKY_GROOM", "FLOAT_VECTOR", "POINT")
    attr.data.foreach_set("vector", np.concatenate(tags).astype(np.float32).ravel())
    attr = mesh.color_attributes.new(
        name="Strand color", type="BYTE_COLOR", domain="POINT"
    )
    attr.data.foreach_set("color", np.concatenate(colors).astype(np.float32).ravel())
    mat = bpy.data.materials.new("Wave strands")
    mat.use_nodes = True
    if "lock_normal_blend" in recipe:
        mat.use_backface_culling = True  # Closed fibers need only their outward faces.
    nodes = mat.node_tree.nodes
    shader = nodes.get("Principled BSDF")
    shader.inputs["Roughness"].default_value = 0.50
    vertex_color = nodes.new("ShaderNodeVertexColor")
    vertex_color.layer_name = attr.name
    mat.node_tree.links.new(vertex_color.outputs["Color"], shader.inputs["Base Color"])
    mesh.materials.append(mat)
    obj = bpy.data.objects.new(recipe["mesh"], mesh)
    bpy.context.collection.objects.link(obj)
    obj.parent = rig
    obj.matrix_parent_inverse = rig.matrix_world.inverted()
    arm = obj.modifiers.new("Vesper bind", "ARMATURE")
    arm.object = rig
    head, spine = [obj.vertex_groups.new(name=name) for name in ("head", "spine_05")]
    # Transfer progressively to the upper torso through the shoulder region.
    high, low = recipe.get("torso_blend_z_m", (1.49, 1.36))
    weights = np.clip((high - vertices[:, 2]) / (high - low), 0, 1)
    weights = np.round(weights, 2)
    for weight in np.unique(weights):
        selected = np.flatnonzero(weights == weight).tolist()
        if weight < 1:
            head.add(selected, 1 - weight, "REPLACE")
        if weight > 0:
            spine.add(selected, weight, "REPLACE")
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    rig.select_set(True)
    attachments = [attach_accessory(item, rig, recipe) for item in accessories]
    if attachments:
        obj.name = recipe["mesh"] + " strands"
    path = folder / f"{recipe['mesh']}-{tier}.glb"
    bpy.ops.export_scene.gltf(
        filepath=str(path),
        use_selection=True,
        export_animations=False,
        export_attributes=True,
        export_all_influences=False,
        export_extras=False,
    )
    if attachments:
        group_gltf_parts(
            path,
            recipe["mesh"],
            [obj.name, *(item.name for item in attachments)],
            accessories,
        )
        for item in attachments:
            accessory_mesh = item.data
            accessory_material = accessory_mesh.materials[0]
            bpy.data.objects.remove(item, do_unlink=True)
            bpy.data.meshes.remove(accessory_mesh)
            bpy.data.materials.remove(accessory_material)
    bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.meshes.remove(mesh)
    bpy.data.materials.remove(mat)
    q = np.percentile(errors, [50, 95, 100], axis=0) * 1000
    return {
        "file": path.name,
        "bytes": path.stat().st_size,
        "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
        "vertices": len(vertices) + sum(len(a[1]) for a in accessories),
        "triangles": len(triangles) + sum(len(a[2]) for a in accessories),
        "measured_roots": len(errors),
        "strands_per_section": section_counts,
        "root_surface_mm_before_after_p50_p95_max": q.round(2).tolist(),
    }


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    for name in ("source", "rig", "face", "base-color", "recipe", "out"):
        ap.add_argument("--" + name, type=Path, required=True)
    ap.add_argument(
        "--body",
        type=Path,
        help="Decoded wardrobe body GLB for fitted shoulder contact",
    )
    ap.add_argument("--top", type=Path, help="Fitted garment GLB for shoulder contact")
    ap.add_argument(
        "--tier",
        choices=("hero", "phone", "distant"),
        help="Export one LOD instead of all three",
    )
    args = ap.parse_args(
        sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else None
    )
    recipe = json.loads(args.recipe.read_text())
    if "wearer_profile" in recipe:
        profile_path = (
            Path(__file__).parent / "profiles" / (recipe["wearer_profile"] + ".json")
        )
        profile = json.loads(profile_path.read_text())
        recipe["underlayer"] = {**profile["underlayer"], **recipe["underlayer"]}
        recipe["shoulder_contact"] = {
            **profile["shoulder_contact"],
            "sections": list(recipe["sections"]),
            **recipe.get("shoulder_contact", {}),
        }
        recipe.setdefault("torso_blend_z_m", profile["torso_blend_z_m"])
        recipe.setdefault("strand_tips", profile.get("strand_tips", {}))
    expected = tuple(recipe.get("blender_version", [4, 5]))
    if bpy.app.version[:2] != expected:
        raise ValueError(f"Use Blender {expected[0]}.{expected[1]} for this groom")
    if hashlib.sha256(args.source.read_bytes()).hexdigest() != recipe["source_sha256"]:
        raise ValueError("Source differs from the groom used to calibrate this recipe")
    args.out.mkdir(parents=True, exist_ok=True)
    parts, donor, color, accessories = source_sections(args.source, recipe)
    target, rig, shells, scalp_skin = load_wearer(args, recipe)
    report = {
        "style": recipe["name"],
        "blender": bpy.app.version_string,
        "sections": {
            key: {"guides": p[3], "evaluated_curves": len(p[2]) - 1}
            for key, p in parts.items()
        },
        "lods": [
            make_lod(
                parts,
                donor,
                target,
                rig,
                shells,
                color,
                accessories,
                recipe,
                lod,
                args.out,
                scalp_skin,
            )
            for lod in ([args.tier] if args.tier else recipe["lods"])
        ],
    }
    (args.out / "fit.json").write_text(json.dumps(report, indent=2) + "\n")


if __name__ == "__main__":
    main()

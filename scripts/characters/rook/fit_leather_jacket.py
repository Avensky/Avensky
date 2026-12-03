"""Fit the separately supplied, unrigged leather jacket to the native Rook body.

Private inputs remain unchanged. The output is a coherent outfit donor with
native jeans/shoes/cut skin; the current actor supplies face, hair and skin.
This is a body-space fit, not a runtime scale of the jacket or the actor.
"""
from pathlib import Path
import argparse
import json
import math
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, str(Path(__file__).resolve().parent))
from export_rook import top_four
from export_original_outfits import GROUND_LIFT, material as native_material, sha

OUTFIT = 'rook-leather-jacket'


def import_new(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=str(path), use_image_search=False, use_anim=False,
                             automatic_bone_orientation=False)
    bpy.context.view_layer.update()
    return list(set(bpy.data.objects) - before)


def vertices(obj):
    return np.asarray([tuple(obj.matrix_world @ v.co) for v in obj.data.vertices], float)


def rebind(obj, arm):
    world = obj.matrix_world.copy()
    obj.parent = arm
    obj.matrix_world = world
    for mod in list(obj.modifiers):
        if mod.type == 'ARMATURE':
            obj.modifiers.remove(mod)
    obj.modifiers.new('Rook native skin', 'ARMATURE').object = arm


def normalized(points):
    out = points.copy()
    # FBX unit metadata does not describe the authored world-space dimensions.
    # Align the actual collar/hem first, then fit shoulder and sleeve landmarks.
    out[:, 0] = (out[:, 0] + 2.075) * .0044
    out[:, 1] = (out[:, 1] - 2.2) * .0044 - .036
    out[:, 2] = out[:, 2] * .0044 + .91
    return out


def landmark_fit(points):
    source, target = [], []
    # Front/back and side seams keep the torso fit independent from arm pose.
    for z, sx, tx, sy, ty, dz in [
        (.95, .145, .163, .124, .120, 0),
        (1.05, .148, .157, .126, .116, 0),
        (1.20, .158, .171, .127, .128, 0),
        (1.34, .181, .198, .123, .135, 0),
        (1.45, .132, .149, .077, .086, .007),
        (1.51, .070, .077, .040, .050, .008),
    ]:
        for angle in np.linspace(0, math.tau, 8, endpoint=False):
            source.append([sx * math.cos(angle), -.032 + sy * math.sin(angle), z])
            target.append([tx * math.cos(angle), -.044 + ty * math.sin(angle), z + dz])
    # Move the supplied wide A pose to Dorian's unchanged, narrower A pose.
    for sign in [-1, 1]:
        axes = [
            ([.200, .000, 1.355], [.216, -.010, 1.353], .073, .060, .061, .058),
            ([.280, -.005, 1.315], [.268, -.010, 1.278], .070, .056, .057, .051),
            ([.400, -.006, 1.252], [.329, -.028, 1.171], .061, .049, .052, .046),
            ([.520, -.010, 1.192], [.390, -.083, 1.087], .051, .043, .046, .040),
            ([.607, -.011, 1.150], [.431, -.123, 1.037], .046, .037, .044, .035),
        ]
        for src, dst, rs, rt, ys, yt in axes:
            src, dst = np.asarray(src), np.asarray(dst)
            src[0] *= sign
            dst[0] *= sign
            ns = np.array([.447 * sign, 0, .894])
            nt = np.array([.85 * sign, 0, .527])
            for angle in np.linspace(0, math.tau, 8, endpoint=False):
                source.append(src + ns * rs * math.cos(angle) + [0, ys * math.sin(angle), 0])
                target.append(dst + nt * rt * math.cos(angle) + [0, yt * math.sin(angle), 0])
    source, target = np.asarray(source), np.asarray(target)
    distances = np.linalg.norm(source[:, None, :] - source[None, :, :], axis=2)
    affine = np.column_stack([np.ones(len(source)), source])
    system = np.block([[distances ** 3 + np.eye(len(source)) * 1e-8, affine],
                       [affine.T, np.zeros((4, 4))]])
    coefficients = np.linalg.solve(system, np.vstack([target - source, np.zeros((4, 3))]))
    kernel = np.linalg.norm(points[:, None, :] - source[None, :, :], axis=2) ** 3
    return points + kernel @ coefficients[:len(source)] + np.column_stack([np.ones(len(points)), points]) @ coefficients[len(source):]


def triangle_surface(obj, minimum_z=None):
    points = vertices(obj)
    obj.data.calc_loop_triangles()
    triangles = [tuple(t.vertices) for t in obj.data.loop_triangles
                 if minimum_z is None or points[list(t.vertices), 2].mean() > minimum_z]
    bvh = BVHTree.FromPolygons([Vector(v) for v in points], triangles, all_triangles=True)
    return bvh, points, triangles


def barycentric(point, a, b, c):
    u, v, q = b - a, c - a, point - a
    uu, uv, vv = np.dot(u, u), np.dot(u, v), np.dot(v, v)
    den = uu * vv - uv * uv
    if abs(den) < 1e-15:
        return np.array([1., 0., 0.])
    y = (vv * np.dot(q, u) - uv * np.dot(q, v)) / den
    z = (uu * np.dot(q, v) - uv * np.dot(q, u)) / den
    weights = np.maximum([1 - y - z, y, z], 0)
    return weights / weights.sum()


def surface_clearance(cloth, body):
    bvh, _, _ = triangle_surface(body, .88)
    points = vertices(cloth)
    original = points.copy()
    adjacency = [set() for _ in points]
    for edge in cloth.data.edges:
        a, b = edge.vertices
        adjacency[a].add(b)
        adjacency[b].add(a)
    for _ in range(7):
        delta = np.zeros_like(points)
        for i, p in enumerate(points):
            loc, normal, _, _ = bvh.find_nearest(Vector(p))
            distance = float((Vector(p) - loc).dot(normal))
            if distance < .008:
                delta[i] = np.asarray(normal) * min(.008 - distance, .025)
        smooth = delta.copy()
        for _ in range(3):
            average = np.asarray([smooth[list(neighbours)].mean(0) if neighbours else smooth[i]
                                  for i, neighbours in enumerate(adjacency)])
            smooth = .6 * smooth + .4 * average
        points += .7 * delta + .3 * smooth
    for v, p in zip(cloth.data.vertices, points):
        v.co = p
    cloth.data.update()
    return original, points - original


def carry_hardware(obj, points, displacement, triangles):
    bvh = BVHTree.FromPolygons([Vector(v) for v in points], triangles, all_triangles=True)
    for vertex in obj.data.vertices:
        loc, _, tid, _ = bvh.find_nearest(vertex.co)
        ids = list(triangles[tid])
        weights = barycentric(np.asarray(loc), *points[ids])
        vertex.co += Vector((weights[:, None] * displacement[ids]).sum(0))
    obj.data.update()


def carry_collar_lining(cloth, before, displacement):
    """Keep the authored inner lining behind its outer leather after clearance.

    The supplied jacket has a separate lining UV island. Projecting both thin
    layers independently onto the body collapses them to the same clearance
    shell, causing the lining to poke through. Carry the inner layer with the
    corresponding outer triangles, preserving its original thickness instead.
    """
    uv = cloth.data.uv_layers.active.data
    lining_faces = set()
    lining_vertices = set()
    for polygon in cloth.data.polygons:
        center = np.asarray([uv[i].uv[:] for i in polygon.loop_indices]).mean(0)
        if center[0] < .39 and .84 < center[1] < .97:
            lining_faces.add(polygon.index)
            lining_vertices.update(polygon.vertices)
    cloth.data.calc_loop_triangles()
    outer = [tuple(t.vertices) for t in cloth.data.loop_triangles if t.polygon_index not in lining_faces]
    bvh = BVHTree.FromPolygons([Vector(v) for v in before], outer, all_triangles=True)
    for vid in lining_vertices:
        location, _, tid, _ = bvh.find_nearest(Vector(before[vid]))
        ids = list(outer[tid])
        weight = barycentric(np.asarray(location), *before[ids])
        cloth.data.vertices[vid].co = before[vid] + (weight[:, None] * displacement[ids]).sum(0)
    cloth.data.update()
    return vertices(cloth) - before


def weights_from_body(obj, body, arm):
    bvh, points, triangles = triangle_surface(body, .88)
    names = {g.index: g.name for g in body.vertex_groups}
    source_weights = [{names[g.group]: g.weight for g in v.groups
                       if names[g.group] in arm.data.bones and g.weight > 1e-7} for v in body.data.vertices]
    for group in list(obj.vertex_groups):
        obj.vertex_groups.remove(group)
    used, furthest = {}, 0
    for vertex, point in zip(obj.data.vertices, vertices(obj)):
        location, _, tid, distance = bvh.find_nearest(Vector(point))
        ids = list(triangles[tid])
        weights = barycentric(np.asarray(location), *points[ids])
        merged = {}
        for vid, influence in zip(ids, weights):
            for name, weight in source_weights[vid].items():
                if any(digit in name for digit in ['thumb_', 'index_', 'middle_', 'ring_', 'pinky_']):
                    name = 'hand_' + name[-1]
                merged[name] = merged.get(name, 0) + weight * influence
        for name, weight in merged.items():
            if name not in used:
                used[name] = obj.vertex_groups.new(name=name)
            used[name].add([vertex.index], float(weight), 'REPLACE')
        furthest = max(furthest, distance)
    rebind(obj, arm)
    return {**top_four(obj, arm), 'farthestSourceSurfaceMetres': furthest,
            'method': 'Nearest native body triangle; barycentric weights; finger weights map to hand; top four normalized.'}


def jacket_material(family, texture_dir, out):
    mat = bpy.data.materials.new('Rook_Leather_' + family)
    mat.use_nodes = True
    mat.use_backface_culling = False
    mat['appearanceRole'] = 'original-clothing'
    mat['originalRGBUntinted'] = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    shader = nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = (1, 1, 1, 1)
    shader.inputs['Roughness'].default_value = .5
    shader.inputs['Specular IOR Level'].default_value = .35
    for suffix, socket in [('Base_Color', 'Base Color'), ('Roughness', 'Roughness'),
                           ('Metallic', 'Metallic'), ('Normal_DirectX', None)]:
        path = texture_dir / f'{family}_{suffix}.png'
        if not path.exists():
            continue
        image = bpy.data.images.load(str(path), check_existing=True)
        image.colorspace_settings.name = 'sRGB' if socket == 'Base Color' else 'Non-Color'
        if suffix == 'Normal_DirectX':
            # glTF uses +Y tangent normals; convert only the documented -Y input.
            values = np.empty(len(image.pixels), np.float32)
            image.pixels.foreach_get(values)
            values.reshape(-1, 4)[:, 1] = 1 - values.reshape(-1, 4)[:, 1]
            image.pixels.foreach_set(values)
            image.filepath_raw = str(out / f'{family}_Normal_OpenGL.png')
            image.file_format = 'PNG'
            image.save()
        node = nodes.new('ShaderNodeTexImage')
        node.image = image
        if socket:
            links.new(node.outputs['Color'], shader.inputs[socket])
        else:
            normal = nodes.new('ShaderNodeNormalMap')
            links.new(node.outputs['Color'], normal.inputs['Color'])
            links.new(normal.outputs['Normal'], shader.inputs['Normal'])
    return mat


def main(options):
    options.output.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    native = import_new(options.source / 'SKM_SPYMAN_07.fbx')
    arm = next(o for o in native if o.type == 'ARMATURE')
    kept = [o for o in native if o.type == 'MESH' and any(p in o.name.upper() for p in ['BODY', 'JEANS', 'SHOES'])]
    for obj in native:
        if obj != arm and obj not in kept:
            bpy.data.objects.remove(obj, do_unlink=True)
    full = import_new(options.source / 'SKM_SPYMAN_BODY(1).fbx')
    body = next(o for o in full if o.type == 'MESH')
    rebind(body, arm)
    for obj in full:
        if obj != body:
            bpy.data.objects.remove(obj, do_unlink=True)
    loaded = import_new(options.jacket)
    pieces = [o for o in loaded if o.type == 'MESH']
    assert len(pieces) == 3 and sum(len(o.data.vertices) for o in pieces) == 10282
    cloth = max(pieces, key=lambda o: len(o.data.vertices))
    rows = []
    for obj in pieces:
        source = vertices(obj)
        obj.parent = None
        obj.matrix_world = Matrix.Identity(4)
        obj.animation_data_clear()
        fitted = landmark_fit(normalized(source))
        for vertex, point in zip(obj.data.vertices, fitted):
            vertex.co = point
        obj.data.normals_split_custom_set([(0, 0, 0)] * len(obj.data.loops))
        obj.data.update()
    before, displacement = surface_clearance(cloth, body)
    displacement = carry_collar_lining(cloth, before, displacement)
    cloth.data.calc_loop_triangles()
    triangles = [tuple(t.vertices) for t in cloth.data.loop_triangles]
    for obj in pieces:
        if obj != cloth:
            carry_hardware(obj, before, displacement, triangles)
        family = 'MaleJacket01' if obj == cloth else 'button01' if len(obj.data.vertices) == 616 else 'Zipper'
        obj.data.materials.clear()
        obj.data.materials.append(jacket_material(family, options.textures, options.output))
        for polygon in obj.data.polygons:
            polygon.material_index = 0
        source_name = obj.name
        obj.name = 'RookLeather_' + family
        obj['sourceObjectName'] = source_name
        obj['clothingPiece'] = 'coat'
        rows.append({'name': obj.name, 'weights': weights_from_body(obj, body, arm),
                     'vertices': len(obj.data.vertices),
                     'triangles': sum(len(p.vertices) - 2 for p in obj.data.polygons)})
    for obj in kept:
        piece = 'pants' if 'JEANS' in obj.name.upper() else 'shoes' if 'SHOES' in obj.name.upper() else None
        obj.data.materials.clear()
        if piece:
            obj['clothingPiece'] = piece
            obj.data.materials.append(native_material('CLOTHES1', options.native_textures))
        else:
            obj['rookOriginalBody'] = True
            mat = bpy.data.materials.new('Rook_Leather_Use_Actor_Skin')
            mat.use_nodes = True
            mat['appearanceRole'] = 'skin'
            obj.data.materials.append(mat)
        top_four(obj, arm)
    body.hide_render = True
    body.hide_set(True)
    meshes = kept + pieces
    root = bpy.data.objects.new('RookLeatherOutfit', None)
    bpy.context.scene.collection.objects.link(root)
    root['rookOriginalOutfit'] = OUTFIT
    root['nativeOutfitRig'] = 'rook-dorian-v1'
    root['completeOutfit'] = True
    root['originalPieces'] = ['coat', 'pants', 'shoes']
    root['originalMeshCount'] = len(meshes)
    root['groundLiftMetres'] = GROUND_LIFT
    world = arm.matrix_world.copy()
    arm.parent = root
    arm.matrix_world = world
    root.location.z = GROUND_LIFT
    for obj in meshes:
        obj['rookOriginalOutfitPart'] = True
        obj['originalOutfitId'] = OUTFIT
    bpy.context.view_layer.update()
    bpy.ops.wm.save_as_mainfile(filepath=str(options.output / 'rook-leather-jacket.fit.blend'))
    bpy.ops.object.select_all(action='DESELECT')
    for obj in [root, arm, *meshes]:
        obj.select_set(True)
    path = options.output / f'{OUTFIT}.v1.glb'
    bpy.ops.export_scene.gltf(filepath=str(path), export_format='GLB', use_selection=True,
                             export_yup=True, export_extras=True, export_skins=True,
                             export_animations=False, export_influence_nb=4,
                             export_all_influences=False, export_image_format='AUTO')
    record = {'id': OUTFIT, 'label': 'Fitted leather jacket', 'characterId': 'jules-okafor',
              'nativeRig': 'rook-dorian-v1', 'section': 'Leather jackets',
              'category': 'outfits', 'slot': 'dress', 'piece': 'coat',
              'pieces': ['coat', 'pants', 'shoes'],
              'outfit': {'description': 'The separately uploaded leather jacket, fitted to Rook with the original jeans and shoes.'},
              'url': f'/models/characters/male/wardrobe/dorian/{OUTFIT}.v1.glb',
              'sha256': sha(path), 'size': path.stat().st_size}
    (options.output / 'rook-leather-jacket.report.json').write_text(json.dumps({
        **record, 'source': options.jacket.name, 'sourceSHA256': sha(options.jacket),
        'meshes': rows, 'sourcesUnchanged': True, 'topologyAndUVsPreserved': True,
        'normalConversion': 'Documented DirectX normal maps converted to glTF +Y by inverting green.',
        'geometryFit': 'Meter normalization, torso and shoulder/elbow/cuff landmark warp, body clearance; hardware follows cloth displacement.',
    }, indent=2) + '\n')
    (options.output / 'rook-leather-jacket.catalog.json').write_text(json.dumps(record, indent=2) + '\n')
    print('LEATHER_JACKET_EXPORTED', json.dumps(record), flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, required=True)
    parser.add_argument('--jacket', type=Path, required=True)
    parser.add_argument('--textures', type=Path, required=True)
    parser.add_argument('--native-textures', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    main(parser.parse_args(sys.argv[sys.argv.index('--') + 1:]))

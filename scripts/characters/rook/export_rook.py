"""Export the licensed Dorian body as Rook's modular starter character.

Run inside Blender 4.3+; see README.md for the explicit private input arguments.
No project-specific Python helpers are imported.

Only this source code and small provenance/contract metadata belong in Git.
The FBXs, textures, Blender master and GLBs remain private licensed assets.

Full BODY(1) is retained unchanged in the editable master. Every original body
polygon is also present in exactly one runtime coverage partition; the loader
hides covered partitions for the coherent starter shirt/pants/belt/shoes set.
"""
from pathlib import Path
import argparse
import hashlib
import json
import struct
import sys

import bpy
import bmesh
import numpy as np
from mathutils import Matrix


def args():
    parser = argparse.ArgumentParser()
    parser.add_argument('--prepared-master', required=True, type=Path,
                        help='Approved private Uri Blender master; never a cut runtime GLB.')
    parser.add_argument('--source-body', required=True, type=Path,
                        help='Untouched licensed SKM_SPYMAN_BODY(1).fbx.')
    parser.add_argument('--garment-cache', required=True, type=Path,
                        help='Approved full fitted garment Blender cache, retained for editing.')
    parser.add_argument('--clothing-mask', required=True, type=Path)
    parser.add_argument('--shoe-mask', required=True, type=Path)
    parser.add_argument('--manifest', type=Path,
                        default=Path(__file__).with_name('approved_inputs.json'))
    parser.add_argument('--output', required=True, type=Path)
    return parser.parse_args(sys.argv[sys.argv.index('--') + 1:])


def rebind(obj, arm):
    world = obj.matrix_world.copy()
    obj.parent = arm
    obj.matrix_world = world
    for modifier in obj.modifiers:
        if modifier.type == 'ARMATURE':
            modifier.object = arm


def sha(file):
    return hashlib.sha256(Path(file).read_bytes()).hexdigest()


def import_new(file):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=str(file), use_image_search=False, use_anim=False)
    bpy.context.view_layer.update()
    return list(set(bpy.data.objects) - before)


def snapshot_body(body):
    """Capture source coordinates, polygon order, UVs and full skin weights."""
    points = np.asarray([v.co[:] for v in body.data.vertices], dtype='<f4')
    polygons = [[int(v) for v in p.vertices] for p in body.data.polygons]
    uv = [[list(v.uv) for v in layer.data] for layer in body.data.uv_layers]
    weights = [[[g.group, float(g.weight)] for g in v.groups] for v in body.data.vertices]
    return {
        'vertices': len(points), 'polygons': len(polygons),
        'coordinatesSHA256': hashlib.sha256(points.tobytes()).hexdigest(),
        'topologySHA256': hashlib.sha256(json.dumps(polygons).encode()).hexdigest(),
        'uvSHA256': hashlib.sha256(json.dumps(uv).encode()).hexdigest(),
        'weightsSHA256': hashlib.sha256(json.dumps(weights).encode()).hexdigest(),
    }


def top_four(obj, arm):
    losses = []
    normal_errors = []
    valid = {g.index for g in obj.vertex_groups if g.name in arm.data.bones}
    for vertex in obj.data.vertices:
        weights = sorted([(g.group, g.weight) for g in vertex.groups
                          if g.group in valid and g.weight > 1e-7],
                         key=lambda pair: pair[1], reverse=True)
        total = sum(weight for _, weight in weights)
        if total <= 0:
            raise RuntimeError(f'{obj.name}: unweighted vertex {vertex.index}')
        kept = weights[:4]
        retained = sum(weight for _, weight in kept)
        losses.append(1 - retained / total)
        for group in list(vertex.groups):
            obj.vertex_groups[group.group].remove([vertex.index])
        for group, weight in kept:
            obj.vertex_groups[group].add([vertex.index], weight / retained, 'REPLACE')
        normal_errors.append(abs(sum(g.weight for g in vertex.groups) - 1))
    return {
        'vertices': len(obj.data.vertices),
        'maxInfluences': max(sum(g.weight > 1e-7 for g in v.groups) for v in obj.data.vertices),
        'unweightedVertices': 0,
        'maximumNormalizationError': max(normal_errors, default=0),
        'maximumDiscardedWeight': max(losses, default=0),
        'meanDiscardedWeight': sum(losses) / max(1, len(losses)),
    }


def body_part(body, ids, name, coverage=None):
    # Keep the complete surface's authored corner normals at every cut edge.
    # Recalculating normals after splitting would introduce a visible seam when
    # the coverage groups are restored together, even with identical vertices.
    source_normals = {
        (polygon.index, body.data.loops[loop_index].vertex_index):
        tuple(body.data.corner_normals[loop_index].vector)
        for polygon in body.data.polygons for loop_index in polygon.loop_indices
    }
    out = body.copy()
    out.data = body.data.copy()
    out.name = name
    out.data.name = name + '_Mesh'
    bpy.context.scene.collection.objects.link(out)
    bm = bmesh.new()
    bm.from_mesh(out.data)
    bm.faces.ensure_lookup_table()
    bm.verts.ensure_lookup_table()
    original_face = bm.faces.layers.int.new('rook_source_polygon')
    original_vertex = bm.verts.layers.int.new('rook_source_vertex')
    for face in bm.faces:
        face[original_face] = face.index
    for vertex in bm.verts:
        vertex[original_vertex] = vertex.index
    bmesh.ops.delete(bm, geom=[face for face in bm.faces if face.index not in ids], context='FACES')
    bm.to_mesh(out.data)
    bm.free()
    out.data.update()
    face_ids = out.data.attributes['rook_source_polygon'].data
    vertex_ids = out.data.attributes['rook_source_vertex'].data
    corner_normals = []
    for polygon in out.data.polygons:
        polygon.use_smooth = True
        source_face = face_ids[polygon.index].value
        for loop_index in polygon.loop_indices:
            source_vertex = vertex_ids[out.data.loops[loop_index].vertex_index].value
            corner_normals.append(source_normals[(source_face, source_vertex)])
    out.data.normals_split_custom_set(corner_normals)
    out['bodyPart'] = True
    out['appearanceRole'] = 'skin'
    out['sourceBody'] = 'SKM_SPYMAN_BODY(1)'
    out['sourcePolygonCount'] = len(ids)
    out['defaultVisible'] = coverage is None
    if coverage:
        out['coverageGroup'] = coverage
    return out


def clean_runtime_extras(objects):
    """Remove FBX importer bookkeeping, retaining only the public contract."""
    allowed = {'bodyPart', 'appearanceRole', 'sourceBody', 'sourcePolygonCount',
               'defaultVisible', 'coverageGroup', 'clothingPiece', 'wardrobeBundle',
               'requiresClothingPieces', 'independentlyRemovable'}
    for obj in objects:
        for key in list(obj.keys()):
            if key not in allowed:
                del obj[key]
        if obj.data:
            for key in list(obj.data.keys()):
                del obj.data[key]
        if obj.type == 'ARMATURE':
            for bone in obj.data.bones:
                for key in list(bone.keys()):
                    del bone[key]


def face_fit(arm, meshes, root):
    """Native face attachment anchors in root-local glTF metres.

    Eye centers/front are measured. The iris radius is an attachment design
    value; lip seam is the central mouth-pucker region's weighted centroid.
    These anchors do not imply support for stock procedural makeup textures.
    """
    inverse = root.matrix_world.inverted()
    def point(obj, coordinate):
        p = inverse @ obj.matrix_world @ coordinate
        return [float(p.x), float(p.z), float(-p.y)]
    eyes = next(obj for obj in meshes if obj.name == 'Rook_Eyes')
    head = next(obj for obj in meshes if obj.name == 'Rook_Head')
    left = point(arm, arm.data.bones['EYE_L'].head_local)
    right = point(arm, arm.data.bones['EYE_R'].head_local)
    coordinates = np.asarray([point(head, v.co) for v in head.data.shape_keys.key_blocks['Basis'].data])
    puckered = np.asarray([point(head, v.co) for v in head.data.shape_keys.key_blocks['mouthPucker'].data])
    weights = np.linalg.norm(puckered - coordinates, axis=1)
    selected = (np.abs(coordinates[:, 0]) < .01) & (weights > weights.max() * .25)
    lip = np.average(coordinates[selected], weights=weights[selected], axis=0)
    return {'x': abs(left[0] - right[0]) / 2,
            'y': (left[1] + right[1]) / 2,
            'z': max(point(eyes, v.co)[2] for v in eyes.data.vertices),
            'radius': .0066, 'lip': float(lip[1]),
            'eyeLeft': left, 'eyeRight': right, 'lipPoint': lip.tolist(),
            'coordinateSpace': 'Rook-root-local-metres-Yup-Zfront',
            'irisRadiusMethod': 'attachment-design-value',
            'lipMethod': 'central-native-mouthPucker-weighted-centroid',
            'stockMakeupSupported': False}


def preserve_neck_opening(body, clothing_ids):
    """Keep the original skin behind the fitted shirt's open collar.

    The approved older outfit mask used a horizontal 1.485 m cut. In the
    player idle pose that cut exposes a narrow black strip immediately below
    the front neck. Restore complete source faces in a small neck band so the
    masked boundary ends behind the collar. No vertex, UV or weight changes.
    Coordinates are native rest metres before the assembly ground lift.
    """
    coords = np.asarray([(body.matrix_world @ vertex.co)[:]
                         for vertex in body.data.vertices])
    restored = set()
    for poly in body.data.polygons:
        if poly.index not in clothing_ids:
            continue
        points = coords[list(poly.vertices)]
        if points[:, 2].max() > 1.455 and np.abs(points[:, 0]).max() < .095:
            restored.add(poly.index)
    assert len(restored) == 69, 'Pinned BODY(1) collar refinement changed.'
    return clothing_ids - restored, {
        'version': 'neck-opening-v1',
        'reason': 'Restore source skin behind the open collar; remove the visible neck-mask gap found in exact player-pose portrait review.',
        'coordinateSpace': 'Native rest-world metres before ground lift; Z-up',
        'selection': 'Previously covered whole polygons with maximum vertex Z > 1.455 m and every vertex abs(X) < 0.095 m.',
        'restoredSourcePolygonIndices': sorted(restored),
        'restoredSourcePolygonCount': len(restored),
        'originalGeometryUVsNormalsWeightsPreserved': True,
    }


def coverage_partitions(body, clothing_ids, shoe_ids):
    """Separate an existing validated combined mask without losing faces.

    Shirt/pants split is an authoring aid, not a claim of independent fit.
    Arm-weighted faces belong to shirt even when lower than the waist.
    The runtime keeps shirt, pants and belt as one coherent bundle.
    """
    groups = {group.index: group.name for group in body.vertex_groups}
    upper_limb = {index for index, name in groups.items()
                  if any(x in name for x in ['upperarm_', 'lowerarm_', 'hand_', 'clavicle_'])}
    coords = [body.matrix_world @ vertex.co for vertex in body.data.vertices]
    shirt, pants = set(), set()
    for poly in body.data.polygons:
        if poly.index not in clothing_ids:
            continue
        mean_height = sum(coords[i].z for i in poly.vertices) / len(poly.vertices)
        arm_weight = sum(sum(group.weight for group in body.data.vertices[i].groups
                             if group.group in upper_limb) for i in poly.vertices) / len(poly.vertices)
        (shirt if mean_height >= 1.05 or arm_weight > .25 else pants).add(poly.index)
    full = set(range(len(body.data.polygons)))
    result = {'visible': full - clothing_ids - shoe_ids, 'shirt': shirt, 'pants': pants, 'shoes': shoe_ids}
    assert set.union(*result.values()) == full
    assert sum(len(v) for v in result.values()) == len(full), 'Overlapping coverage faces'
    return result


def material_roles():
    renames = {
        'Uri_Skin_Body': ('Rook_SkinBody', 'skin'),
        'Uri_Skin_Head': ('Rook_SkinFace', 'skin'),
        'Uri_Chestnut_Hair': ('Rook_Hair', 'hair'),
        'Uri_Chestnut_Brows': ('Rook_Brows', 'hair'),
        'Uri_Dark_Lashes': ('Rook_Lashes', 'lashes'),
        'Uri_Brown_Eyes': ('Rook_Iris', 'iris'),
        'Uri_Cornea_Clear': ('Rook_Cornea', 'cornea'),
        'Uri_Caruncle': ('Rook_Caruncle', 'caruncle'),
        'Uri_Teeth': ('Rook_Teeth', 'teeth'),
        'Uri_Shirt': ('Rook_Shirt', 'shirt'),
        'Uri_Pants': ('Rook_Pants', 'pants'),
        'Uri_Belt': ('Rook_Belt', 'belt'),
    }
    for old, (name, role) in renames.items():
        material = bpy.data.materials.get(old)
        if material:
            material.name = name
            material['appearanceRole'] = role
            material['preserveAuthoredTexture'] = True
    shoe = bpy.data.materials.new('Rook_Shoes')
    shoe.use_nodes = True
    bs = shoe.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value = (.025, .021, .018, 1)
    bs.inputs['Roughness'].default_value = .59
    bs.inputs['Specular IOR Level'].default_value = .25
    shoe['appearanceRole'] = 'shoes'
    return shoe


def main():
    options = args()
    out = options.output.resolve()
    out.mkdir(parents=True, exist_ok=True)
    runtime_path = out / 'rook-dorian.v1.glb'
    master_path = out / 'Avensky_Rook_Master.blend'
    if runtime_path.exists() or master_path.exists():
        raise FileExistsError('Use a new output directory; existing Rook artifacts are never overwritten.')
    inputs = {
        'preparedMaster': options.prepared_master.resolve(),
        'sourceBody': options.source_body.resolve(),
        'garmentCache': options.garment_cache.resolve(),
        'clothingMask': options.clothing_mask.resolve(),
        'shoeMask': options.shoe_mask.resolve(),
    }
    approved = json.loads(options.manifest.read_text())
    source_hashes = {}
    for key, file in inputs.items():
        digest = sha(file)
        assert digest == approved['inputs'][key]['sha256'], f'Unapproved private input: {key}'
        source_hashes[key] = {'name': file.name, 'sha256': digest, 'bytes': file.stat().st_size}
    assert inputs['preparedMaster'].suffix == '.blend', 'A cut runtime GLB cannot be used as authoring master.'
    bpy.ops.wm.open_mainfile(filepath=str(inputs['preparedMaster']))
    scene = bpy.context.scene
    scene.name = 'RookStarter'
    scene.frame_set(0)
    arm = bpy.data.objects['Uri_Dorian_Rig']
    if arm.parent:
        arm.parent.location = (0, 0, 0)
        bpy.context.view_layer.update()
    world = arm.matrix_world.copy()
    arm.parent = None
    arm.matrix_world = world
    arm.name = 'Rook_Dorian_Rig'
    arm.animation_data_clear()
    for bone in arm.pose.bones:
        bone.rotation_mode = 'QUATERNION'
        bone.matrix_basis = Matrix.Identity(4)
    bpy.context.view_layer.update()
    bind_before = {bone.name: np.asarray(bone.matrix_local).copy() for bone in arm.data.bones}
    parents_before = {bone.name: bone.parent.name if bone.parent else None for bone in arm.data.bones}
    keep = {'HEAD', 'BROWS', 'CARUNCLE', 'CORNEA', 'EYES', 'EYELASHES', 'TEETH', 'HAIR_COAT', 'SHOES'}
    meshes = [obj for obj in bpy.data.objects if obj.type == 'MESH'
              and obj.name.upper().removeprefix('SKM_SPYMAN_') in keep]
    assert len(meshes) == 9, 'Approved native face/hair/shoes are missing.'
    runtime_clothes = {key: bpy.data.objects['Uri_' + key.title() + '_Runtime']
                       for key in ['shirt', 'pants', 'belt']}
    for obj in list(bpy.data.objects):
        if obj != arm and obj not in meshes and obj not in runtime_clothes.values():
            bpy.data.objects.remove(obj, do_unlink=True)
    imported = import_new(inputs['sourceBody'])
    fullbody = next(o for o in imported if o.type == 'MESH')
    fullbody.name = 'Rook_BODY1_Full_Original'
    rebind(fullbody, arm)
    for obj in imported:
        if obj != fullbody:
            bpy.data.objects.remove(obj, do_unlink=True)
    bpy.context.view_layer.update()
    body_before = snapshot_body(fullbody)
    assert body_before['vertices'] == 10049 and body_before['polygons'] == 9995
    fullbody.data.materials.clear()
    fullbody.data.materials.append(bpy.data.materials['Uri_Skin_Body'])
    cloth_mask = json.loads(inputs['clothingMask'].read_text())
    shoe_mask = json.loads(inputs['shoeMask'].read_text())
    assert source_hashes['sourceBody']['sha256'] == shoe_mask['source_sha256']
    assert cloth_mask['source_vertex_count'] == 10049 and cloth_mask['source_polygon_count'] == 9995
    clothing_ids, neck_refinement = preserve_neck_opening(
        fullbody, set(cloth_mask['covered_polygon_indices']))
    shoe_ids = set(shoe_mask['covered_polygon_indices'])
    assert not clothing_ids & shoe_ids
    partitions = coverage_partitions(fullbody, clothing_ids, shoe_ids)
    parts = {group: body_part(fullbody, ids, 'Rook_BODY_' + group.title(),
                             None if group == 'visible' else group)
             for group, ids in partitions.items()}
    meshes += list(parts.values()) + list(runtime_clothes.values())
    # Full untucked fitted pieces remain editable private master data. They do
    # not render or enter the runtime GLB; runtime pieces are from the approved
    # master, so this exporter cannot silently refit or change the starter hem.
    requested = ['Uri_Purchased_' + key.title() + '_FullFit' for key in runtime_clothes]
    with bpy.data.libraries.load(str(inputs['garmentCache']), link=False) as (available, loaded):
        assert all(name in available.objects for name in requested), 'Full garment cache is incomplete.'
        loaded.objects = requested
    source_fit = {}
    for key, obj in zip(runtime_clothes, loaded.objects):
        bpy.context.scene.collection.objects.link(obj)
        rebind(obj, arm)
        source_fit[key] = obj
    outfit = {'runtime': runtime_clothes, 'source_fit': source_fit,
              'report': {'policy': 'Use prevalidated fitted runtime pieces from approved private master; retain full fitted cache for authoring.',
                         'starterRemovalLocked': ['shirt', 'pants', 'belt'],
                         'fitCacheSHA256': source_hashes['garmentCache']['sha256']}}
    material_report = {'policy': 'Reuse approved packed native face/hair/body and starter garment materials without image editing.'}
    clothing_materials = {'source': source_hashes['preparedMaster']['sha256'], 'unchangedBeforeRoleRename': True}
    controls = {'perMeshTargetCount': sum(len(obj.data.shape_keys.key_blocks) - 1
                                         for obj in meshes if obj.data.shape_keys),
                'policy': 'Preserve approved canonical native targets; synthesize none.'}
    assert controls['perMeshTargetCount'] == 84
    shoes = next(o for o in meshes if o.name.upper() == 'SKM_SPYMAN_SHOES')
    shoe_material = material_roles()
    shoes.data.materials.clear()
    shoes.data.materials.append(shoe_material)
    for key, garment in outfit['runtime'].items():
        garment.name = 'Rook_' + key.title()
        garment['clothingPiece'] = key
        garment['wardrobeBundle'] = 'rook-starter-v1'
        garment['requiresClothingPieces'] = ['shirt', 'pants', 'belt']
        garment['independentlyRemovable'] = False
    shoes.name = 'Rook_Shoes'
    shoes['clothingPiece'] = 'shoes'
    shoes['wardrobeBundle'] = 'rook-starter-v1'
    shoes['independentlyRemovable'] = False
    for obj in meshes:
        if obj.name.startswith('SKM_SPYMAN_'):
            obj.name = 'Rook_' + obj.name.removeprefix('SKM_SPYMAN_').title()
        obj.hide_set(False)
        obj.hide_render = False
        obj.hide_viewport = False
        for polygon in obj.data.polygons:
            polygon.use_smooth = True
        if obj.data.shape_keys:
            for key in obj.data.shape_keys.key_blocks:
                key.value = 0
    weights = {obj.name: top_four(obj, arm) for obj in meshes}
    assert snapshot_body(fullbody) == body_before, 'Full authoring body was changed'
    assert parents_before == {b.name: b.parent.name if b.parent else None for b in arm.data.bones}
    bind_difference = max(float(np.abs(np.asarray(b.matrix_local) - bind_before[b.name]).max()) for b in arm.data.bones)
    assert bind_difference == 0 and len(arm.data.bones) == 209
    for bone in arm.pose.bones:
        bone.rotation_mode = 'QUATERNION'
        bone.matrix_basis = Matrix.Identity(4)
    arm.animation_data_clear()
    bpy.context.view_layer.update()
    ground_lift = -min((shoes.matrix_world @ vertex.co).z for vertex in shoes.data.vertices)
    root = bpy.data.objects.new('Rook', None)
    bpy.context.scene.collection.objects.link(root)
    for key, value in {
        'characterFamily': 'dorian', 'characterId': 'jules-okafor',
        'visualRevision': 'dorian-v1', 'avenskyRig': 'rook-dorian-v1',
        'fullBody': True, 'wardrobeBundle': 'rook-starter-v1',
        'defaultClothingPieces': ['shirt', 'pants', 'belt', 'shoes'],
        'lockedClothingPieces': ['shirt', 'pants', 'belt'],
        'bodyCoverageVersion': 2, 'bodySourcePolygonCount': 9995,
        'groundLiftMetres': ground_lift,
    }.items():
        root[key] = value
    world = arm.matrix_world.copy()
    arm.parent = root
    arm.matrix_world = world
    root.location.z = ground_lift
    bpy.context.view_layer.update()
    root['faceFit'] = face_fit(arm, meshes, root)
    clean_runtime_extras(meshes + [arm])
    for material in bpy.data.materials:
        if material.name.startswith('Rook_') and 'uri_material_version' in material:
            del material['uri_material_version']
    fullbody['authoringOnly'] = True
    fullbody.hide_render = True
    fullbody.hide_set(True)
    for key, obj in outfit['source_fit'].items():
        obj.name = 'Rook_' + key.title() + '_FullFit_Authoring'
        obj['authoringOnly'] = True
        obj.hide_render = True
        obj.hide_set(True)
    for group, obj in parts.items():
        if group != 'visible':
            obj.hide_render = True
            obj.hide_set(True)
    bpy.context.view_layer.update()
    for image in bpy.data.images:
        if image.source == 'FILE' and not image.packed_file:
            try:
                image.pack()
            except RuntimeError:
                pass
    coverage = {
        'sourceBody': body_before, 'parts': {key: sorted(ids) for key, ids in partitions.items()},
        'allSourceFacesPresentExactlyOnce': True,
        'visibilityRefinements': [neck_refinement],
        'shirtPantsPartitionMethod': 'Combined source mask split at mean rest Z=1.05m, except >0.25 average upper-limb weight belongs to shirt.',
        'runtimePolicy': 'Default bundle hides shirt/pants/shoes skin groups; full body restores by showing all groups. Shirt/pants/belt removal stays locked.',
        'independentGarmentFitValidated': False,
    }
    (out / 'body_coverage.json').write_text(json.dumps(coverage, indent=2) + '\n')
    geometry = []
    for obj in meshes:
        obj.data.calc_loop_triangles()
        geometry.append({'mesh': obj.name, 'vertices': len(obj.data.vertices),
                         'polygons': len(obj.data.polygons), 'triangles': len(obj.data.loop_triangles),
                         'coverageGroup': obj.get('coverageGroup'), 'clothingPiece': obj.get('clothingPiece')})
    report = {
        'characterId': 'jules-okafor', 'characterFamily': 'dorian', 'visualRevision': 'dorian-v1',
        'sourceHashes': source_hashes, 'groundLiftMetres': ground_lift,
        'bones': len(arm.data.bones), 'maximumBindMatrixChange': bind_difference,
        'sourceFullBodyUnchanged': True, 'bodySourceSnapshot': body_before,
        'runtimeBodyPolygonCounts': {key: len(ids) for key, ids in partitions.items()},
        'runtimeBodyComplete': True, 'geometry': geometry, 'weights': weights,
        'sourceBodyCornerNormalsPreserved': True,
        'faceFit': root['faceFit'].to_dict(),
        'materials': material_report, 'clothingMaterials': clothing_materials,
        'faceControls': controls, 'clothing': outfit['report'],
        'animations': [], 'animationPolicy': 'Player runtime procedural clips; no Uri NPC clips included.',
        'coordinatePolicy': 'Blender source metres, Z-up/-Y-front; glTF exporter converts to metres,+Y-up,+Z-front. Source armature .01 scale retained.',
        'coverage': {key: value for key, value in coverage.items() if key != 'parts'},
        'validationRemaining': ['Actual player walk/run', 'Seated driving and steering', 'Runtime coverage/morph/material adapter'],
    }
    (out / 'build_report.json').write_text(json.dumps(report, indent=2) + '\n')
    bpy.ops.wm.save_as_mainfile(filepath=str(master_path))
    bpy.ops.object.select_all(action='DESELECT')
    root.select_set(True)
    arm.select_set(True)
    for obj in meshes:
        obj.hide_set(False)
        obj.hide_render = False
        obj.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.export_scene.gltf(
        filepath=str(runtime_path), export_format='GLB', use_selection=True,
        export_yup=True, export_animations=False, export_morph=True, export_morph_animation=False,
        export_skins=True, export_all_influences=False, export_apply=False,
        export_extras=True, export_cameras=False, export_lights=False)
    data = runtime_path.read_bytes()
    size = struct.unpack_from('<I', data, 12)[0]
    gltf = json.loads(data[20:20 + size])
    summary = {
        'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest(),
        'nodes': len(gltf.get('nodes', [])), 'meshes': len(gltf.get('meshes', [])),
        'skins': len(gltf.get('skins', [])), 'joints': [len(s['joints']) for s in gltf.get('skins', [])],
        'animations': [a.get('name') for a in gltf.get('animations', [])],
        'nodeExtras': {n['name']: n['extras'] for n in gltf['nodes'] if 'extras' in n},
        'materialExtras': {m['name']: m.get('extras', {}) for m in gltf.get('materials', [])},
    }
    assert summary['skins'] == 1 and summary['joints'] == [209] and summary['meshes'] == 16
    assert summary['nodeExtras']['Rook']['avenskyRig'] == 'rook-dorian-v1'
    (out / 'glb_summary.json').write_text(json.dumps(summary, indent=2) + '\n')
    print('ROOK_EXPORT', json.dumps({k: v for k, v in summary.items() if k not in ['nodeExtras', 'materialExtras']}), flush=True)


if __name__ == '__main__':
    main()

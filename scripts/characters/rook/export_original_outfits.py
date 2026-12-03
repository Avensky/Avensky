"""Export seven licensed Dorian outfits as private donors for the live Rook rig.

blender -b --python export_original_outfits.py -- --source /private/source \
  --textures /private/decoded-clothing --output /private/rook-original-outfits

The native assemblies supply their matching cut body, clothing, UVs and binds.
The donor deliberately omits the face/hair, which belong to the current actor.
Only runtime skin weights are reduced to four normalized influences. Originals
remain untouched. Cloth maps are reconstructed from the supplied PBR channels;
the original engine material graph was not supplied.
"""
from pathlib import Path
import argparse
import hashlib
import json
import sys

import bpy

sys.path.insert(0, str(Path(__file__).resolve().parent))
from export_rook import top_four

LOOKS = [
    ('Long coat · open shirt', 'The original long coat, open shirt, jeans and shoes.'),
    ('Turtleneck · harness', 'The original turtleneck and leather harness with jeans and shoes.'),
    ('Long coat · shirt and tie', 'The original long coat, collared shirt and tie with jeans and shoes.'),
    ('Short coat · shirt and tie', 'The original short coat, collared shirt and tie with jeans and shoes.'),
    ('Long coat · turtleneck', 'The original long coat and turtleneck with jeans and shoes.'),
    ('Shirt and tie · harness', 'The original shirt, tie and leather harness with jeans and shoes.'),
    ('Open shirt · harness', 'The original open shirt and leather harness with jeans and shoes.'),
]
GROUND_LIFT = 0.04015934467315674


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def material(family, textures):
    name = 'Dorian_Original_' + family
    if bpy.data.materials.get(name):
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = False
    mat['appearanceRole'] = 'original-clothing'
    mat['originalRGBUntinted'] = True
    bs = mat.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value = (1, 1, 1, 1)
    bs.inputs['Metallic'].default_value = 0
    bs.inputs['Roughness'].default_value = .5
    bs.inputs['Specular IOR Level'].default_value = .3
    prefix = 'T_SPYMAN_Clothes1' if family == 'CLOTHES1' else 'T_SPYMAN_Clothes2_Fabric'
    for suffix, socket, color in [('BaseColor', 'Base Color', 'sRGB'),
                                  ('Roughness', 'Roughness', 'Non-Color'),
                                  ('Metallic', 'Metallic', 'Non-Color'),
                                  ('Normal', None, 'Non-Color')]:
        image = bpy.data.images.load(str(textures / f'{prefix}_{suffix}.png'), check_existing=True)
        image.colorspace_settings.name = color
        node = mat.node_tree.nodes.new('ShaderNodeTexImage')
        node.image = image
        if socket:
            mat.node_tree.links.new(node.outputs['Color'], bs.inputs[socket])
        else:
            normal = mat.node_tree.nodes.new('ShaderNodeNormalMap')
            mat.node_tree.links.new(node.outputs['Color'], normal.inputs['Color'])
            mat.node_tree.links.new(normal.outputs['Normal'], bs.inputs['Normal'])
    return mat


def clothing_piece(name):
    upper = name.upper()
    if 'BODY' in upper:
        return None
    if 'COAT_LONG' in upper or 'COAT_SHORT' in upper:
        return 'coat'
    if 'BELTS' in upper:
        return 'harness'
    if 'JEANS' in upper:
        return 'pants'
    if 'SHOES' in upper:
        return 'shoes'
    if upper.endswith('_TIE'):
        return 'collar'
    if 'TSHIRT' in upper or 'TURTLENECK' in upper:
        return 'shirt'
    raise RuntimeError('Unexpected original garment: ' + name)


def export(args, number, label, description):
    source = args.source / f'SKM_SPYMAN_{number:02d}.fbx'
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=str(source), use_image_search=False, use_anim=False,
                             automatic_bone_orientation=False)
    bpy.context.view_layer.update()
    arm = next(obj for obj in bpy.context.scene.objects if obj.type == 'ARMATURE')
    meshes = []
    for obj in list(bpy.context.scene.objects):
        if obj.type != 'MESH':
            continue
        if any(part in obj.name.upper() for part in ['HEAD', 'HAIR', 'EYE', 'BROWS', 'TEETH', 'CORNEA', 'CARUNCLE']):
            bpy.data.objects.remove(obj, do_unlink=True)
        else:
            meshes.append(obj)
    assert any('BODY' in mesh.name.upper() for mesh in meshes)
    outfit = f'dorian-original-{number:02d}'
    root = bpy.data.objects.new('DorianOriginalOutfit', None)
    bpy.context.scene.collection.objects.link(root)
    root['rookOriginalOutfit'] = outfit
    root['nativeOutfitRig'] = 'rook-dorian-v1'
    root['completeOutfit'] = True
    root['groundLiftMetres'] = GROUND_LIFT
    world = arm.matrix_world.copy()
    arm.parent = root
    arm.matrix_world = world
    root.location.z = GROUND_LIFT
    rows = []
    pieces = set()
    for obj in meshes:
        original = obj.name
        piece = clothing_piece(original)
        source_mats = [mat.name for mat in obj.data.materials]
        if piece:
            family = next((family for family in ['CLOTHES1', 'CLOTHES2']
                           if any(family in name.upper() for name in source_mats)), None)
            assert family, (original, source_mats)
            mat = material(family, args.textures)
            pieces.add(piece)
        else:
            mat = bpy.data.materials.new('Dorian_Original_Body_Use_Actor_Skin')
            mat.use_nodes = True
            mat['appearanceRole'] = 'skin'
            mat['useActorSkin'] = True
        obj.data.materials.clear()
        obj.data.materials.append(mat)
        for poly in obj.data.polygons:
            assert poly.material_index == 0
        for key in list(obj.keys()):
            del obj[key]
        for key in list(obj.data.keys()):
            del obj.data[key]
        obj['rookOriginalOutfitPart'] = True
        obj['sourceObjectName'] = original
        obj['originalOutfitId'] = outfit
        if piece:
            obj['clothingPiece'] = piece
        else:
            obj['rookOriginalBody'] = True
        obj.name = f'DorianOriginal_{number:02d}_' + original.removeprefix('SKM_SPYMAN_')
        weights = top_four(obj, arm)
        rows.append({'sourceMesh': original, 'name': obj.name, 'piece': piece,
                     'triangles': sum(len(p.vertices) - 2 for p in obj.data.polygons), 'weights': weights})
    for key in list(arm.keys()):
        del arm[key]
    for bone in arm.data.bones:
        for key in list(bone.keys()):
            del bone[key]
    root['originalPieces'] = sorted(pieces)
    root['originalMeshCount'] = len(meshes)
    bpy.context.view_layer.update()
    bpy.ops.object.select_all(action='DESELECT')
    for obj in [root, arm, *meshes]:
        obj.select_set(True)
    out = args.output / f'{outfit}.v1.glb'
    bpy.ops.export_scene.gltf(filepath=str(out), export_format='GLB', use_selection=True,
                             export_yup=True, export_extras=True, export_skins=True,
                             export_animations=False, export_all_influences=False,
                             export_influence_nb=4, export_image_format='AUTO')
    record = {'id': outfit, 'label': label, 'characterId': 'jules-okafor',
              'nativeRig': 'rook-dorian-v1', 'section': 'Original collection',
              'category': 'outfits', 'slot': 'dress', 'piece': 'coat' if 'coat' in pieces else 'shirt',
              'pieces': sorted(pieces), 'outfit': {'description': description},
              'url': f'/models/characters/male/wardrobe/dorian/{outfit}.v1.glb',
              'sha256': sha(out), 'size': out.stat().st_size}
    (args.output / f'{outfit}.report.json').write_text(json.dumps({
        **record, 'source': source.name, 'sourceSHA256': sha(source),
        'bones': len(arm.data.bones), 'meshes': rows,
        'sourceGeometryUVsNormalsPreserved': True,
        'runtimeWeights': 'Four strongest normalized influences; originals retained separately.',
        'clothingMaps': 'Supplied plain fabric base color/normal/roughness/metallic. Untinted RGB. Engine material graph not supplied.',
        'bodyMaterial': 'The live actor supplies its own current native skin material.',
    }, indent=2) + '\n')
    print('ORIGINAL_OUTFIT_EXPORTED', json.dumps(record), flush=True)
    return record


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', required=True, type=Path)
    parser.add_argument('--textures', required=True, type=Path)
    parser.add_argument('--output', required=True, type=Path)
    options = parser.parse_args(sys.argv[sys.argv.index('--') + 1:])
    options.output.mkdir(parents=True, exist_ok=True)
    records = [export(options, index, *look) for index, look in enumerate(LOOKS, 1)]
    (options.output / 'rook-original-outfits.json').write_text(json.dumps(records, indent=2) + '\n')

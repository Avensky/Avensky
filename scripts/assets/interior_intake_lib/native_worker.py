"""Read-only, bounded native Blender intake worker.

Invoke with Blender --background --factory-startup --disable-autoexec --threads 2
--python native_worker.py -- --source input.blend --output stage --source-root root
[--archived-source] [--preview].  --archived-source is for a validated extraction
whose complete member fingerprint is in the parent's cache key.  Raw .blend
inputs never pass automatically when they require unpacked dependencies.

Writes result.json and native-audit.json; optional preview.png is a neutral,
uncut Workbench overview, not an original-shader or semantic review.  Source
files are never saved, relinked, unpacked, repaired or exported.  Only base mesh
topology is counted: modifiers, instances and other evaluated geometry require
review.  The parent owns process timeout, memory/storage limits and Blender
executable/version hashing.  Run this script in a disposable Blender process.
"""
from pathlib import Path
from collections import Counter
import argparse
import hashlib
import json
import math
import re
import sys
import traceback

import bpy
import numpy as np
from mathutils import Vector


MAX_MESH_VERTICES = 5_000_000
MAX_PREVIEW_TRIANGLES = 2_000_000
MAX_PREVIEW_OBJECTS = 2_000


def sha_file(path):
    digest = hashlib.sha256()
    with Path(path).open('rb') as stream:
        for data in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(data)
    return digest.hexdigest()


def write_json(path, data):
    temporary = path.with_name(path.name + '.tmp')
    temporary.write_text(json.dumps(data, indent=2, allow_nan=False) + '\n', encoding='utf-8')
    temporary.replace(path)


def clean(value):
    """Keep damaged numeric evidence JSON-safe without claiming it is finite."""
    if isinstance(value, dict):
        return {str(k): clean(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [clean(v) for v in value]
    if isinstance(value, np.generic):
        return clean(value.item())
    if isinstance(value, float) and not math.isfinite(value):
        return str(value)
    return value


def inside(path, root):
    try:
        path.relative_to(root)
        return True
    except ValueError:
        return False


def collection_values(collection, field, width=1, dtype=np.float32):
    data = np.empty(len(collection) * width, dtype=dtype)
    if data.size:
        collection.foreach_get(field, data)
    return data.reshape((-1, width)) if width > 1 else data


def vector_stats(values):
    finite = np.isfinite(values).all(axis=1)
    zero = finite & (np.linalg.norm(np.where(np.isfinite(values), values, 0), axis=1) < 1e-12)
    return {'rows': len(values), 'nonfinite_rows': int((~finite).sum()),
            'nonfinite_scalars': int((~np.isfinite(values)).sum()),
            'zero_length_rows': int(zero.sum())}


def aggregate_bounds(rows):
    boxes = [row['bounds_world_source_units'] for row in rows
             if row.get('in_active_scene') and row.get('bounds_world_source_units')]
    if not boxes:
        return None
    low = np.min([box['min'] for box in boxes], axis=0)
    high = np.max([box['max'] for box in boxes], axis=0)
    return {'min': low.tolist(), 'max': high.tolist(), 'extent': (high - low).tolist()}


def inspect_dependencies(root, archived, issues):
    records, images, seen = [], [], {}

    def external(raw, kind, name, library=None):
        if not raw or raw == '<builtin>':
            if not raw:
                issues.append(f'{kind} {name}: external reference has no path')
            return
        try:
            resolved = Path(bpy.path.abspath(raw, library=library)).resolve()
        except Exception as error:
            issues.append(f'{kind} {name}: cannot resolve dependency: {error}')
            return
        key = str(resolved)
        if key in seen:
            seen[key]['references'].append({'kind': kind, 'name': name})
            return
        row = {'path': key, 'sha256': None, 'references': [{'kind': kind, 'name': name}],
               'within_source_root': inside(resolved, root)}
        seen[key] = row
        records.append(row)
        tokenized = any(token in raw for token in ('<UDIM>', '<UVTILE>', '####', '%04d'))
        foreign_drive = bool(re.match(r'^[A-Za-z]:[\\/]', raw)) and sys.platform != 'win32'
        if not row['within_source_root'] or foreign_drive:
            row['status'] = 'outside_source_root'
            issues.append(f'{kind} {name}: unpacked dependency is outside source-root')
        elif tokenized:
            row['status'] = 'pattern_requires_review'
            issues.append(f'{kind} {name}: sequence/tile dependency needs explicit review')
        elif not resolved.is_file():
            row['status'] = 'missing'
            issues.append(f'{kind} {name}: required unpacked dependency is missing')
        else:
            row['sha256'] = sha_file(resolved)
            row['bytes'] = resolved.stat().st_size
            row['path_from_source_root'] = resolved.relative_to(root).as_posix()
            row['status'] = 'covered_archive_sidecar' if archived else 'raw_external_requires_review'
            if not archived:
                issues.append(f'{kind} {name}: raw .blend unpacked dependency requires review')

    for image in bpy.data.images:
        packed_items = [item.packed_file for item in getattr(image, 'packed_files', [])]
        if not packed_items and getattr(image, 'packed_file', None):
            packed_items = [image.packed_file]
        packed_bytes = sum(item.size for item in packed_items)
        row = {'name': image.name, 'source': image.source, 'filepath': image.filepath,
               'packed_bytes': packed_bytes, 'packed': bool(packed_bytes),
               'packed_sha256': [hashlib.sha256(item.data).hexdigest() for item in packed_items],
               'users': image.users, 'has_data': bool(image.has_data)}
        # Do not load a missing/untrusted external image just to obtain dimensions.
        if packed_bytes or image.source in ('GENERATED', 'VIEWER'):
            row['dimensions'] = list(image.size)
        if image.source in ('SEQUENCE', 'MOVIE', 'TILED'):
            issues.append(f'Image {image.name}: time/tile completeness is not automatically validated')
        if image.source in ('FILE', 'SEQUENCE', 'MOVIE', 'TILED') and not packed_bytes:
            external(image.filepath, 'image', image.name, image.library)
        images.append(row)
    for library in bpy.data.libraries:
        if not getattr(library, 'packed_file', None):
            external(library.filepath, 'library', library.name, getattr(library, 'parent', None))
    for kind in ('fonts', 'sounds', 'movieclips', 'volumes', 'cache_files'):
        for item in getattr(bpy.data, kind, []):
            path = getattr(item, 'filepath', '')
            if path and path != '<builtin>' and not getattr(item, 'packed_file', None):
                external(path, kind, item.name, getattr(item, 'library', None))
    # Catch Blender-known path references not covered by the explicit categories.
    # Packed resources are excluded; unresolved patterns remain review-required.
    try:
        for raw in bpy.utils.blend_paths(absolute=True, packed=False):
            if raw and raw != '<builtin>':
                external(raw, 'blend_reference', 'Blender path inventory')
    except Exception as error:
        issues.append(f'Complete Blender dependency-path inventory unavailable: {error}')
    return records, images


def inspect_scene(issues):
    active = bpy.context.scene
    active_members = {obj.as_pointer() for obj in active.objects}
    mesh_rows, mesh_cache = [], {}
    for mesh in bpy.data.meshes:
        loops = collection_values(mesh.polygons, 'loop_total', dtype=np.int32)
        row = {'name': mesh.name, 'vertices': len(mesh.vertices), 'polygons': len(mesh.polygons),
               'loops': len(mesh.loops), 'triangles_topology': int(np.maximum(loops - 2, 0).sum()),
               'material_slots': len(mesh.materials), 'uv_layers': len(mesh.uv_layers),
               'shape_keys': bool(mesh.shape_keys), 'numeric_check': 'pending'}
        if len(mesh.vertices) > MAX_MESH_VERTICES:
            row['numeric_check'] = 'skipped_vertex_guard'
            issues.append(f'Mesh {mesh.name}: exceeds {MAX_MESH_VERTICES:,}-vertex numeric audit guard')
        else:
            try:
                positions = collection_values(mesh.vertices, 'co', 3)
                row['positions'] = {'rows': len(positions),
                                    'nonfinite_rows': int((~np.isfinite(positions).all(axis=1)).sum())}
                for label, coll, field in [('vertex_normals', mesh.vertices, 'normal'),
                                           ('polygon_normals', mesh.polygons, 'normal'),
                                           ('corner_normals', mesh.corner_normals, 'vector')]:
                    row[label] = vector_stats(collection_values(coll, field, 3))
                    if row[label]['nonfinite_rows']:
                        issues.append(f'Mesh {mesh.name}: nonfinite {label}')
                if row['positions']['nonfinite_rows']:
                    issues.append(f'Mesh {mesh.name}: nonfinite positions')
                zero_corner = row['corner_normals']['zero_length_rows']
                if zero_corner:
                    issues.append(f'Mesh {mesh.name}: {zero_corner} zero-length corner normals need export review')
                if len(mesh.loops) and not row['corner_normals']['rows']:
                    issues.append(f'Mesh {mesh.name}: corner normals were unavailable')
                row['nonfinite_uv_rows'] = 0
                for layer in mesh.uv_layers:
                    uv = collection_values(layer.data, 'uv', 2)
                    row['nonfinite_uv_rows'] += int((~np.isfinite(uv).all(axis=1)).sum())
                if row['nonfinite_uv_rows']:
                    issues.append(f'Mesh {mesh.name}: nonfinite UV coordinates')
                row['numeric_check'] = 'checked_base_positions_and_normals'
            except Exception as error:
                row['numeric_check'] = 'failed'
                row['numeric_error'] = str(error)
                issues.append(f'Mesh {mesh.name}: numeric check failed: {error}')
        mesh_rows.append(row)
        mesh_cache[mesh.as_pointer()] = row
    objects = []
    for obj in bpy.data.objects:
        matrix = np.asarray(obj.matrix_world, dtype=np.float64)
        finite_matrix = bool(np.isfinite(matrix).all())
        mods = [{'name': mod.name, 'type': mod.type, 'show_viewport': mod.show_viewport,
                 'show_render': mod.show_render} for mod in obj.modifiers]
        row = {'name': obj.name, 'type': obj.type, 'in_active_scene': obj.as_pointer() in active_members,
               'data_name': obj.data.name if obj.data else None, 'hide_render': bool(obj.hide_render),
               'matrix_world_finite': finite_matrix, 'matrix_world': matrix.tolist(),
               'modifiers': mods, 'constraints': len(obj.constraints),
               'animation_data': bool(obj.animation_data), 'rigid_body': bool(obj.rigid_body),
               'instance_type': obj.instance_type, 'bounds_world_source_units': None}
        if not finite_matrix:
            issues.append(f'Object {obj.name}: nonfinite world transform')
        if mods:
            issues.append(f'Object {obj.name}: modifier output is not evaluated by the base-mesh audit')
        if obj.instance_type != 'NONE':
            issues.append(f'Object {obj.name}: object/collection instances require evaluated review')
        if obj.animation_data or obj.constraints:
            issues.append(f'Object {obj.name}: animation/constraints require evaluated review')
        if obj.type == 'MESH':
            info = mesh_cache[obj.data.as_pointer()]
            row['base_triangles'] = info['triangles_topology']
            row['material_slots'] = [slot.material.name if slot.material else None for slot in obj.material_slots]
            material_indices = collection_values(obj.data.polygons, 'material_index', dtype=np.int32)
            valid_material = np.asarray([slot.material is not None for slot in obj.material_slots], dtype=bool)
            assigned = np.zeros(len(material_indices), dtype=bool)
            good = (material_indices >= 0) & (material_indices < len(valid_material))
            assigned[good] = valid_material[material_indices[good]]
            row['unassigned_material_polygons'] = int((~assigned).sum())
            if row['unassigned_material_polygons']:
                issues.append(f'Object {obj.name}: unassigned material polygons')
            if obj.data.shape_keys:
                issues.append(f'Object {obj.name}: shape-key output requires evaluated review')
            if finite_matrix and len(obj.data.vertices) <= MAX_MESH_VERTICES and len(obj.data.vertices):
                coordinates = collection_values(obj.data.vertices, 'co', 3)
                if np.isfinite(coordinates).all():
                    points = coordinates @ matrix[:3, :3].T + matrix[:3, 3]
                    if np.isfinite(points).all():
                        low, high = points.min(axis=0), points.max(axis=0)
                        row['bounds_world_source_units'] = {'min': low.tolist(), 'max': high.tolist(),
                                                            'extent': (high - low).tolist()}
                    else:
                        issues.append(f'Object {obj.name}: nonfinite transformed coordinates')
        elif obj.type not in ('EMPTY', 'CAMERA', 'LIGHT'):
            issues.append(f'Object {obj.name}: non-mesh {obj.type} geometry requires review')
        objects.append(row)
    scenes = [{'name': scene.name, 'object_count': len(scene.objects),
               'unit_system': scene.unit_settings.system, 'scale_length': scene.unit_settings.scale_length,
               'length_unit': scene.unit_settings.length_unit} for scene in bpy.data.scenes]
    if len(scenes) != 1:
        issues.append('Multiple scenes require active-scene selection review')
    return objects, mesh_rows, scenes


def preview_scene(output, metrics, objects, requested, issues):
    if not requested:
        return {'status': 'not_requested', 'generated': False}
    if issues:
        return {'status': 'skipped', 'generated': False,
                'reason': 'Native review issues must be resolved before an automatic overview.'}
    if (metrics['base_triangles_active_scene_placements'] > MAX_PREVIEW_TRIANGLES
            or len(objects) > MAX_PREVIEW_OBJECTS):
        return {'status': 'skipped', 'generated': False, 'reason': 'Bounded overview cost guard exceeded.'}
    bounds = metrics['base_world_bounds_blender_xyz']
    if not bounds or max(bounds['extent']) <= 0:
        return {'status': 'skipped', 'generated': False, 'reason': 'No finite nonempty mesh bounds.'}
    try:
        scene = bpy.context.scene
        scene.render.engine = 'BLENDER_WORKBENCH'
        scene.render.threads_mode = 'FIXED'
        scene.render.threads = 2
        scene.render.resolution_x = 800
        scene.render.resolution_y = 600
        scene.render.resolution_percentage = 100
        scene.render.pixel_aspect_x = 1.0
        scene.render.pixel_aspect_y = 1.0
        scene.render.image_settings.file_format = 'PNG'
        scene.render.image_settings.color_mode = 'RGBA'
        scene.render.film_transparent = False
        scene.use_nodes = False
        scene.render.use_sequencer = False
        shading = scene.display.shading
        shading.light = 'STUDIO'
        shading.color_type = 'MATERIAL'
        shading.background_type = 'VIEWPORT'
        shading.background_color = (0.88, 0.89, 0.91)
        shading.show_shadows = True
        shading.show_cavity = False
        shading.show_specular_highlight = True
        scene.display.render_aa = '8'
        center = Vector([(a + b) * 0.5 for a, b in zip(bounds['min'], bounds['max'])])
        radius = max(float(np.linalg.norm(bounds['extent'])) * 0.5, 0.001)
        camera_data = bpy.data.cameras.new('INTAKE_OVERVIEW_CAMERA')
        camera = bpy.data.objects.new('INTAKE_OVERVIEW_CAMERA', camera_data)
        scene.collection.objects.link(camera)
        camera.location = center + Vector((1.0, -1.25, 1.0)).normalized() * radius * 4.0
        camera.rotation_euler = (center - camera.location).to_track_quat('-Z', 'Y').to_euler()
        camera_data.type = 'ORTHO'
        # Blender's landscape orthographic scale spans image width. Account for
        # the image aspect so the bounding sphere also fits vertically.
        aspect = scene.render.resolution_x / scene.render.resolution_y
        camera_data.ortho_scale = radius * 2.3 * max(1.0, aspect)
        camera_data.clip_start = max(radius * 0.001, 0.00001)
        camera_data.clip_end = radius * 12.0
        scene.camera = camera
        scene.render.filepath = str(output / 'preview.png')
        bpy.ops.render.render(write_still=True)
        preview = output / 'preview.png'
        if not preview.is_file():
            raise RuntimeError('Render did not produce preview.png')
        return {'status': 'generated', 'generated': True, 'path': 'preview.png',
                'sha256': sha_file(preview), 'width': 800, 'height': 600,
                'scope': 'Uncut base-scene Workbench overview with neutral lighting and material display colors; source shaders/textures, semantics and internal visibility are not validated.'}
    except Exception as error:
        return {'status': 'failed', 'generated': False, 'reason': f'{type(error).__name__}: {error}'}


def run(source, output, root, archived=False, preview=False):
    output.mkdir(parents=True, exist_ok=True)
    result = {'status': 'review_required', 'reason': 'Native audit has not completed.',
              'source_sha256': None, 'metrics': {}, 'dependencies': [],
              'game_ready': False, 'semantic_review': 'pending',
              'preview': {'status': 'not_requested' if not preview else 'not_generated', 'generated': False}}
    issues, source_hash = [], None
    try:
        if source.suffix.lower() != '.blend' or not source.is_file():
            raise ValueError('Source must be an existing .blend file')
        if not inside(source, root):
            raise ValueError('Source is outside declared source-root')
        if inside(output, root):
            raise ValueError('Output stage must be outside source-root')
        source_hash = sha_file(source)
        result['source_sha256'] = source_hash
        bpy.context.preferences.filepaths.use_scripts_auto_execute = False
        bpy.ops.wm.open_mainfile(filepath=str(source), load_ui=False, use_scripts=False)
        dependencies, images = inspect_dependencies(root, archived, issues)
        result['dependencies'] = dependencies
        objects, meshes, scenes = inspect_scene(issues)
        scene_meshes = [row for row in objects if row['in_active_scene'] and row['type'] == 'MESH']
        metrics = {
            'source_bytes': source.stat().st_size, 'source_sha256': source_hash,
            'blender_runtime_version': bpy.app.version_string, 'blend_saved_version': list(bpy.data.version),
            'active_scene': bpy.context.scene.name, 'scene_count': len(scenes),
            'object_count_all_datablocks': len(objects), 'object_types': dict(Counter(row['type'] for row in objects)),
            'mesh_datablocks': len(meshes), 'active_scene_mesh_objects': len(scene_meshes),
            'base_triangles_unique_mesh_datablocks': sum(row['triangles_topology'] for row in meshes),
            'base_triangles_active_scene_placements': sum(row['base_triangles'] for row in scene_meshes),
            'base_world_bounds_blender_xyz': aggregate_bounds(objects), 'bounds_units': 'uncalibrated source units; Blender XYZ, Z up',
            'human_scale_verified': False, 'evaluated_geometry_counted': False,
            'materials': len(bpy.data.materials), 'images': len(images),
            'packed_images': sum(row['packed'] for row in images),
            'packed_image_bytes': sum(row['packed_bytes'] for row in images),
            'unassigned_material_polygons_active_scene': sum(row['unassigned_material_polygons'] for row in scene_meshes),
            'nonfinite_position_rows': sum(row.get('positions', {}).get('nonfinite_rows', 0) for row in meshes),
            'nonfinite_normal_rows': sum(row.get(label, {}).get('nonfinite_rows', 0) for row in meshes
                                         for label in ('vertex_normals', 'polygon_normals', 'corner_normals')),
            'nonfinite_uv_rows': sum(row.get('nonfinite_uv_rows', 0) for row in meshes),
            'zero_corner_normal_rows': sum(row.get('corner_normals', {}).get('zero_length_rows', 0) for row in meshes),
            'numeric_unchecked_meshes': sum(row['numeric_check'] != 'checked_base_positions_and_normals' for row in meshes),
            'nonfinite_transform_objects': sum(not row['matrix_world_finite'] for row in objects),
            'modifier_count': sum(len(row['modifiers']) for row in objects),
            'action_count': len(bpy.data.actions), 'shape_key_meshes': sum(row['shape_keys'] for row in meshes),
            'constraint_objects': sum(bool(row['constraints']) for row in objects),
            'rigid_body_objects': sum(row['rigid_body'] for row in objects),
            'linked_libraries': len(bpy.data.libraries),
            'missing_dependencies': sum(row['status'] == 'missing' for row in dependencies),
            'outside_root_dependencies': sum(row['status'] == 'outside_source_root' for row in dependencies),
            'dependency_files': len(dependencies), 'archived_source': bool(archived),
            'text_datablocks': len(bpy.data.texts), 'scripts_auto_execute': False,
        }
        if not scene_meshes or not metrics['base_triangles_active_scene_placements']:
            issues.append('Active scene contains no nonempty mesh placements')
        result['metrics'] = metrics
        result['preview'] = preview_scene(output, metrics, objects, preview, issues)
        final_source_hash = sha_file(source)
        if source_hash != final_source_hash:
            issues.append('Source file changed during read-only audit')
        metrics['source_unchanged'] = source_hash == final_source_hash
        issues = list(dict.fromkeys(issues))
        result['issues'] = issues
        if not issues:
            result.update(status='audited_native', reason='Base mesh, numeric and bounded dependency checks passed; semantic, scale, host and runtime review remain.')
        else:
            result['reason'] = f'{len(issues)} native review issue(s); see issues and native-audit.json. No source changes applied.'
        audit = {'source_path': str(source), 'source_root': str(root), 'source_sha256': source_hash,
                 'metrics': metrics, 'scenes': scenes, 'objects': objects, 'meshes': meshes,
                 'images': images, 'dependencies': dependencies, 'issues': issues,
                 'method': 'Base topology = sum(max(polygon.loop_total - 2, 0)); object placements include hidden active-scene meshes. Actual base vertex bounds; no modifier/instance evaluation. Auto-execution disabled; no source save/export/repair.',
                 'limits': 'Numeric audit does not establish component identity, original-shader appearance, physical scale, collision, interactions or live performance.'}
        write_json(output / 'native-audit.json', clean(audit))
    except Exception as error:
        result['status'] = 'review_required'
        result['reason'] = f'{type(error).__name__}: {error}'
        result['issues'] = list(dict.fromkeys(issues))
        if source_hash and source.is_file():
            result['source_unchanged'] = sha_file(source) == source_hash
        (output / 'error.txt').write_text(traceback.format_exc(), encoding='utf-8')
    write_json(output / 'result.json', clean(result))
    print(json.dumps({'status': result['status'], 'reason': result['reason'],
                      'result': str(output / 'result.json')}), flush=True)
    return result


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--source-root', type=Path, required=True)
    parser.add_argument('--archived-source', action='store_true',
                        help='Validated archive extraction; parent cache covers all sidecars.')
    parser.add_argument('--preview', action='store_true')
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    args = parser.parse_args(argv)
    run(args.source.resolve(), args.output.resolve(), args.source_root.resolve(),
        archived=args.archived_source, preview=args.preview)

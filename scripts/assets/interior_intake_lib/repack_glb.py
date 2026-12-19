#!/usr/bin/env python3
"""Conservative, lossless resource repack for this embedded GLB interior pack.

All original resource metadata, including resource names/extras, participates in
equivalence. Unknown extensions are rejected rather than broadly remapped.
Every source node and geometry placement is retained. No decimation or instancing.
"""
from __future__ import annotations

import argparse
import copy
import json
import struct
from collections import Counter
from pathlib import Path

import numpy as np

from audit_glb import Audit, canonical, csv_write, json_write, sha

ALLOWED_EXTENSIONS = {'KHR_materials_specular', 'KHR_materials_ior'}
RESOURCE_KEYS = ('bufferViews', 'accessors', 'images', 'samplers', 'textures', 'materials', 'meshes')


def remap_list(items):
    """Only completely identical JSON objects merge, names and extras included."""
    result, mapping, seen = [], [], {}
    for item in items:
        key = canonical(item)
        if key not in seen:
            seen[key] = len(result)
            result.append(item)
        mapping.append(seen[key])
    return result, mapping


def require_supported(doc):
    if len(doc.get('buffers', [])) != 1 or 'uri' in doc['buffers'][0]:
        raise ValueError('Repack requires exactly one embedded buffer')
    if any('bufferView' not in im for im in doc.get('images', [])):
        raise ValueError('Repack requires embedded bufferView images')
    def walk(value):
        if isinstance(value, dict):
            for key, item in value.items():
                if key == 'extensions' and set(item) - ALLOWED_EXTENSIONS:
                    raise ValueError(f'Unsupported extension: {set(item) - ALLOWED_EXTENSIONS}')
                if key in ('extensionsUsed', 'extensionsRequired') and set(item) - ALLOWED_EXTENSIONS:
                    raise ValueError(f'Unsupported declared extension: {set(item) - ALLOWED_EXTENSIONS}')
                walk(item)
        elif isinstance(value, list):
            for item in value:
                walk(item)
    walk(doc)
    # This pack has no user-defined metadata. Refuse to infer index semantics in extras.
    def reject_extras(value):
        if isinstance(value, dict):
            if 'extras' in value:
                raise ValueError('User-defined extras require separate index-semantics review')
            for item in value.values():
                reject_extras(item)
        elif isinstance(value, list):
            for item in value:
                reject_extras(item)
    reject_extras(doc)


def remap_material(value, textures):
    if isinstance(value, list):
        return [remap_material(v, textures) for v in value]
    if not isinstance(value, dict):
        return value
    result = {}
    for key, item in value.items():
        if key.endswith('Texture') and isinstance(item, dict) and 'index' in item:
            result[key] = copy.deepcopy(item)
            result[key]['index'] = textures[item['index']]
        else:
            result[key] = remap_material(item, textures)
    return result


def remap_mesh(mesh, accessors, materials):
    result = copy.deepcopy(mesh)
    for primitive in result.get('primitives', []):
        primitive['attributes'] = {k: accessors[v] for k, v in primitive.get('attributes', {}).items()}
        if 'indices' in primitive:
            primitive['indices'] = accessors[primitive['indices']]
        if 'material' in primitive:
            primitive['material'] = materials[primitive['material']]
        for target in primitive.get('targets', []):
            for key, index in target.items():
                target[key] = accessors[index]
    return result


def repack(source):
    doc = copy.deepcopy(source.doc)
    require_supported(doc)
    maps = {}
    packed = bytearray()
    payloads = {}
    views = []
    for i, view in enumerate(doc.get('bufferViews', [])):
        payload = source.view_bytes(i, f'bufferViews[{i}]')
        fingerprint = sha(payload)
        key = (fingerprint, len(payload))
        if key in payloads:
            start = payloads[key]
            if bytes(packed[start:start + len(payload)]) != payload:
                raise ValueError('Hash collision encountered; refusing deduplication')
        else:
            packed.extend(b'\0' * ((-len(packed)) % 4))
            start = len(packed)
            packed.extend(payload)
            payloads[key] = start
        new_view = copy.deepcopy(view)
        new_view['buffer'] = 0
        new_view['byteOffset'] = start
        views.append(new_view)
    doc['bufferViews'], maps['bufferViews'] = remap_list(views)
    accessors = copy.deepcopy(doc.get('accessors', []))
    for a in accessors:
        if 'bufferView' in a:
            a['bufferView'] = maps['bufferViews'][a['bufferView']]
        for child in ('indices', 'values'):
            if child in a.get('sparse', {}):
                v = a['sparse'][child]
                v['bufferView'] = maps['bufferViews'][v['bufferView']]
    doc['accessors'], maps['accessors'] = remap_list(accessors)
    images = copy.deepcopy(doc.get('images', []))
    for im in images:
        im['bufferView'] = maps['bufferViews'][im['bufferView']]
    doc['images'], maps['images'] = remap_list(images)
    doc['samplers'], maps['samplers'] = remap_list(copy.deepcopy(doc.get('samplers', [])))
    textures = copy.deepcopy(doc.get('textures', []))
    for t in textures:
        if 'source' in t:
            t['source'] = maps['images'][t['source']]
        if 'sampler' in t:
            t['sampler'] = maps['samplers'][t['sampler']]
    doc['textures'], maps['textures'] = remap_list(textures)
    mats = [remap_material(m, maps['textures']) for m in doc.get('materials', [])]
    doc['materials'], maps['materials'] = remap_list(mats)
    meshes = [remap_mesh(m, maps['accessors'], maps['materials']) for m in doc.get('meshes', [])]
    doc['meshes'], maps['meshes'] = remap_list(meshes)
    for n in doc.get('nodes', []):
        if 'mesh' in n:
            n['mesh'] = maps['meshes'][n['mesh']]
    for skin in doc.get('skins', []):
        if 'inverseBindMatrices' in skin:
            skin['inverseBindMatrices'] = maps['accessors'][skin['inverseBindMatrices']]
    for animation in doc.get('animations', []):
        for sampler in animation.get('samplers', []):
            sampler['input'] = maps['accessors'][sampler['input']]
            sampler['output'] = maps['accessors'][sampler['output']]
    # Do not introduce empty arrays that were absent from the source JSON.
    for key in RESOURCE_KEYS:
        if key not in source.doc:
            doc.pop(key, None)
    doc['buffers'][0]['byteLength'] = len(packed)
    data_json = json.dumps(doc, separators=(',', ':'), ensure_ascii=False, allow_nan=False).encode('utf-8')
    data_json += b' ' * ((-len(data_json)) % 4)
    packed.extend(b'\0' * ((-len(packed)) % 4))
    size = 12 + 8 + len(data_json) + 8 + len(packed)
    raw = (struct.pack('<4sII', b'glTF', 2, size) + struct.pack('<II', len(data_json), 0x4e4f534a)
           + data_json + struct.pack('<II', len(packed), 0x004e4942) + bytes(packed))
    return raw, doc, maps, len(payloads)


def verify(source, target, expected_doc, maps, before, after):
    checks = Counter()
    if target.doc != expected_doc:
        raise AssertionError('Serialized target JSON differs from intended remapping')
    if source.path.read_bytes() != source.raw:
        raise AssertionError('Source changed during repack')
    checks['source_unchanged'] = 1
    if after['validation_errors'] or after['validation_warnings']:
        raise AssertionError('Target did not pass scoped audit')
    for oi, ni in enumerate(maps['bufferViews']):
        if source.view_bytes(oi, 'source') != target.view_bytes(ni, 'target'):
            raise AssertionError(f'BufferView payload mismatch {oi}->{ni}')
        old = {k: v for k, v in source.doc['bufferViews'][oi].items() if k not in ('buffer', 'byteOffset')}
        new = {k: v for k, v in target.doc['bufferViews'][ni].items() if k not in ('buffer', 'byteOffset')}
        if old != new:
            raise AssertionError(f'BufferView metadata mismatch {oi}->{ni}')
        checks['buffer_view_payloads_exact'] += 1
    for oi, ni in enumerate(maps['accessors']):
        old, new = source.accessor(oi), target.accessor(ni)
        if old.dtype != new.dtype or old.shape != new.shape or old.tobytes() != new.tobytes():
            raise AssertionError(f'Decoded accessor mismatch {oi}->{ni}')
        old_meta = copy.deepcopy(source.doc['accessors'][oi])
        if 'bufferView' in old_meta:
            old_meta['bufferView'] = maps['bufferViews'][old_meta['bufferView']]
        for child in ('indices', 'values'):
            if child in old_meta.get('sparse', {}):
                data = old_meta['sparse'][child]
                data['bufferView'] = maps['bufferViews'][data['bufferView']]
        if old_meta != target.doc['accessors'][ni]:
            raise AssertionError(f'Accessor metadata mismatch {oi}->{ni}')
        checks['decoded_accessors_bit_exact'] += 1
    for oi, ni in enumerate(maps['images']):
        old, new = source.image_rows[oi], target.image_rows[ni]
        for key in ('encoded_sha256', 'encoded_bytes', 'width', 'height', 'rgba8_pixel_sha256', 'mime_type', 'name'):
            if old.get(key) != new.get(key):
                raise AssertionError(f'Image mismatch {oi}->{ni}: {key}')
        checks['encoded_and_decoded_images_exact'] += 1
    for oi, ni in enumerate(maps['textures']):
        if source.texture_descriptor(oi, 'source') != target.texture_descriptor(ni, 'target'):
            raise AssertionError(f'Resolved texture mismatch {oi}->{ni}')
        checks['resolved_textures_exact'] += 1
    for oi, ni in enumerate(maps['materials']):
        if remap_material(source.doc['materials'][oi], maps['textures']) != target.doc['materials'][ni]:
            raise AssertionError(f'Material JSON mismatch {oi}->{ni}')
        if source.material_rows[oi]['material_resource_sha256'] != target.material_rows[ni]['material_resource_sha256']:
            raise AssertionError(f'Resolved material mismatch {oi}->{ni}')
        checks['resolved_materials_exact'] += 1
    for oi, ni in enumerate(maps['meshes']):
        if remap_mesh(source.doc['meshes'][oi], maps['accessors'], maps['materials']) != target.doc['meshes'][ni]:
            raise AssertionError(f'Mesh metadata/primitive mismatch {oi}->{ni}')
        old, new = source.mesh_rows[oi], target.mesh_rows[ni]
        for key in ('geometry_sha256', 'render_resource_sha256', 'triangles', 'primitive_count', 'name'):
            if old[key] != new[key]:
                raise AssertionError(f'Mesh content mismatch {oi}->{ni}: {key}')
        checks['resolved_meshes_exact'] += 1
        checks['primitive_resources_exact'] += old['primitive_count']
    for oi, old in enumerate(source.doc.get('nodes', [])):
        expected = copy.deepcopy(old)
        if 'mesh' in expected:
            expected['mesh'] = maps['meshes'][expected['mesh']]
        if expected != target.doc['nodes'][oi]:
            raise AssertionError(f'Node name/transform/hierarchy mismatch {oi}')
        checks['node_records_exact_except_equivalent_mesh_index'] += 1
    if len(source.node_rows) != len(target.node_rows):
        raise AssertionError('Node placement count changed')
    for old, new in zip(source.node_rows, target.node_rows):
        for key in ('node_index', 'gltf_scene_index', 'name', 'parent_node', 'local_matrix_column_major',
                    'world_matrix_column_major', 'world_bounds', 'triangles', 'primitive_instances',
                    'mesh_geometry_sha256', 'mesh_render_resource_sha256', 'children'):
            if old.get(key) != new.get(key):
                raise AssertionError(f'World placement mismatch node {old["node_index"]}: {key}')
        checks['world_node_geometry_bounds_transforms_exact'] += 1
    for key in ('scenes', 'scene', 'asset', 'cameras', 'extensionsUsed', 'extensionsRequired'):
        if source.doc.get(key) != target.doc.get(key):
            raise AssertionError(f'Top-level preserved field changed: {key}')
    for key in ('node_count', 'primitive_instances_default_scene', 'triangles_node_placements_default_scene',
                'world_bounds_source_units', 'animation_count', 'skin_count', 'camera_count'):
        if before[key] != after[key]:
            raise AssertionError(f'Summary invariant changed: {key}')
    checks['scene_graph_and_declared_extensions_exact'] = 1
    checks['placed_triangle_and_primitive_counts_exact'] = 1
    return dict(checks)

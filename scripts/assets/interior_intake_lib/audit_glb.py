#!/usr/bin/env python3
"""Read-only GLB 2 inventory. Requires numpy and Pillow; never invokes asset code.

Source units and source node names are preserved. Resource/primitive counts are
not live draw calls; RGBA8+mips is a sizing model, not measured GPU allocation.
"""
from __future__ import annotations

import argparse
import base64
import csv
import hashlib
import io
import json
import math
import struct
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
from PIL import Image

COMPONENTS = {5120: ('i1', 1), 5121: ('u1', 1), 5122: ('<i2', 2),
              5123: ('<u2', 2), 5125: ('<u4', 4), 5126: ('<f4', 4)}
COUNTS = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4,
          'MAT2': 4, 'MAT3': 9, 'MAT4': 16}


def sha(b):
    return hashlib.sha256(b).hexdigest()


def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(',', ':'), allow_nan=False)


def digest(value):
    return sha(canonical(value).encode())


def csv_write(path, rows):
    if not rows:
        path.write_text('', encoding='utf-8')
        return
    fields = list(dict.fromkeys(k for r in rows for k in r))
    with path.open('w', newline='', encoding='utf-8') as f:
        w = csv.DictWriter(f, fieldnames=fields)
        w.writeheader()
        for row in rows:
            w.writerow({k: canonical(v) if isinstance(v, (dict, list)) else v
                        for k, v in row.items()})


def json_write(path, value):
    path.write_text(json.dumps(value, indent=2, allow_nan=False) + '\n', encoding='utf-8')


def mip_bytes(w, h):
    result = 0
    while True:
        result += w * h * 4
        if w == h == 1:
            return result
        w, h = max(1, w // 2), max(1, h // 2)


def span_union(intervals):
    total = 0
    end = -1
    for a, b in sorted(intervals):
        total += max(0, b - max(a, end))
        end = max(end, b)
    return total


def triangles(mode, count):
    return count // 3 if mode == 4 else max(0, count - 2) if mode in (5, 6) else 0


def finite_bounds(lo, hi):
    if lo is None:
        return None
    return {'min': [float(x) for x in lo], 'max': [float(x) for x in hi],
            'extent': [float(x) for x in hi - lo]}


class Audit:
    def __init__(self, path, archive):
        self.path = path
        self.name = path.parents[1].name
        self.archive = archive
        self.issues = []
        self.raw = path.read_bytes()
        self.doc = {}
        self.buffers = []
        self.cache = {}
        self.accessor_rows = []
        self.image_rows = []
        self.material_rows = []
        self.primitive_rows = []
        self.mesh_rows = []
        self.node_rows = []
        self.used_meshes = set()
        self.primitive_lookup = {}
        self.parse_glb()

    def issue(self, severity, code, location, message):
        self.issues.append({'scene': self.name, 'severity': severity, 'code': code,
                            'location': location, 'message': message})

    def ref(self, key, index, location, optional=False):
        if optional and index is None:
            return None
        a = self.doc.get(key, [])
        if not isinstance(index, int) or isinstance(index, bool) or not 0 <= index < len(a):
            self.issue('error', 'invalid_reference', location, f'{key} index {index!r}')
            return None
        return a[index]

    def parse_glb(self):
        if len(self.raw) < 12:
            raise ValueError('Short GLB header')
        magic, version, length = struct.unpack_from('<4sII', self.raw)
        if magic != b'glTF' or version != 2:
            raise ValueError('Expected GLB 2')
        if length != len(self.raw):
            self.issue('error', 'glb_length', 'header', f'{length} declared vs {len(self.raw)} actual')
        chunks = []
        offset = 12
        while offset + 8 <= len(self.raw):
            size, typ = struct.unpack_from('<II', self.raw, offset)
            start = offset + 8
            if start + size > len(self.raw):
                raise ValueError('GLB chunk extends beyond file')
            if size % 4:
                self.issue('error', 'chunk_alignment', f'chunk@{offset}', str(size))
            chunks.append((typ, self.raw[start:start + size]))
            offset = start + size
        if offset != len(self.raw):
            self.issue('error', 'trailing_bytes', 'GLB', str(len(self.raw) - offset))
        if not chunks or chunks[0][0] != 0x4e4f534a:
            raise ValueError('Missing leading JSON chunk')
        self.doc = json.loads(chunks[0][1])
        bins = [data for typ, data in chunks if typ == 0x004e4942]
        self.json_chunk_bytes = len(chunks[0][1])
        self.bin_chunk_bytes = sum(map(len, bins))
        if len(bins) > 1:
            self.issue('error', 'multiple_bin_chunks', 'GLB', str(len(bins)))
        for i, b in enumerate(self.doc.get('buffers', [])):
            if 'uri' in b:
                if b['uri'].startswith('data:'):
                    data = base64.b64decode(b['uri'].split(',', 1)[1])
                else:
                    self.issue('error', 'external_buffer', f'buffers[{i}]', 'Not fetched; audit is embedded-only')
                    data = b''
            else:
                data = bins[0] if i == 0 and bins else b''
            if b.get('byteLength', 0) > len(data):
                self.issue('error', 'buffer_length', f'buffers[{i}]', 'Declared length exceeds available data')
            self.buffers.append(data)
        for i, v in enumerate(self.doc.get('bufferViews', [])):
            bi = v.get('buffer')
            if self.ref('buffers', bi, f'bufferViews[{i}].buffer') is None:
                continue
            start, length = v.get('byteOffset', 0), v.get('byteLength', 0)
            if start < 0 or length < 0 or start + length > self.doc['buffers'][bi]['byteLength']:
                self.issue('error', 'buffer_view_range', f'bufferViews[{i}]', f'{start}+{length} outside buffer')
            stride = v.get('byteStride')
            if stride is not None and (not 4 <= stride <= 252 or stride % 4):
                self.issue('error', 'buffer_view_stride', f'bufferViews[{i}]', str(stride))

    def view_bytes(self, vi, location):
        v = self.ref('bufferViews', vi, location)
        if v is None:
            return b''
        bi = v.get('buffer')
        if self.ref('buffers', bi, location + '.buffer') is None:
            return b''
        start = v.get('byteOffset', 0)
        return self.buffers[bi][start:start + v['byteLength']]

    def read_view_elements(self, vi, offset, count, component, typ, location, allow_stride=True):
        v = self.ref('bufferViews', vi, location)
        if v is None:
            raise ValueError('Invalid bufferView')
        dtype, itemsize = COMPONENTS[component]
        count_components = COUNTS[typ]
        if typ.startswith('MAT'):
            side = int(typ[-1])
            colbytes = ((side * itemsize + 3) // 4) * 4
            offsets = [col * colbytes + row * itemsize for col in range(side) for row in range(side)]
            element_bytes = colbytes * side
        else:
            offsets = [i * itemsize for i in range(count_components)]
            element_bytes = count_components * itemsize
        stride = v.get('byteStride', element_bytes) if allow_stride else element_bytes
        needed = 0 if count == 0 else (count - 1) * stride + element_bytes
        if offset < 0 or count < 0 or offset + needed > v['byteLength']:
            raise ValueError(f'Accessor span {offset}+{needed} outside view length {v["byteLength"]}')
        if stride < element_bytes or stride % itemsize:
            raise ValueError('Stride is smaller than element or misaligned')
        start = v.get('byteOffset', 0) + offset
        if start % itemsize:
            self.issue('error', 'component_alignment', location, f'Absolute byte offset {start}')
        buf = self.buffers[v['buffer']]
        if offsets == list(range(0, count_components * itemsize, itemsize)):
            return np.ndarray((count, count_components), dtype=dtype, buffer=buf,
                              offset=start, strides=(stride, itemsize))
        return np.stack([np.ndarray((count,), dtype=dtype, buffer=buf, offset=start + o,
                                    strides=(stride,)) for o in offsets], axis=1)

    def accessor(self, ai):
        if ai in self.cache:
            return self.cache[ai]
        a = self.ref('accessors', ai, f'accessors[{ai}]')
        if a is None:
            raise ValueError('Invalid accessor')
        component, typ, count = a.get('componentType'), a.get('type'), a.get('count')
        if component not in COMPONENTS or typ not in COUNTS or not isinstance(count, int):
            raise ValueError('Unsupported or invalid accessor layout')
        if 'bufferView' in a:
            arr = self.read_view_elements(a['bufferView'], a.get('byteOffset', 0), count,
                                          component, typ, f'accessors[{ai}]')
        else:
            arr = np.zeros((count, COUNTS[typ]), dtype=COMPONENTS[component][0])
        sparse = a.get('sparse')
        if sparse:
            arr = arr.copy()
            inds, vals, n = sparse['indices'], sparse['values'], sparse['count']
            if inds['componentType'] not in (5121, 5123, 5125):
                raise ValueError('Sparse index component must be unsigned integer')
            ix = self.read_view_elements(inds['bufferView'], inds.get('byteOffset', 0), n,
                                         inds['componentType'], 'SCALAR', f'accessors[{ai}].sparse.indices', False)[:, 0]
            values = self.read_view_elements(vals['bufferView'], vals.get('byteOffset', 0), n,
                                             component, typ, f'accessors[{ai}].sparse.values', False)
            if n > count or (len(ix) and (int(ix[-1]) >= count or np.any(np.diff(ix.astype(np.int64)) <= 0))):
                raise ValueError('Sparse indices out of range or not strictly increasing')
            arr[ix] = values
        self.cache[ai] = arr
        return arr

    def audit_accessors(self):
        for ai, a in enumerate(self.doc.get('accessors', [])):
            row = {'scene': self.name, 'accessor_index': ai, 'name': a.get('name', ''),
                   'type': a.get('type'), 'component_type': a.get('componentType'),
                   'count': a.get('count'), 'normalized': a.get('normalized', False),
                   'buffer_view': a.get('bufferView'), 'sparse': bool(a.get('sparse'))}
            try:
                arr = self.accessor(ai)
                row['logical_bytes'] = arr.nbytes
                row['data_sha256'] = sha(np.ascontiguousarray(arr).tobytes())
                finite = bool(np.isfinite(arr).all())
                row['finite'] = finite
                if not finite:
                    self.issue('error', 'nonfinite_accessor', f'accessors[{ai}]', 'Contains NaN or Infinity')
                if len(arr) and finite:
                    mn, mx = arr.min(axis=0), arr.max(axis=0)
                    row['actual_min'], row['actual_max'] = mn.tolist(), mx.tolist()
                    for field, actual in [('min', mn), ('max', mx)]:
                        if field in a and (len(a[field]) != len(actual) or
                                           not np.allclose(a[field], actual, rtol=1e-6, atol=1e-5)):
                            self.issue('warning', 'declared_accessor_bounds', f'accessors[{ai}].{field}',
                                       'Declared bounds differ from decoded accessor')
            except Exception as e:
                row['error'] = str(e)
                self.issue('error', 'accessor_decode', f'accessors[{ai}]', str(e))
            self.accessor_rows.append(row)

    def audit_images(self):
        for ii, im in enumerate(self.doc.get('images', [])):
            loc = f'images[{ii}]'
            row = {'scene': self.name, 'image_index': ii, 'name': im.get('name', ''),
                   'mime_type': im.get('mimeType', ''), 'buffer_view': im.get('bufferView'),
                   'embedded': 'bufferView' in im or im.get('uri', '').startswith('data:')}
            try:
                if 'bufferView' in im:
                    data = self.view_bytes(im['bufferView'], loc)
                elif im.get('uri', '').startswith('data:'):
                    data = base64.b64decode(im['uri'].split(',', 1)[1])
                else:
                    raise ValueError('External image not read by embedded-only audit')
                row['encoded_bytes'], row['encoded_sha256'] = len(data), sha(data)
                with Image.open(io.BytesIO(data)) as image:
                    image.load()
                    w, h = image.size
                    rgba = image.convert('RGBA')
                    row.update({'width': w, 'height': h, 'format': image.format,
                                'source_mode': image.mode, 'rgba8_base_estimate_bytes': w * h * 4,
                                'rgba8_full_mips_estimate_bytes': mip_bytes(w, h),
                                'rgba8_pixel_sha256': sha(struct.pack('<II', w, h) + rgba.tobytes())})
            except Exception as e:
                row['error'] = str(e)
                self.issue('error', 'image_decode', loc, str(e))
            self.image_rows.append(row)

    def texture_descriptor(self, ti, loc):
        t = self.ref('textures', ti, loc)
        if t is None:
            return {'invalid_texture': ti}
        source = t.get('source')
        if source is None:
            for extension in ('KHR_texture_basisu', 'EXT_texture_webp', 'MSFT_texture_dds'):
                source = t.get('extensions', {}).get(extension, {}).get('source', source)
        im = self.ref('images', source, f'textures[{ti}].source')
        sampler = self.ref('samplers', t.get('sampler'), f'textures[{ti}].sampler', True)
        return {'image_encoded_sha256': self.image_rows[source].get('encoded_sha256') if im is not None else None,
                'sampler': {k: v for k, v in (sampler or {}).items() if k not in ('name', 'extras')},
                'extensions': t.get('extensions', {})}

    def audit_materials(self):
        for ti in range(len(self.doc.get('textures', []))):
            self.texture_descriptor(ti, f'textures[{ti}]')
        for mi, mat in enumerate(self.doc.get('materials', [])):
            bindings = []
            def resolve(obj, path):
                if isinstance(obj, list):
                    return [resolve(v, path + f'[{i}]') for i, v in enumerate(obj)]
                if not isinstance(obj, dict):
                    return obj
                out = {}
                for key, value in obj.items():
                    if key in ('name', 'extras'):
                        continue
                    if key.endswith('Texture') and isinstance(value, dict) and 'index' in value:
                        descriptor = self.texture_descriptor(value['index'], path + '.' + key)
                        bindings.append({'slot': path + '.' + key, 'texture_index': value['index'],
                                         'image_encoded_sha256': descriptor['image_encoded_sha256'],
                                         'tex_coord': value.get('texCoord', 0)})
                        out[key] = {k: resolve(v, path + '.' + key + '.' + k)
                                    for k, v in value.items() if k != 'index'}
                        out[key]['resolved_texture'] = descriptor
                    else:
                        out[key] = resolve(value, path + '.' + key)
                return out
            resolved = resolve(mat, 'material')
            row = {'scene': self.name, 'material_index': mi, 'name': mat.get('name', ''),
                   'material_resource_sha256': digest(resolved), 'alpha_mode': mat.get('alphaMode', 'OPAQUE'),
                   'double_sided': mat.get('doubleSided', False), 'texture_bindings': bindings,
                   'extensions': list(mat.get('extensions', {}))}
            self.material_rows.append(row)

    def audit_meshes(self):
        for mesh_i, mesh in enumerate(self.doc.get('meshes', [])):
            records = []
            for pi, primitive in enumerate(mesh.get('primitives', [])):
                loc = f'meshes[{mesh_i}].primitives[{pi}]'
                attrs = primitive.get('attributes', {})
                mode = primitive.get('mode', 4)
                row = {'scene': self.name, 'mesh_index': mesh_i, 'mesh_name': mesh.get('name', ''),
                       'primitive_index': pi, 'mode': mode, 'material_index': primitive.get('material'),
                       'attribute_accessors': attrs, 'index_accessor': primitive.get('indices'),
                       'morph_targets': len(primitive.get('targets', []))}
                ais = set(attrs.values())
                if 'indices' in primitive:
                    ais.add(primitive['indices'])
                for target in primitive.get('targets', []):
                    ais.update(target.values())
                row['accessors'] = sorted(ais)
                try:
                    if 'POSITION' not in attrs:
                        raise ValueError('Missing POSITION')
                    positions = self.accessor(attrs['POSITION'])
                    if positions.shape[1] != 3:
                        raise ValueError('POSITION is not VEC3')
                    n = len(positions)
                    row['vertex_count'] = n
                    for semantic, ai in attrs.items():
                        if len(self.accessor(ai)) != n:
                            self.issue('error', 'attribute_count_mismatch', loc + '.' + semantic, str(ai))
                    if 'indices' in primitive:
                        ai = primitive['indices']
                        ia = self.doc['accessors'][ai]
                        ix = self.accessor(ai).reshape(-1)
                        if ia['componentType'] not in (5121, 5123, 5125) or ia['type'] != 'SCALAR':
                            self.issue('error', 'index_accessor_type', loc, str(ai))
                        if len(ix) and (int(ix.min()) < 0 or int(ix.max()) >= n):
                            self.issue('error', 'index_vertex_range', loc,
                                       f'[{int(ix.min())},{int(ix.max())}] vs {n} vertices')
                        count = len(ix)
                    else:
                        count = n
                    if mode not in range(7):
                        self.issue('error', 'primitive_mode', loc, str(mode))
                    if mode == 4 and count % 3:
                        self.issue('error', 'triangle_index_remainder', loc, str(count))
                    row['index_or_vertex_count'] = count
                    row['triangles'] = triangles(mode, count)
                    row['logical_accessor_bytes'] = sum(self.accessor(ai).nbytes for ai in ais)
                    row['local_bounds'] = finite_bounds(positions.min(0), positions.max(0)) if len(positions) else None
                    def accessor_signature(ai):
                        a = self.doc['accessors'][ai]
                        return {k: a[k] for k in ('componentType', 'type', 'count') } | {
                            'normalized': a.get('normalized', False),
                            'data_sha256': self.accessor_rows[ai].get('data_sha256')}
                    sig = {'mode': mode,
                           'attributes': {s: accessor_signature(ai) for s, ai in attrs.items()},
                           'indices': accessor_signature(primitive['indices']) if 'indices' in primitive else None,
                           'targets': [{s: accessor_signature(ai) for s, ai in target.items()}
                                       for target in primitive.get('targets', [])]}
                    row['geometry_sha256'] = digest(sig)
                    mi = primitive.get('material')
                    mat = self.ref('materials', mi, loc + '.material', True)
                    material_hash = self.material_rows[mi]['material_resource_sha256'] if mat is not None else 'default'
                    row['material_resource_sha256'] = material_hash
                    row['render_resource_sha256'] = digest([row['geometry_sha256'], material_hash])
                    if 'extensions' in primitive:
                        row['extensions'] = primitive['extensions']
                except Exception as e:
                    row['error'] = str(e)
                    self.issue('error', 'primitive_decode', loc, str(e))
                self.primitive_rows.append(row)
                self.primitive_lookup[(mesh_i, pi)] = row
                records.append(row)
            self.mesh_rows.append({'scene': self.name, 'mesh_index': mesh_i, 'name': mesh.get('name', ''),
                                   'primitive_count': len(records),
                                   'triangles': sum(r.get('triangles', 0) for r in records),
                                   'geometry_sha256': digest([r.get('geometry_sha256') for r in records]),
                                   'render_resource_sha256': digest([r.get('render_resource_sha256') for r in records])})

    def local_matrix(self, node, ni):
        if 'matrix' in node:
            if any(k in node for k in ('translation', 'rotation', 'scale')):
                self.issue('error', 'matrix_and_trs', f'nodes[{ni}]', 'Both matrix and TRS present')
            return np.array(node['matrix'], dtype=float).reshape((4, 4), order='F')
        x, y, z, w = node.get('rotation', [0, 0, 0, 1])
        qnorm = x*x + y*y + z*z + w*w
        if not math.isclose(qnorm, 1, abs_tol=1e-5):
            self.issue('warning', 'quaternion_normalization', f'nodes[{ni}]', str(qnorm))
        rot = np.array([[1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)],
                        [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)],
                        [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]], dtype=float)
        mat = np.eye(4)
        mat[:3, :3] = rot @ np.diag(node.get('scale', [1, 1, 1]))
        mat[:3, 3] = node.get('translation', [0, 0, 0])
        return mat

    def audit_nodes(self):
        docs = self.doc.get('scenes', [])
        default = self.doc.get('scene', 0 if docs else None)
        if default is not None:
            self.ref('scenes', default, 'scene')
        parents = defaultdict(list)
        for ni, node in enumerate(self.doc.get('nodes', [])):
            for ci in node.get('children', []):
                if self.ref('nodes', ci, f'nodes[{ni}].children') is not None:
                    parents[ci].append(ni)
            for key in ('mesh', 'camera', 'skin'):
                if key in node:
                    self.ref({'mesh': 'meshes', 'camera': 'cameras', 'skin': 'skins'}[key],
                             node[key], f'nodes[{ni}].{key}')
        for ni, ps in parents.items():
            if len(ps) > 1:
                self.issue('error', 'multiple_node_parents', f'nodes[{ni}]', str(ps))
        seen_nodes = set()
        def visit(ni, parent, si, ancestry):
            node = self.ref('nodes', ni, f'scenes[{si}].node')
            if node is None:
                return
            if ni in ancestry:
                self.issue('error', 'node_cycle', f'nodes[{ni}]', str(ancestry))
                return
            seen_nodes.add(ni)
            matrix = self.local_matrix(node, ni)
            world = parent @ matrix
            if not np.isfinite(world).all():
                self.issue('error', 'nonfinite_transform', f'nodes[{ni}]', 'NaN or Infinity in world transform')
                return
            mi = node.get('mesh')
            lo = hi = None
            row = {'scene': self.name, 'gltf_scene_index': si, 'default_scene': si == default,
                   'node_index': ni, 'name': node.get('name', ''), 'parent_node': ancestry[-1] if ancestry else None,
                   'mesh_index': mi, 'camera_index': node.get('camera'), 'skin_index': node.get('skin'),
                   'source_translation': node.get('translation', [0, 0, 0]),
                   'source_rotation_xyzw': node.get('rotation', [0, 0, 0, 1]),
                   'source_scale': node.get('scale', [1, 1, 1]),
                   'local_matrix_column_major': matrix.flatten(order='F').tolist(),
                   'world_matrix_column_major': world.flatten(order='F').tolist(),
                   'negative_determinant': bool(np.linalg.det(world[:3, :3]) < 0),
                   'primitive_instances': 0, 'triangles': 0, 'material_indices': [], 'children': node.get('children', [])}
            if mi is not None and isinstance(mi, int) and 0 <= mi < len(self.mesh_rows):
                self.used_meshes.add(mi)
                mesh = self.doc['meshes'][mi]
                row['mesh_name'] = mesh.get('name', '')
                row['mesh_geometry_sha256'] = self.mesh_rows[mi]['geometry_sha256']
                row['mesh_render_resource_sha256'] = self.mesh_rows[mi]['render_resource_sha256']
                materials = set()
                for pi, p in enumerate(mesh.get('primitives', [])):
                    pr = self.primitive_lookup[(mi, pi)]
                    row['primitive_instances'] += 1
                    row['triangles'] += pr.get('triangles', 0)
                    materials.add(p.get('material'))
                    if 'POSITION' in p.get('attributes', {}):
                        positions = self.accessor(p['attributes']['POSITION'])
                        # Transform decoded vertices, not just the eight local AABB corners.
                        wp = positions @ world[:3, :3].T + world[:3, 3]
                        if len(wp) and np.isfinite(wp).all():
                            mn, mx = wp.min(0), wp.max(0)
                            lo, hi = (mn, mx) if lo is None else (np.minimum(lo, mn), np.maximum(hi, mx))
                row['material_indices'] = sorted(materials, key=lambda x: -1 if x is None else x)
            row['world_bounds'] = finite_bounds(lo, hi)
            self.node_rows.append(row)
            for ci in node.get('children', []):
                visit(ci, world, si, ancestry + [ni])
        for si, scene in enumerate(docs):
            roots = scene.get('nodes', [])
            if len(roots) != len(set(roots)):
                self.issue('error', 'duplicate_scene_root', f'scenes[{si}]', str(roots))
            for ni in roots:
                if ni in parents:
                    self.issue('error', 'root_has_parent', f'scenes[{si}]', str(ni))
                visit(ni, np.eye(4), si, [])
        self.unreferenced_nodes = sorted(set(range(len(self.doc.get('nodes', [])))) - seen_nodes)
        # Also flag cycles in unreachable nodes without inventing world placements.
        for ni in self.unreferenced_nodes:
            self.issue('warning', 'node_not_in_scene', f'nodes[{ni}]', 'No scene placement; world bounds omitted')
        primitive_placements, material_placements, material_triangles = Counter(), Counter(), Counter()
        for n in self.node_rows:
            if not n['default_scene'] or n['mesh_index'] is None:
                continue
            for pi, p in enumerate(self.doc['meshes'][n['mesh_index']]['primitives']):
                primitive_placements[(n['mesh_index'], pi)] += 1
                material_placements[p.get('material')] += 1
                material_triangles[p.get('material')] += self.primitive_lookup[(n['mesh_index'], pi)].get('triangles', 0)
        for p in self.primitive_rows:
            p['node_placements_default_scene'] = primitive_placements[(p['mesh_index'], p['primitive_index'])]
        for m in self.material_rows:
            m['primitive_instances_default_scene'] = material_placements[m['material_index']]
            m['triangles_default_scene'] = material_triangles[m['material_index']]
            m['mesh_primitive_resources'] = sum(p['material_index'] == m['material_index'] for p in self.primitive_rows)

    def geometry_storage(self, primitives):
        ais = set(ai for p in primitives for ai in p['accessors'])
        vis = set()
        for ai in ais:
            a = self.doc['accessors'][ai]
            if 'bufferView' in a:
                vis.add(a['bufferView'])
            for v in (a.get('sparse', {}).get('indices', {}), a.get('sparse', {}).get('values', {})):
                if 'bufferView' in v:
                    vis.add(v['bufferView'])
        intervals = defaultdict(list)
        for vi in vis:
            v = self.doc['bufferViews'][vi]
            intervals[v['buffer']].append((v.get('byteOffset', 0), v.get('byteOffset', 0) + v['byteLength']))
        return {'logical_bytes': sum(self.accessor(ai).nbytes for ai in ais),
                'buffer_view_union_bytes': sum(span_union(xs) for xs in intervals.values()),
                'accessor_count': len(ais), 'buffer_view_count': len(vis)}

    def run(self):
        self.audit_accessors()
        self.audit_images()
        self.audit_materials()
        self.audit_meshes()
        self.audit_nodes()
        ns = [n for n in self.node_rows if n['default_scene']]
        bs = [n['world_bounds'] for n in ns if n['world_bounds']]
        lo = np.min([b['min'] for b in bs], axis=0) if bs else None
        hi = np.max([b['max'] for b in bs], axis=0) if bs else None
        geom = self.geometry_storage(self.primitive_rows)
        canonical_primitives = {}
        for p in self.primitive_rows:
            canonical_primitives.setdefault(p.get('geometry_sha256'), p)
        unique_geom = self.geometry_storage(list(canonical_primitives.values()))
        image_unique = {im.get('encoded_sha256'): im for im in self.image_rows if 'encoded_sha256' in im}
        mesh_counts = Counter(n['mesh_index'] for n in ns if n['mesh_index'] is not None)
        material_counts = Counter(m['alpha_mode'] for m in self.material_rows)
        summary = {'scene': self.name, 'source_path': str(self.path), 'source_sha256': sha(self.raw),
                   'archive_bytes': self.archive.get('archiveBytes'), 'glb_bytes': len(self.raw),
                   'json_chunk_bytes': self.json_chunk_bytes, 'bin_chunk_bytes': self.bin_chunk_bytes,
                   'gltf_scene_count': len(self.doc.get('scenes', [])), 'node_count': len(self.doc.get('nodes', [])),
                   'mesh_resource_count': len(self.mesh_rows), 'mesh_node_placements_default_scene': sum(mesh_counts.values()),
                   'mesh_resources_reused_by_nodes': sum(c > 1 for c in mesh_counts.values()),
                   'mesh_primitive_resource_count': len(self.primitive_rows),
                   'primitive_instances_default_scene': sum(n['primitive_instances'] for n in ns),
                   'triangles_unique_mesh_resources': sum(m['triangles'] for m in self.mesh_rows),
                   'triangles_node_placements_default_scene': sum(n['triangles'] for n in ns),
                   'exact_unique_primitive_geometry_count': len(canonical_primitives),
                   'triangles_exact_unique_primitive_geometry': sum(p.get('triangles', 0) for p in canonical_primitives.values()),
                   'geometry_accessor_logical_bytes': geom['logical_bytes'],
                   'geometry_buffer_view_union_bytes': geom['buffer_view_union_bytes'],
                   'geometry_accessor_logical_bytes_after_exact_primitive_resource_reuse': unique_geom['logical_bytes'],
                   'geometry_buffer_view_union_bytes_after_exact_primitive_resource_reuse': unique_geom['buffer_view_union_bytes'],
                   'material_count': len(self.material_rows), 'material_alpha_modes': dict(material_counts),
                   'double_sided_materials': sum(m['double_sided'] for m in self.material_rows),
                   'texture_resource_count': len(self.doc.get('textures', [])), 'image_count': len(self.image_rows),
                   'images_embedded': sum(im['embedded'] for im in self.image_rows),
                   'image_encoded_bytes': sum(im.get('encoded_bytes', 0) for im in self.image_rows),
                   'exact_unique_image_count': len(image_unique),
                   'exact_unique_image_encoded_bytes': sum(im['encoded_bytes'] for im in image_unique.values()),
                   'rgba8_full_mips_estimate_bytes_image_resources': sum(im.get('rgba8_full_mips_estimate_bytes', 0) for im in self.image_rows),
                   'rgba8_full_mips_estimate_bytes_unique_encoded_images': sum(im['rgba8_full_mips_estimate_bytes'] for im in image_unique.values()),
                   'world_bounds_source_units': finite_bounds(lo, hi),
                   'animation_count': len(self.doc.get('animations', [])), 'skin_count': len(self.doc.get('skins', [])),
                   'camera_count': len(self.doc.get('cameras', [])),
                   'extensions_used': self.doc.get('extensionsUsed', []), 'extensions_required': self.doc.get('extensionsRequired', []),
                   'unreferenced_nodes': self.unreferenced_nodes,
                   'unreferenced_meshes': sorted(set(range(len(self.mesh_rows))) - self.used_meshes),
                   'validation_errors': sum(i['severity'] == 'error' for i in self.issues),
                   'validation_warnings': sum(i['severity'] == 'warning' for i in self.issues)}
        return summary


def duplicate_groups(rows, field, member_keys):
    groups = defaultdict(list)
    for row in rows:
        if row.get(field):
            groups[row[field]].append(row)
    result = []
    for fingerprint, members in groups.items():
        if len(members) < 2:
            continue
        result.append({'sha256': fingerprint, 'resource_count': len(members),
                       'scene_count': len(set(m['scene'] for m in members)),
                       'members': [{k: m.get(k) for k in member_keys} for m in members]})
    return sorted(result, key=lambda g: (-g['resource_count'], g['sha256']))

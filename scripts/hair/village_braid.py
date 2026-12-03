"""Rebuild the reviewed bonnet-free Village Braid from one private licensed actor.

Python 3, NumPy and SciPy are authoring dependencies only. Input and output hashes
are pinned. The actual Face4 scalp drives 33 overlapping tresses. Only a feathered
rear-cut region of the original hair changes; the visible front, face locks and
long braid are preserved, as are all original UVs, topology, textures and weights.
Two small source crown cards are explicitly protected from the cut adjustment.

Run with --source /private/actor.glb --output /private/village-braid.glb.
The GLB and receipt must stay outside the public repository. This script neither
uploads nor activates assets. Head turns, opacity, outfit/collar checks and mobile
performance remain separate runtime review steps; close-up card boundaries and
a few small alpha gaps remain part of the reviewed appearance.
"""

from pathlib import Path
import argparse
import copy
import hashlib
import json
import struct
import numpy as np
from scipy.spatial import cKDTree
SOURCE_SHA256 = 'd9d139faaef9b34a0b0b92fe1eb9b7c2d15dceae54f3e19776fdee65dc69c686'
OUTPUT_SHA256 = 'cc3dba3ab13b71a27f9484c2c434e63452542fc163e1242714e246de44cf45fc'
OUTPUT_BYTES = 1494888
CROWN_TIP_VERTEX_IDS = tuple(range(10318, 10330)) + tuple(range(11536, 11545))

class FitError(ValueError):
    """A source, geometry, or private-output contract was violated."""

def require(condition, message):
    if not condition:
        raise FitError(message)

def digest(data):
    return hashlib.sha256(data).hexdigest()

def read_glb(data):
    """Read the pinned actor's dense, optionally interleaved embedded accessors."""
    require(len(data) >= 28, 'Incomplete GLB')
    require(struct.unpack_from('<4sII', data) == (b'glTF', 2, len(data)), 'Expected a complete glTF 2 binary')
    json_length, kind = struct.unpack_from('<I4s', data, 12)
    end = 20 + json_length
    require(kind == b'JSON' and json_length % 4 == 0 and (end + 8 <= len(data)), 'Invalid GLB JSON chunk')
    bin_length, kind = struct.unpack_from('<I4s', data, end)
    require(kind == b'BIN\x00' and bin_length % 4 == 0 and (end + 8 + bin_length == len(data)), 'Expected exactly one embedded binary chunk')
    try:
        doc = json.loads(data[20:end])
    except (ValueError, UnicodeError) as error:
        raise FitError('Invalid glTF JSON') from error
    binary = data[end + 8:]
    require(len(doc.get('buffers', [])) == 1 and 'uri' not in doc['buffers'][0] and (0 <= bin_length - doc['buffers'][0].get('byteLength', -1) <= 3), 'Unexpected embedded buffer layout')

    def accessor(index):
        try:
            a = doc['accessors'][index]
            view = doc['bufferViews'][a['bufferView']]
            dtype = np.dtype({5121: 'u1', 5123: '<u2', 5125: '<u4', 5126: '<f4'}[a['componentType']])
            columns = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}[a['type']]
            count = a['count']
        except (KeyError, IndexError) as error:
            raise FitError('Unsupported dense accessor') from error
        require(not a.get('sparse') and (not a.get('normalized')), 'Sparse or normalized accessors are not supported by this pinned recipe')
        width = dtype.itemsize * columns
        stride = view.get('byteStride', width)
        offset = view.get('byteOffset', 0)
        relative = a.get('byteOffset', 0)
        require(view.get('buffer') == 0 and count > 0 and (stride >= width) and (stride % dtype.itemsize == 0) and (offset >= 0) and (relative >= 0) and ((offset + relative) % dtype.itemsize == 0) and (relative + (count - 1) * stride + width <= view['byteLength']) and (offset + view['byteLength'] <= len(binary)), 'Accessor exceeds its embedded buffer view')
        return np.ndarray((count, columns), dtype=dtype, buffer=binary, offset=offset + relative, strides=(stride, dtype.itemsize)).copy()
    return (doc, binary, accessor)

def protected_tip_mask(positions, vertex_ids=CROWN_TIP_VERTEX_IDS):
    """Keep two complete tiny crown cards, including position-coincident seams."""
    corners = positions[list(vertex_ids)]
    return np.any(np.all(positions[:, None, :] == corners[None, :, :], axis=2), axis=1)

def normalize(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-15)

def smooth(a, b, x):
    x = np.clip((x - a) / (b - a), 0, 1)
    return x * x * (3 - 2 * x)

def encode_glb(document, binary):
    j = json.dumps(document, separators=(',', ':'), ensure_ascii=False).encode()
    j += b' ' * (-len(j) % 4)
    binary += b'\x00' * (-len(binary) % 4)
    raw = struct.pack('<III', 1179937895, 2, 12 + 8 + len(j) + 8 + len(binary)) + struct.pack('<II', len(j), 1313821514) + j + struct.pack('<II', len(binary), 5130562) + binary
    return raw

def build(raw):
    require(digest(raw) == SOURCE_SHA256, 'Source actor does not match the reviewed private revision')
    D, B, A = read_glb(raw)
    hp = D['meshes'][9]['primitives'][0]
    old = {name: A(a).copy() for name, a in hp['attributes'].items()}
    source_attributes = {name: value.copy() for name, value in old.items()}
    faces = A(hp['indices']).reshape(-1, 3).astype(np.uint32)
    skin = D['skins'][0]
    joint_names = [D['nodes'][n]['name'] for n in skin['joints']]
    head = joint_names.index('head')
    require(head == 8 and len(joint_names) == 88, 'Expected the compatible 88-joint actor')
    scalp = []
    for face_primitive in D['meshes'][10]['primitives'][:2]:
        pp = A(face_primitive['attributes']['POSITION'])
        ff = A(face_primitive['indices']).reshape(-1, 3).astype(int)
        scalp.extend(pp[ff])
    scalp = np.asarray(scalp, dtype=float)
    c = np.array([0, 1.578, 0.007])
    aa = scalp[:, 0]
    e1 = scalp[:, 1] - aa
    e2 = scalp[:, 2] - aa
    tvec = c - aa
    qvec = np.cross(tvec, e1)
    numer = np.einsum('ij,ij->i', e2, qvec)

    def project(d):
        d = normalize(np.asarray(d))
        hv = np.cross(np.broadcast_to(d, e2.shape), e2)
        det = np.einsum('ij,ij->i', e1, hv)
        valid = np.abs(det) > 1e-12
        inv = np.divide(1, det, out=np.zeros_like(det), where=valid)
        u = np.einsum('ij,ij->i', tvec, hv) * inv
        v = qvec @ d * inv
        t = numer * inv
        valid &= (u >= -1e-07) & (v >= -1e-07) & (u + v <= 1 + 1e-07) & (t > 0.005) & (t < 0.18)
        if not valid.any():
            raise FitError('A tress ray missed the authored scalp')
        distance = t[valid].min()
        return (c + d * distance, d)
    op = old['POSITION']
    nape_ids = np.flatnonzero((op[:, 1] > 1.49) & (op[:, 1] < 1.54) & (op[:, 2] < -0.025) & (np.abs(op[:, 0]) < 0.05))
    nape_tree = cKDTree(op[nape_ids])
    full_head = np.zeros(len(joint_names))
    full_head[head] = 1

    def weights(p):
        t = float(smooth(1.537, 1.517, p[1]))
        if t <= 0:
            return (np.array([head, 0, 0, 0], dtype=np.uint8), np.array([1, 0, 0, 0], dtype=np.float32))
        nearest = nape_ids[nape_tree.query(p)[1]]
        w = full_head * (1 - t)
        np.add.at(w, old['JOINTS_0'][nearest].astype(int), old['WEIGHTS_0'][nearest] * t)
        ids = np.argsort(-w, kind='stable')[:4]
        ww = w[ids]
        ww /= ww.sum()
        return (ids.astype(np.uint8), ww.astype(np.float32))
    positions = []
    normals = []
    uvs = []
    tangents = []
    joints = []
    weights_out = []
    new_faces = []
    ribbons = []

    def point(theta, v, width_coordinate, layer):
        curve_theta = theta * (1 - 0.16 * smooth(0.68, 0.9, v))
        start = np.array([np.sin(curve_theta), np.cos(curve_theta), 0.23])
        end = np.array([0.22 * np.sin(curve_theta), -0.64, -0.88])
        d = normalize(start * (1 - v) + end * v)
        hit, outward = project(d)
        raised = 0.0016 * np.sin(np.pi * width_coordinate) ** 2
        thickness = 0.0065 + 0.0017 * np.sin(np.pi * v) + raised + layer
        p = hit + outward * thickness
        side = theta / 1.72
        target = np.array([0.023 * side, 1.502 + 0.014 * abs(side) + 0.0015 * np.sin(7 * theta), -0.073 + 0.006 * abs(side)])
        end_blend = float(smooth(0.84, 1, v))
        p = p * (1 - end_blend) + target * end_blend
        return p

    def ribbon(center, width, columns, rows, layer, index, accent=False):
        offset = len(positions)
        grid = np.empty((rows + 1, columns + 1, 3))
        for r in range(rows + 1):
            v = r / rows
            for q in range(columns + 1):
                u = q / columns
                theta = center + (u - 0.5) * width * (1 - 0.94 * smooth(0.82, 1, v))
                grid[r, q] = point(theta, v, u, layer)
        pdv, pdu = np.gradient(grid, 1 / rows, 1 / columns, axis=(0, 1), edge_order=2)
        nn = normalize(np.cross(pdu, pdv))
        tt = normalize(pdu - nn * np.sum(pdu * nn, axis=-1, keepdims=True))
        for r in range(rows + 1):
            v = r / rows
            for q in range(columns + 1):
                u = q / columns
                p = grid[r, q]
                n = nn[r, q]
                if np.dot(n, p - c) < 0:
                    n = -n
                t = tt[r, q]
                handed = 1.0 if np.dot(np.cross(n, t), pdv[r, q]) >= 0 else -1.0
                jj, ww = weights(p)
                positions.append(p)
                normals.append(n)
                tangents.append([*t, handed])
                joints.append(jj)
                weights_out.append(ww)
                uvs.append([0.8 + u * 0.134, 0.13 + 0.56 * v] if accent else [0.39 + 0.094 * u, 0.03 + 0.95 * v])
        for r in range(rows):
            for q in range(columns):
                a = offset + r * (columns + 1) + q
                b = a + 1
                cidx = a + columns + 1
                didx = cidx + 1
                new_faces.extend([[a, b, cidx], [b, didx, cidx]])
        ribbons.append({'index': index, 'layer': 'detail' if accent else 'coverage', 'angle_radians': center, 'width_radians': width, 'vertices': (rows + 1) * (columns + 1), 'triangles': rows * columns * 2})
    # 25 fine coverage tresses plus eight raised detail tresses.
    centers = np.linspace(-1.535, 1.535, 25)
    for k, center in enumerate(centers):
        ribbon(center, 0.225, 2, 12, 0, k)
    for k, center in enumerate([-1.44, -1.08, -0.72, -0.34, 0.34, 0.72, 1.08, 1.44]):
        ribbon(center, 0.245, 2, 12, 0.0012, k, True)
    fresh = {
        'POSITION': np.asarray(positions, dtype=np.float32),
        'NORMAL': np.asarray(normals, dtype=np.float32),
        'TEXCOORD_0': np.asarray(uvs, dtype=np.float32),
        'TANGENT': np.asarray(tangents, dtype=np.float32),
        'JOINTS_0': np.asarray(joints, dtype=np.uint8),
        'WEIGHTS_0': np.asarray(weights_out, dtype=np.float32),
    }

    # Only the original rear cut ends may settle: y>1.570 and z<0.035.
    # The forward part/hairline, face locks, braid and protected tips stay exact.
    def settle_cut(p):
        blend = float((1 - smooth(0.004, 0.035, p[2])) * smooth(1.57, 1.6, p[1]))
        if blend <= 0:
            return p.copy()
        surface, direction = project(p - c)
        length = np.linalg.norm(p - c)
        surface_length = np.linalg.norm(surface - c)
        excess = max(0.0, length - surface_length - 0.0055)
        return p - direction * (0.9 * excess * blend)
    protected_tip = protected_tip_mask(source_attributes['POSITION'])
    changed = []
    move_mm = []
    for vertex, p in enumerate(source_attributes['POSITION']):
        if protected_tip[vertex] or p[2] >= 0.035 or p[1] <= 1.57:
            continue
        q = settle_cut(p.astype(float))
        if np.linalg.norm(q - p) < 1e-08:
            continue
        # Transform authored normals by the local inverse transpose.
        eps = 1e-05
        jac = np.column_stack([(settle_cut(p.astype(float) + np.eye(3)[axis] * eps) - settle_cut(p.astype(float) - np.eye(3)[axis] * eps)) / (2 * eps) for axis in range(3)])
        original_n = source_attributes['NORMAL'][vertex]
        original_t = source_attributes['TANGENT'][vertex]
        n = normalize(np.linalg.solve(jac.T, original_n))
        t = jac @ original_t[:3]
        t = normalize(t - n * np.dot(n, t))
        old['POSITION'][vertex] = q
        old['NORMAL'][vertex] = n
        old['TANGENT'][vertex, :3] = t
        changed.append(vertex)
        move_mm.append(float(np.linalg.norm(q - p) * 1000))
    combined = {k: np.concatenate([old[k], fresh[k]]) for k in old}
    combined_faces = np.concatenate([faces, np.asarray(new_faces, dtype=np.uint32) + len(op)])
    validation = validate_geometry(source_attributes, faces, combined, combined_faces, protected_tip)
    require(len(new_faces) <= 2000, 'Added triangle budget exceeded')
    # Preserve every joint transform and inverse bind, including unused joints.
    keep = sorted(set(skin['joints']) | {97, 99, 100})
    mapping = {v: k for k, v in enumerate(keep)}
    nodes = []
    for index in keep:
        node = copy.deepcopy(D['nodes'][index])
        if 'children' in node:
            node['children'] = [mapping[v] for v in node['children'] if v in mapping]
        if index == 97:
            node['mesh'] = 0
            node['skin'] = 0
            node['name'] = 'Village_Braid_01'
        nodes.append(node)
    doc = {
        'asset': {'version': '2.0', 'generator': 'Private Hair20 scalp-following tress prototype'},
        'scene': 0,
        'scenes': [{'nodes': [mapping[100]]}],
        'nodes': nodes,
        'skins': [{'name': skin['name'], 'joints': [mapping[v] for v in skin['joints']]}],
        'meshes': [],
        'materials': [],
        'textures': [],
        'images': [],
        'samplers': copy.deepcopy(D.get('samplers', [])),
        'buffers': [],
        'bufferViews': [],
        'accessors': [],
        'extensionsUsed': ['EXT_texture_webp'],
        'extensionsRequired': ['EXT_texture_webp'],
    }
    binary = bytearray()

    def blob(raw, target=None):
        binary.extend(b'\x00' * (-len(binary) % 4))
        o = len(binary)
        binary.extend(raw)
        view = {'buffer': 0, 'byteOffset': o, 'byteLength': len(raw)}
        if target is not None:
            view['target'] = target
        doc['bufferViews'].append(view)
        return len(doc['bufferViews']) - 1

    def accessor(data, ctype, kind, target=None, extent=False):
        arr = np.ascontiguousarray(data)
        view = blob(arr.tobytes(), target)
        a = {'bufferView': view, 'componentType': ctype, 'count': len(arr), 'type': kind}
        if extent:
            a.update(min=arr.min(0).astype(float).tolist(), max=arr.max(0).astype(float).tolist())
        doc['accessors'].append(a)
        return len(doc['accessors']) - 1
    doc['skins'][0]['inverseBindMatrices'] = accessor(A(skin['inverseBindMatrices']).astype('<f4'), 5126, 'MAT4')
    attrs = {}
    for name, arr in combined.items():
        attrs[name] = accessor(arr, 5121 if name == 'JOINTS_0' else 5126, 'VEC' + str(arr.shape[1]), 34962, name == 'POSITION')
    index_accessor = accessor(combined_faces.astype('<u2').reshape(-1, 1), 5123, 'SCALAR', 34963)
    doc['meshes'] = [
        {
            'name': 'Village_Braid_01',
            'primitives': [{'attributes': attrs, 'indices': index_accessor, 'material': 0, 'mode': 4}],
        },
    ]
    mat = copy.deepcopy(D['materials'][hp['material']])
    mat['name'] = 'MAT_Hair'
    texture_mapping = {9: 0, 10: 1, 11: 2}
    for old_tex_index in [9, 10, 11]:
        texture = copy.deepcopy(D['textures'][old_tex_index])
        source_index = texture.get('source', texture.get('extensions', {}).get('EXT_texture_webp', {}).get('source'))
        im = copy.deepcopy(D['images'][source_index])
        view = D['bufferViews'][im['bufferView']]
        bo = view.get('byteOffset', 0)
        im['bufferView'] = blob(B[bo:bo + view['byteLength']])
        im.pop('uri', None)
        doc['images'].append(im)
        if 'source' in texture:
            texture['source'] = len(doc['images']) - 1
        if 'EXT_texture_webp' in texture.get('extensions', {}):
            texture['extensions']['EXT_texture_webp']['source'] = len(doc['images']) - 1
        doc['textures'].append(texture)
    for parent, key in [(mat['pbrMetallicRoughness'], 'baseColorTexture'), (mat['pbrMetallicRoughness'], 'metallicRoughnessTexture'), (mat, 'normalTexture'), (mat, 'occlusionTexture')]:
        if key in parent:
            parent[key]['index'] = texture_mapping[parent[key]['index']]
    doc['materials'] = [mat]
    doc['buffers'] = [{'byteLength': len(binary)}]
    output = encode_glb(doc, bytes(binary))
    sha, size = (digest(output), len(output))
    require(sha == OUTPUT_SHA256 and size == OUTPUT_BYTES, 'Rebuild differs from the reviewed result')
    report = {
        'status': 'fitted-candidate',
        'source_sha256': SOURCE_SHA256,
        'output_sha256': sha,
        'output_bytes': size,
        'source_vertices': len(op),
        'source_triangles': len(faces),
        'added_vertices': len(positions),
        'added_triangles': len(new_faces),
        'output_triangles': len(combined_faces),
        'original_topology_uv_and_binding_preserved': True,
        'original_positions_normals_tangents_changed_count': len(changed),
        'original_changed_vertex_indices': changed,
        'original_max_displacement_mm': max(move_mm, default=0),
        'protected_tip_indices': np.flatnonzero(protected_tip).tolist(),
        'original_changed_region': 'rear cut ends only: y>1.570, z<.035; smooth feather to unchanged front/side hair',
        'compatible_joints': len(skin['joints']),
        'material': 'MAT_Hair',
        'primitive_count': 1,
        'new_coverage_source': 'scalp-projected swept ribbons; original matched Hair20 alpha/basecolor/normal/ORM atlas',
        'head_joint_index': head,
        'head_weighted_above_y': 1.537,
        'nape_weighting': 'new tips blend toward nearest original nape weights; original braid unchanged',
        'added_bounds': [fresh['POSITION'].min(0).tolist(), fresh['POSITION'].max(0).tolist()],
        'ribbons': ribbons,
    }
    report['original_max_displacement_mm'] = validation['max_original_displacement_mm']
    report['validation'] = validation
    return (output, report)


def validate_geometry(source, source_faces, result, faces, protected):
    """Check protected regions, deformation frames, skinning and triangle safety."""
    count = len(source['POSITION'])
    total = len(result['POSITION'])
    require(all(len(a) == total and np.isfinite(a).all() for a in result.values()),
            'Non-finite or inconsistent vertex attributes')
    require(faces.ndim == 2 and faces.shape[1] == 3 and
            np.issubdtype(faces.dtype, np.integer) and
            faces.min() >= 0 and faces.max() < total,
            'Invalid triangle indices')
    require(np.array_equal(faces[:len(source_faces)], source_faces),
            'Original hair topology changed')
    for name in ('TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0'):
        require(np.array_equal(result[name][:count], source[name]),
                'Original ' + name + ' changed')
    require(np.array_equal(result['TANGENT'][:count, 3], source['TANGENT'][:, 3]),
            'Original tangent handedness changed')
    changed = np.any(result['POSITION'][:count] != source['POSITION'], axis=1)
    allowed = ((source['POSITION'][:, 1] > 1.570) &
               (source['POSITION'][:, 2] < .035) & ~protected)
    require(not np.any(changed & ~allowed), 'Protected original hair moved')
    for name in ('NORMAL', 'TANGENT'):
        require(np.array_equal(result[name][:count][~changed], source[name][~changed]),
                'An unchanged original deformation frame changed')
    displacement = np.linalg.norm(
        result['POSITION'][:count].astype(float) - source['POSITION'], axis=1)
    require(displacement.max(initial=0) <= .011, 'Rear cut adjustment exceeds 11 mm')
    checked = np.r_[np.flatnonzero(changed), np.arange(count, total)]
    normal = result['NORMAL'][checked]
    tangent = result['TANGENT'][checked]
    require(np.allclose(np.linalg.norm(normal, axis=1), 1, atol=2e-5, rtol=0) and
            np.allclose(np.linalg.norm(tangent[:, :3], axis=1), 1, atol=2e-5, rtol=0) and
            np.all(np.abs(np.sum(normal * tangent[:, :3], axis=1)) < 2e-5) and
            np.all(np.isin(tangent[:, 3], [-1, 1])),
            'Edited or new normals/tangents are not orthonormal')
    new_weights = result['WEIGHTS_0'][count:]
    require(np.all(new_weights >= 0) and
            np.allclose(new_weights.sum(1), 1, atol=2e-6, rtol=0) and
            np.all(result['JOINTS_0'][count:] < 88),
            'Invalid added skin weights or joint indices')
    upper = result['POSITION'][count:, 1] >= 1.537
    head_weights = np.sum(new_weights * (result['JOINTS_0'][count:] == 8), axis=1)
    require(np.all(head_weights[upper] == 1), 'Upper coverage must follow the head')
    triangles = result['POSITION'][faces].astype(float)
    face_normals = np.cross(triangles[:, 1] - triangles[:, 0],
                            triangles[:, 2] - triangles[:, 0])
    old = source['POSITION'][source_faces].astype(float)
    old_normals = np.cross(old[:, 1] - old[:, 0], old[:, 2] - old[:, 0])
    require(np.all(np.sum(old_normals * face_normals[:len(old)], axis=1) >= 0),
            'An original triangle reversed orientation')
    added = face_normals[len(old):]
    require(np.all(np.linalg.norm(added, axis=1) > 1e-12),
            'Degenerate added triangle')
    vertex_normals = result['NORMAL'][faces[len(old):]].mean(1)
    require(np.all(np.sum(added * vertex_normals, axis=1) > 0),
            'Added triangle winding opposes its normals')
    return {
        'changed_original_vertices': int(changed.sum()),
        'protected_original_vertices_exact': int((~changed).sum()),
        'max_original_displacement_mm': float(displacement.max(initial=0) * 1000),
        'original_orientation_reversals': 0,
        'added_degenerate_triangles': 0,
        'added_winding_normal_disagreements': 0,
        'original_uvs_topology_and_weights_exact': True,
    }


def private_paths(source, output, receipt, repository=None):
    source, output, receipt = (Path(p).resolve() for p in (source, output, receipt))
    repository = (repository or Path(__file__).resolve().parents[2]).resolve()
    require(len({source, output, receipt}) == 3,
            'Source, output and receipt must use distinct paths')
    require(not any(p.is_relative_to(repository) for p in (output, receipt)),
            'Keep licensed binary outputs and receipts outside the public repository')
    return source, output, receipt


def check_existing(path, data):
    if path.exists() and path.read_bytes() != data:
        raise FitError('Refusing to overwrite a different private output: ' + str(path))


def write_private(path, data):
    check_existing(path, data)
    if path.exists():
        path.chmod(0o600)
        return
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    with path.open('xb') as stream:
        path.chmod(0o600)
        stream.write(data)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--receipt', type=Path)
    args = parser.parse_args()
    source, output, receipt = private_paths(
        args.source, args.output, args.receipt or args.output.with_suffix('.receipt.json'))
    data, evidence = build(source.read_bytes())
    receipt_bytes = (json.dumps(evidence, indent=2) + '\n').encode()
    check_existing(output, data)
    check_existing(receipt, receipt_bytes)
    write_private(output, data)
    write_private(receipt, receipt_bytes)
    print(json.dumps({
        'sha256': digest(data), 'bytes': len(data),
        'original_vertices_adjusted': evidence['validation']['changed_original_vertices'],
        'added_vertices': evidence['added_vertices'],
        'added_triangles': evidence['added_triangles'],
        'validation': evidence['validation'],
    }, indent=2))


if __name__ == '__main__':
    try:
        main()
    except (FitError, OSError, KeyError, IndexError, np.linalg.LinAlgError) as error:
        raise SystemExit(str(error)) from None

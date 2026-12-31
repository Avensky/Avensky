#!/usr/bin/env python3
"""Extract the exact reviewed GE02 panel, handle, graphic and collider privately.

Inputs are immutable. Requires Python 3 + NumPy, and an exact decode receipt made
by decode_shopping_mall_door.mjs. No source vertices, textures or credentials are embedded here.
"""
import argparse
import copy
import hashlib
import json
import math
from pathlib import Path
import re
import struct

import numpy as np

VISUAL_SHA = 'c4eb114474d5a47c7e28e75adb3040824954fa27ec071f47291fe64bddb71437'
COLLISION_SHA = '508ceaed04251bd3718e7205018cfcd63c0924073d3bbb13b91a791b5c195202'
COLLISION_MANIFEST_SHA = '9ccada7dbc5ec7a63601adb6f6be605ee59c257f2b649bf1d04fcd48b89835c0'
COLLISION_REVIEW_GLB_SHA = '79f4883a4d5d99805acbb873ddcece2ada185b08bd0a6372ebd5a577e8f3f1b5'
DECODED_SHA = {
    'unit-ge02.gltf': 'c94821cf5f0d494c75eab3e671191e33c70a2ab2f61d46428836643eed9a22e3',
    'unit-ge02-0.bin': 'c05b2bf374afd30b53e908a6a2332f2f5ecbd4ccb6d374be0be36f7fc1fd5838',
}
DOOR_ID = 'sd-plaza-bonita/GE02/entry-01'
DTYPES = {5120: 'i1', 5121: 'u1', 5122: '<i2', 5123: '<u2', 5125: '<u4', 5126: '<f4'}
WIDTHS = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


def sha(data):
    return hashlib.sha256(data).hexdigest()


def require(condition, message):
    if not condition:
        raise ValueError(message)


def json_bytes(value):
    return (json.dumps(value, ensure_ascii=False, separators=(',', ':')) + '\n').encode()


def read_glb(path):
    data = path.read_bytes()
    magic, version, length = struct.unpack_from('<III', data)
    require(magic == 0x46546c67 and version == 2 and length == len(data), 'Invalid GLB header')
    n, kind = struct.unpack_from('<II', data, 12)
    require(kind == 0x4e4f534a, 'GLB JSON chunk missing')
    doc = json.loads(data[20:20+n])
    offset = 20+n
    n, kind = struct.unpack_from('<II', data, offset)
    require(kind == 0x004e4942, 'GLB binary chunk missing')
    return doc, [data[offset+8:offset+8+n]]


def accessor(doc, buffers, index):
    a = doc['accessors'][index]
    require('sparse' not in a, 'Sparse accessor is outside the pinned recipe')
    view = doc['bufferViews'][a['bufferView']]
    dtype = np.dtype(DTYPES[a['componentType']])
    width = WIDTHS[a['type']]
    offset = view.get('byteOffset', 0) + a.get('byteOffset', 0)
    value = np.ndarray((a['count'], width), dtype=dtype,
        buffer=buffers[view.get('buffer', 0)], offset=offset,
        strides=(view.get('byteStride', dtype.itemsize*width), dtype.itemsize)).copy()
    if a.get('normalized'):
        limits = np.iinfo(dtype)
        value = value.astype(float) / limits.max
        if limits.min < 0:
            value = np.maximum(value, -1)
    return value


def primitive(doc, buffers, node, pi):
    pr = doc['meshes'][node['mesh']]['primitives'][pi]
    require(pr.get('mode', 4) == 4 and 'rotation' not in node and 'matrix' not in node,
            'Unexpected source primitive mode or node transform')
    vertices = accessor(doc, buffers, pr['attributes']['POSITION'])
    vertices = vertices*np.array(node.get('scale', [1, 1, 1]))+node.get('translation', [0, 0, 0])
    indices = accessor(doc, buffers, pr['indices']).astype(int).reshape(-1, 3)
    return pr, vertices, indices


def bounds(vertices):
    return {'min': np.min(vertices, axis=0).tolist(), 'max': np.max(vertices, axis=0).tolist()}


def triangle_key(tri, precision=6):
    return tuple(sorted(tuple(round(float(v), precision) for v in row) for row in tri))


def components(vertices, indices):
    parents = list(range(len(vertices)))
    def root(i):
        while parents[i] != i:
            parents[i] = parents[parents[i]]
            i = parents[i]
        return i
    def union(a, b):
        parents[root(a)] = root(b)
    by_position = {}
    for i, vertex in enumerate(vertices):
        key = tuple(np.round(vertex, 6))
        if key in by_position:
            union(i, by_position[key])
        else:
            by_position[key] = i
    for a, b, c in indices:
        union(int(a), int(b)); union(int(b), int(c))
    result = {}
    for i, tri in enumerate(indices):
        result.setdefault(root(int(tri[0])), []).append(i)
    return list(result.values())


def clip(poly, axis, boundary, above):
    """Clip full vertex attributes, interpolating UV/normal with position."""
    out = []
    for i, b in enumerate(poly):
        a = poly[i-1]
        da = a[axis]-boundary
        db = b[axis]-boundary
        ina = da >= -1e-12 if above else da <= 1e-12
        inb = db >= -1e-12 if above else db <= 1e-12
        if ina != inb:
            point = a+(b-a)*da/(da-db)
            point[axis] = boundary
            out.append(point)
        if inb:
            out.append(b.copy())
    return out


def triangulate(poly):
    result = []
    for i in range(1, len(poly)-1):
        tri = np.array([poly[0], poly[i], poly[i+1]])
        if np.linalg.norm(np.cross(tri[1, :3]-tri[0, :3], tri[2, :3]-tri[0, :3])) > 1e-11:
            result.append(tri)
    return result


def partition_rect(triangles, rect):
    outside, inside = [], []
    planes = [(1, rect['yMin'], True), (1, rect['yMax'], False),
              (2, rect['zMin'], True), (2, rect['zMax'], False)]
    for tri in triangles:
        remaining = list(tri)
        for axis, boundary, above in planes:
            if not remaining:
                break
            outside += triangulate(clip(remaining, axis, boundary, not above))
            remaining = clip(remaining, axis, boundary, above)
        inside += triangulate(remaining)
    return outside, inside


def yz_area(triangles):
    result = 0.
    for tri in triangles:
        a, b = tri[1, 1:3]-tri[0, 1:3], tri[2, 1:3]-tri[0, 1:3]
        result += abs(a[0]*b[1]-a[1]*b[0])/2
    return result


class Builder:
    def __init__(self, source, binary, image_root):
        self.doc = copy.deepcopy(source)
        self.bin = bytearray(binary)
        self.doc.pop('animations', None)
        self.doc['nodes'] = []; self.doc['meshes'] = []
        self.doc['scenes'] = [{'name': 'Private GE02 door preparation', 'nodes': []}]
        self.doc['scene'] = 0
        self.doc['asset']['generator'] = 'Avensky exact GE02 door extraction v1'
        self.images = []
        for image in self.doc.get('images', []):
            data = (image_root/image['uri']).read_bytes()
            image['bufferView'] = self.view(data)
            image['mimeType'] = 'image/jpeg'
            self.images.append({'sourceFile': image.pop('uri'), 'bytes': len(data), 'sha256': sha(data)})

    def view(self, data, target=None):
        self.bin.extend(b'\0'*(-len(self.bin) % 4))
        item = {'buffer': 0, 'byteOffset': len(self.bin), 'byteLength': len(data)}
        if target:
            item['target'] = target
        self.doc['bufferViews'].append(item)
        self.bin.extend(data)
        return len(self.doc['bufferViews'])-1

    def acc(self, array, kind, component=5126):
        array = np.asarray(array, dtype=np.dtype(DTYPES[component])).reshape(-1, WIDTHS[kind])
        a = {'bufferView': self.view(array.tobytes(), 34963 if kind == 'SCALAR' else 34962),
             'componentType': component, 'count': len(array), 'type': kind}
        if kind != 'SCALAR':
            a['min'] = array.min(0).tolist(); a['max'] = array.max(0).tolist()
        self.doc['accessors'].append(a)
        return len(self.doc['accessors'])-1

    def filtered(self, pr, indices):
        result = copy.deepcopy(pr)
        result['indices'] = self.acc(np.asarray(indices).reshape(-1, 1), 'SCALAR', 5125)
        return result

    def graphic(self, triangles, template_node, material):
        vertices = np.array(triangles).reshape(-1, 8)
        position = (vertices[:, :3]-template_node.get('translation', [0, 0, 0]))/template_node.get('scale', [1, 1, 1])
        return {'attributes': {'POSITION': self.acc(position, 'VEC3'),
                'NORMAL': self.acc(vertices[:, 3:6], 'VEC3'), 'TEXCOORD_0': self.acc(vertices[:, 6:8], 'VEC2')},
                'indices': self.acc(np.arange(len(vertices)), 'SCALAR', 5125), 'material': material, 'mode': 4}

    def node(self, name, source_node, primitives, relative_to=None):
        self.doc['meshes'].append({'name': name, 'primitives': primitives})
        node = copy.deepcopy(source_node)
        node.pop('children', None)
        node['name'] = name; node['mesh'] = len(self.doc['meshes'])-1
        if relative_to is not None:
            node['translation'] = (np.array(source_node.get('translation', [0, 0, 0]))-relative_to).tolist()
        self.doc['nodes'].append(node)
        return len(self.doc['nodes'])-1

    def save(self, path, roots):
        self.doc['scenes'][0]['nodes'] = roots
        self.doc['buffers'] = [{'byteLength': len(self.bin)}]
        self.doc.setdefault('extras', {}).update({'doorId': DOOR_ID, 'status': 'private pending candidate; not registered or runtime integrated'})
        j = json.dumps(self.doc, separators=(',', ':'), ensure_ascii=False).encode()
        j += b' '*(-len(j) % 4)
        b = bytes(self.bin)+b'\0'*(-len(self.bin) % 4)
        result = struct.pack('<III', 0x46546c67, 2, 12+8+len(j)+8+len(b))
        result += struct.pack('<II', len(j), 0x4e4f534a)+j+struct.pack('<II', len(b), 0x004e4942)+b
        path.write_bytes(result)
        return {'file': path.name, 'bytes': len(result), 'sha256': sha(result)}


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--prepared', type=Path, required=True)
    ap.add_argument('--decoded', type=Path, required=True)
    ap.add_argument('--output', type=Path, required=True)
    args = ap.parse_args()
    args.prepared = args.prepared.resolve()
    args.decoded = args.decoded.resolve()
    args.output = args.output.resolve()
    if any(args.output == p or p in args.output.parents for p in (args.prepared, args.decoded)):
        ap.error('Output must be outside both immutable input directories.')
    if args.output.exists() and (not args.output.is_dir() or any(args.output.iterdir())):
        ap.error('Output must be a new or empty directory; existing candidates are never overwritten.')
    visual = args.prepared/'models/world/shopping-mall/unit-ge02.v1.glb'
    packed_path = args.prepared/'models/world/shopping-mall/shopping-mall-colliders.v1.bin'
    manifest_path = args.prepared/'collision-review/mall-collision-manifest.json'
    collision_glb = args.prepared/'collision-review/shopping-mall-collision.glb'
    source_hashes = {str(p): sha(p.read_bytes()) for p in [visual, packed_path, manifest_path, collision_glb]}
    require(source_hashes[str(visual)] == VISUAL_SHA, 'Original GE02 visual digest mismatch')
    require(source_hashes[str(packed_path)] == COLLISION_SHA, 'Original full collision digest mismatch')
    require(source_hashes[str(manifest_path)] == COLLISION_MANIFEST_SHA, 'Collision manifest digest mismatch')
    require(source_hashes[str(collision_glb)] == COLLISION_REVIEW_GLB_SHA, 'Collision review GLB digest mismatch')
    decode = json.loads((args.decoded/'decode-receipt.json').read_text())
    require(decode.get('format') == 'avensky-ge02-exact-decode' and decode.get('version') == 1,
            'Unsupported decode receipt format/version')
    require(decode.get('sourceSha256') == VISUAL_SHA and decode.get('sourceBytes') == visual.stat().st_size,
            'Decoded source identity mismatch')
    require(isinstance(decode.get('decoded'), list) and isinstance(decode.get('textures'), list),
            'Decode receipt file lists missing')
    require(len(decode['decoded']) == 2 and {r.get('file') for r in decode['decoded']} == set(DECODED_SHA),
            'Decode receipt must contain exactly the pinned GE02 JSON and binary')
    original_doc, _ = read_glb(visual)
    expected_images = {Path(image['uri']).name for image in original_doc['images']}
    require(len(decode['textures']) == len(expected_images) and
            {r.get('file') for r in decode['textures']} == expected_images, 'Decode texture list mismatch')
    for row in decode['decoded']+decode['textures']:
        require(isinstance(row, dict) and isinstance(row.get('file'), str) and
                Path(row['file']).name == row['file'] and '/' not in row['file'] and '\\' not in row['file'],
                'Decode file paths must be plain receipt-relative filenames')
        require(row['file'] in DECODED_SHA or re.fullmatch(r'texture-[a-f0-9]{64}\.jpg', row['file']),
                'Unexpected decode filename')
        path = (args.decoded/row['file']).resolve()
        require(path.parent == args.decoded, 'Decode file escapes its input directory')
        b = (args.decoded/row['file']).read_bytes()
        require(len(b) == row.get('bytes') and sha(b) == row.get('sha256'), 'Decoded file digest mismatch')
        expected = DECODED_SHA.get(row['file'], row['file'][8:72])
        require(sha(b) == expected, 'Decoded file does not match the pinned reviewed derivation')
    source = json.loads((args.decoded/'unit-ge02.gltf').read_text())
    buffers = [(args.decoded/b['uri']).read_bytes() for b in source['buffers']]
    require(len(buffers) == 1 and not source.get('animations'), 'Unexpected decoded buffers or animation')
    nodes = {n.get('extras', {}).get('sourceNode'): n for n in source['nodes']}
    body, handle, printing = [nodes[i] for i in (248, 249, 250)]
    collision_meta = json.loads(manifest_path.read_text())
    door = next(x for x in collision_meta['doors'] if x['node'] == 249)
    require(door['name'] == 'Empty_GE02_Door_Leaf' and door['defaultState'] == 'closed', 'Wrong source door')
    hinge = np.array(door['worldMatrix']).reshape(4, 4).T[:3, 3]
    require(np.allclose(np.array(door['worldMatrix']).reshape(4, 4).T[:3, :3], np.eye(3)), 'Unexpected hinge basis')
    cdoc, cbuffers = read_glb(collision_glb)
    cnodes = {n['extras']['sourceNode']: n for n in cdoc['nodes']}
    _, cv, ci = primitive(cdoc, cbuffers, cnodes[249], 0)
    _, sv, si = primitive(cdoc, cbuffers, cnodes[248], 0)
    cgroups = components(cv, ci)
    require(len(cgroups) == 2 and all(len(g) == 12 for g in cgroups), 'Source leaf must contain panel and handle')
    panel_group = max(cgroups, key=lambda g: np.ptp(cv[ci[g]], axis=(0, 1))[1])
    panel_collision_bounds = bounds(cv[ci[panel_group]].reshape(-1, 3))
    body_prs = source['meshes'][body['mesh']]['primitives']
    hp = next(i for i, p in enumerate(body_prs) if source['materials'][p['material']]['name'] == 'SM_Hoarding_Graphic')
    hoarding_pr, hv, hi = primitive(source, buffers, body, hp)
    candidates = []
    for group in components(hv, hi):
        b = bounds(hv[hi[group]].reshape(-1, 3))
        error = np.max(np.abs(np.array([b['min'], b['max']])-np.array([panel_collision_bounds['min'], panel_collision_bounds['max']])))
        if len(group) == 12 and error < 0.001:
            candidates.append(group)
    require(len(candidates) == 1, 'Panel must be a unique matched source component')
    panel_ids = candidates[0]
    static_ids = [i for i in range(len(hi)) if i not in set(panel_ids)]
    require(len(panel_ids) == 12 and len(static_ids) == 36, 'Unexpected panel/static partition')
    panel_bound = bounds(hv[hi[panel_ids]].reshape(-1, 3))
    # Infer the frame aperture from the source's three exact box runs, not the name alone.
    fp = next(i for i, p in enumerate(body_prs) if source['materials'][p['material']]['name'] == 'SM_Black_Steel')
    _, fv, fi = primitive(source, buffers, body, fp)
    require(len(fi) == 36, 'Unexpected source frame triangle count')
    frame_boxes = [bounds(fv[fi[i:i+12]].reshape(-1, 3)) for i in range(0, 36, 12)]
    posts = sorted([b for b in frame_boxes if b['max'][1]-b['min'][1] > 2], key=lambda b: b['min'][2])
    headers = [b for b in frame_boxes if b['max'][1]-b['min'][1] < .1]
    require(len(posts) == 2 and len(headers) == 1, 'Source frame must have two posts and one header')
    opening = {'yMin': max(0., posts[0]['min'][1], posts[1]['min'][1]), 'yMax': headers[0]['min'][1],
               'zMin': posts[0]['max'][2], 'zMax': posts[1]['min'][2]}
    require(.89 < opening['zMax']-opening['zMin'] < .91 and 2.09 < opening['yMax'] < 2.11,
            'Measured aperture differs from the reviewed opening')
    ppi = next(i for i, p in enumerate(source['meshes'][printing['mesh']]['primitives'])
               if source['materials'][p['material']]['name'] == 'SM_Print_Hoarding_Let3')
    ppr, pv, pi = primitive(source, buffers, printing, ppi)
    normals = accessor(source, buffers, ppr['attributes']['NORMAL'])
    uv = accessor(source, buffers, ppr['attributes']['TEXCOORD_0'])
    graphic_tris = np.column_stack([pv, normals, uv])[pi]
    static_graphic, removed_opening = partition_rect(graphic_tris, opening)
    patch_rect = {'yMin': panel_bound['min'][1], 'yMax': panel_bound['max'][1],
                  'zMin': panel_bound['min'][2], 'zMax': panel_bound['max'][2]}
    _, leaf_graphic = partition_rect(graphic_tris, patch_rect)
    require(abs(yz_area(static_graphic)+yz_area(removed_opening)-yz_area(graphic_tris)) < 1e-8,
            'Decal area partition is not conserved')
    require(0 < yz_area(removed_opening)-yz_area(leaf_graphic) < .05, 'Unexpected decal reveal area')
    # Split only the final registered wall mesh's uniquely matched 24 source leaf faces.
    packed = json.loads(packed_path.read_bytes())
    colliders = packed['assets'][0]['colliders']
    walls = next(c for c in colliders if c['role'] == 'walls')
    wv = np.array(walls['vertices'])
    target = {triangle_key(cv[t]): i for i, t in enumerate(ci)}
    require(len(target) == 24, 'Source leaf collision must contain 24 distinct triangles')
    matches = []
    for i, t in enumerate(walls['indices']):
        key = triangle_key(wv[t])
        if key in target:
            matches.append((i, target[key]))
    require(len(matches) == 24 and len({i for _, i in matches}) == 24,
            'Registered collision leaf match must be exact and unique')
    remove = {i for i, _ in matches}
    original_wall_indices = walls['indices']
    walls['indices'] = [t for i, t in enumerate(original_wall_indices) if i not in remove]
    leaf_global_tris = np.array([wv[original_wall_indices[i]] for i, _ in matches])
    leaf_vertices, leaf_indices = [], []
    index = {}
    for tri in leaf_global_tris:
        ix = []
        for v in tri:
            key = tuple(v)
            if key not in index:
                index[key] = len(leaf_vertices); leaf_vertices.append((v-hinge).tolist())
            ix.append(index[key])
        leaf_indices.append(ix)
    args.output.mkdir(parents=True, exist_ok=True)
    artifacts = []
    def save_json(name, doc):
        data = json_bytes(doc); (args.output/name).write_bytes(data)
        row = {'file': name, 'bytes': len(data), 'sha256': sha(data)}; artifacts.append(row); return row
    body_collision = {'format': 'avensky-private-ge02-static-collision', 'doorId': DOOR_ID,
        'frame': 'Original mall source metres, Y up; identity transform', 'sourceNode': 248,
        'vertices': sv.tolist(), 'indices': si.tolist(), 'role': 'walls',
        'note': 'Exact source static body; includes its original thin shop-floor piece. Shared gallery floor is not copied.'}
    save_json('GE02-Static-Collision.json', body_collision)
    save_json('GE02-Hinged-Leaf-Collision.json', {'format': 'avensky-private-door-collision', 'doorId': DOOR_ID,
        'hingeSourcePosition': hinge.tolist(), 'axis': [0, 1, 0], 'sourceNode': 249,
        'vertices': leaf_vertices, 'indices': leaf_indices, 'role': 'walls',
        'closedAngleRadians': 0, 'openAngleRadians': -math.pi/2,
        'note': 'Exact registered source leaf triangles translated to the source-derived hinge; not a new registered/runtime collider.'})
    save_json('Mall-Static-Without-GE02-Leaf.bin', packed)
    # Static pieces retain original accessors/transforms. Only decal intersection vertices are new.
    def make_view(mode, path):
        b = Builder(source, buffers[0], args.decoded)
        roots = []
        if mode != 'leaf':
            prs = copy.deepcopy(body_prs); prs[hp] = b.filtered(hoarding_pr, hi[static_ids])
            roots.append(b.node('GE02_Static_Body', body, prs))
            prs = copy.deepcopy(source['meshes'][printing['mesh']]['primitives'])
            prs[ppi] = b.graphic(static_graphic, printing, ppr['material'])
            roots.append(b.node('GE02_Static_Print', printing, prs))
        if mode != 'static':
            children = [b.node('GE02_Leaf_Panel', body, [b.filtered(hoarding_pr, hi[panel_ids])], hinge),
                        b.node('GE02_Leaf_Handle', handle, copy.deepcopy(source['meshes'][handle['mesh']]['primitives']), hinge),
                        b.node('GE02_Leaf_Print', printing, [b.graphic(leaf_graphic, printing, ppr['material'])], hinge)]
            angle = -math.pi/2 if mode == 'open' else 0.
            parent = {'name': 'GE02_Hinge', 'children': children, 'rotation': [0, math.sin(angle/2), 0, math.cos(angle/2)],
                      'translation': [0, 0, 0] if mode == 'leaf' else hinge.tolist(),
                      'extras': {'doorId': DOOR_ID, 'sourceNode': 249, 'sourcePivot': hinge.tolist(),
                                 'openAngleRadians': -math.pi/2, 'candidateState': 'open' if mode == 'open' else 'closed'}}
            b.doc['nodes'].append(parent); roots.append(len(b.doc['nodes'])-1)
        row = b.save(args.output/path, roots); artifacts.append(row)
        return b
    make_view('static', 'GE02-Static.v1.glb')
    make_view('leaf', 'GE02-Hinged-Leaf.v1.glb')
    make_view('closed', 'GE02-Closed-Review.glb')
    last = make_view('open', 'GE02-Open-Review.glb')
    checks = {
      'exactOriginalVisualDigest': True, 'exactOriginalFullCollisionDigest': True,
      'sourceInputsUnchanged': all(sha(Path(p).read_bytes()) == h for p, h in source_hashes.items()),
      'uniqueMatchedPanelComponent': len(panel_ids) == 12,
      'matchedPanelAndHandleCollisionFaces': len(matches), 'staticSourceNode248TrianglesUnchanged': len(si),
      'wholeMallOtherColliderRolesUnchanged': all(c == o for c, o in zip(colliders,
        json.loads(packed_path.read_bytes())['assets'][0]['colliders']) if c['role'] != 'walls'),
      'wholeMallWallVerticesUnchanged': walls['vertices'] == json.loads(packed_path.read_bytes())['assets'][0]['colliders'][1]['vertices'],
      'wholeMallRemainingWallIndicesUnchangedInOrder': walls['indices'] == [t for i, t in enumerate(original_wall_indices) if i not in remove],
      'decalPartitionAreaResidualSquareMetres': abs(yz_area(static_graphic)+yz_area(removed_opening)-yz_area(graphic_tris)),
      'embeddedImagesUnchanged': len(last.images),
      'runtimeIntegrationTested': False, 'nativeMovementTested': False, 'multiplayerStateTested': False,
    }
    save_json('GE02-Preparation-Checks.json', checks)
    manifest = {'format': 'avensky-private-ge02-door-preparation', 'version': 1, 'doorId': DOOR_ID,
      'candidateId': 'shopping-mall-ge02-hinged-door-pilot-v1',
      'status': 'private source-derived pending candidate; see independently bound review',
      'registered': False, 'active': False, 'originalSourcePreserved': True,
      'sourceInputs': [{'path': p, 'sha256': h} for p, h in source_hashes.items()],
      'decodedInputReceiptSha256': sha((args.decoded/'decode-receipt.json').read_bytes()),
      'frame': {'coordinates': 'Original mall source, Y-up metres', 'shopInteriorDirection': [1, 0, 0],
                'hinge': hinge.tolist(), 'axis': [0, 1, 0], 'closedAngleRadians': 0, 'openAngleRadians': -math.pi/2,
                'pivotEvidence': 'Original source node249 world transform; origin lies on the upper-Z/back-X panel edge. No authored animation clip exists.',
                'preparedNodeTranslationIsNotHinge': handle.get('translation'), 'clearFrameOpeningYZ': opening},
      'selectors': {'bodySourceNode': 248, 'handleSourceNode': 249, 'printSourceNode': 250,
                    'panelMaterial': 'SM_Hoarding_Graphic', 'panelPrimitiveIndex': hp, 'panelTriangleIds': panel_ids,
                    'selectionMethod': 'Unique welded connected component matching original node249 tall panel bounds within 1 mm; 12 triangles.',
                    'handlePrimitiveCount': 1, 'originalCollisionPiece': 89,
                    'registeredWallsRemovedTriangleIds': sorted(remove)},
      'panelVisualBounds': panel_bound, 'panelOriginalCollisionBounds': panel_collision_bounds,
      'originalLeafCollisionBounds': bounds(cv),
      'decalAdaptation': {'sourceMaterial': 'SM_Print_Hoarding_Let3', 'sourceTriangles': len(pi),
          'staticHole': opening, 'movingPatch': patch_rect,
          'staticTriangleCount': len(static_graphic), 'movingPatchTriangleCount': len(leaf_graphic),
          'openingAreaSquareMetres': yz_area(removed_opening), 'movingPatchAreaSquareMetres': yz_area(leaf_graphic),
          'removedRevealRingAreaSquareMetres': yz_area(removed_opening)-yz_area(leaf_graphic),
          'uvMethod': 'Affine barycentric interpolation from each original triangle; original texture bytes/material retained.',
          'reason': 'One original opaque print quad crossed the closed temporary doorway. Its frame-opening reveal must be cleared and the panel patch must move with the leaf.'},
      'images': last.images, 'artifacts': artifacts,
      'limitations': [
          'This is the existing temporary hoarding access door, not a fitted retail shop frontage.',
          'Review models include only the original GE02 thin shop-floor piece; shared mall gallery, shell and other units are absent.',
          'The existing whole-mall source_sha256 is shell-based and does not approve this derivative. Do not replace registered bytes or assume old saves update.',
          'Closed/open poses are review candidates. Continuous sweep, player obstruction, native moving-collider behavior and room-authoritative state require independent acceptance.',
          'No new asset is registered, published, installed or activated. Commercial bytes remain private.'],
      'reproduction': {'decodeScript': 'decode_shopping_mall_door.mjs', 'preparationScript': 'prepare_shopping_mall_door.py',
                       'requirements': 'Node24, @gltf-transform/core+extensions 4.3.0, meshoptimizer; Python3 and NumPy',
                       'pinnedDecodedFiles': DECODED_SHA},
    }
    (args.output/'GE02-Door-Manifest.json').write_bytes(json_bytes(manifest))
    print(json.dumps({'doorId': DOOR_ID, 'panelTriangleIds': panel_ids, 'hinge': hinge.tolist(),
                      'decalRevealRemovedM2': manifest['decalAdaptation']['removedRevealRingAreaSquareMetres'],
                      'artifacts': artifacts, 'manifestSha256': sha((args.output/'GE02-Door-Manifest.json').read_bytes())}, indent=2))


if __name__ == '__main__':
    main()

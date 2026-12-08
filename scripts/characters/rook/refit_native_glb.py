"""Source-preserving Rook medieval fit trials in native GLB mesh coordinates.

Read and patch only VEC3 FLOAT POSITION accessors and their min/max JSON bounds.
All indices, skin weights, material maps, UVs, tangents, other attributes,
rig nodes, skins, animations and images are copied exactly, not rebuilt.

This is an AUTHORING CANDIDATE, not pose-verified or production ready.
The source GLBs and candidate GLBs must stay private.
"""
import argparse
import hashlib
import json
from pathlib import Path
import struct
import numpy as np

VESTS = {'vest-outfit-04', 'vest-outfit-05'}
KILTS = {f'kilt-{i:02d}-vol-2' for i in range(1, 6)}
KAFTANS = {f'kaftan-{i:02d}' for i in range(1, 6)}
HOODS = {f'hood-{i:02d}-vol-2' for i in range(1, 7)}
GORGETS = {'gorget-05-vol-2', 'gorget-outfit-01', 'gorget-outfit-06'}
BELTS = {'belt-01', 'belt-02', 'belt-outfit-01'} | {f'belt-kaftan-{i:02d}' for i in range(1, 6)}
POUCHES = {'pouch-01', 'pouch-02', 'pouch-outfit-01'}
ALLOWED = VESTS | KILTS | KAFTANS | HOODS | GORGETS | BELTS | POUCHES


def parse_glb(raw):
    if raw[:4] != b'glTF' or struct.unpack_from('<I', raw, 4)[0] != 2 or struct.unpack_from('<I', raw, 8)[0] != len(raw):
        raise ValueError('invalid GLB header or byte length')
    offset = 12
    chunks = []
    while offset < len(raw):
        length, kind = struct.unpack_from('<I4s', raw, offset)
        offset += 8
        data = raw[offset:offset+length]
        offset += length
        if len(data) != length or length % 4:
            raise ValueError('invalid GLB chunk')
        chunks.append((kind, data))
    if len(chunks) != 2 or chunks[0][0] != b'JSON' or chunks[1][0] != b'BIN\0':
        raise ValueError('expected exactly JSON and BIN chunks')
    return json.loads(chunks[0][1]), bytearray(chunks[1][1])


def write_glb(doc, binary):
    j = json.dumps(doc, separators=(',', ':'), ensure_ascii=False).encode('utf-8')
    j += b' ' * ((-len(j)) % 4)
    binary = bytes(binary) + b'\0' * ((-len(binary)) % 4)
    total = 12 + 8 + len(j) + 8 + len(binary)
    return b'glTF' + struct.pack('<II', 2, total) + struct.pack('<I4s', len(j), b'JSON') + j + struct.pack('<I4s', len(binary), b'BIN\0') + binary


def position_array(doc, binary, accessor_id):
    a = doc['accessors'][accessor_id]
    view = doc['bufferViews'][a['bufferView']]
    if (a['componentType'] != 5126 or a['type'] != 'VEC3' or 'sparse' in a
        or view.get('byteStride', 12) != 12 or view.get('buffer', 0) != 0):
        raise ValueError('unsupported POSITION representation')
    start = view.get('byteOffset', 0) + a.get('byteOffset', 0)
    stop = start + int(a['count']) * 12
    if start < 0 or stop > len(binary) or stop > view.get('byteOffset', 0) + view['byteLength']:
        raise ValueError('position accessor outside its bufferView')
    return np.frombuffer(binary, dtype='<f4', count=3*a['count'], offset=start).reshape(-1, 3), start, stop


def smoothstep(a, b, t):
    x = max(0., min(1., (t-a)/(b-a)))
    return x*x*(3-2*x)


def warp_piece(vertices, piece):
    """Conservative localized adjustments in original authoring Y-up metres.

    No inward rear-depth movement: the revised rear panels must not be pushed
    into Rook's buttocks or hamstrings. Hardware follows its original fabric.
    """
    p = np.asarray(vertices, dtype=np.float64).copy()
    x, y, z = p[:, 0], p[:, 1], p[:, 2]
    if piece == 'vest-outfit-04':
        factor = np.array([smoothstep(.80, .94, h) * (1-smoothstep(1.50, 1.57, h)) for h in y])
        lateral = np.minimum(np.maximum(np.abs(x)-.105, 0)*.105, .018)*factor
        front = np.minimum(np.maximum(z-.155, 0)*.10, .007)*factor
        p[:, 0] = x - np.sign(x)*lateral
        p[:, 2] = z - front
    elif piece == 'vest-outfit-05':
        factor = np.array([smoothstep(.65, .83, h) * (1-smoothstep(1.50, 1.58, h)) for h in y])
        lateral = np.minimum(np.maximum(np.abs(x)-.09, 0)*.105, .018)*factor
        front = np.minimum(np.maximum(z-.15, 0)*.10, .007)*factor
        p[:, 0] = x - np.sign(x)*lateral
        p[:, 2] = z - front
        hem = np.array([max(0, 1-smoothstep(.69, .90, h)) for h in y])
        p[:, 1] = y + .015*hem
    elif piece in KILTS:
        factor = np.array([smoothstep(.52, .65, h) * (1-smoothstep(1.18, 1.28, h)) for h in y])
        lateral = np.minimum(np.maximum(np.abs(x)-.11, 0)*.085, .012)*factor
        p[:, 0] = x - np.sign(x)*lateral
    elif piece in KAFTANS:
        factor = np.array([smoothstep(.54, .72, h) * (1-smoothstep(1.53, 1.61, h)) for h in y])
        lateral = np.minimum(np.maximum(np.abs(x)-.11, 0)*.07, .012)*factor
        p[:, 0] = x - np.sign(x)*lateral
    elif piece in HOODS:
        # Reduce excess side volume while preserving face opening and rear drape.
        factor = np.array([smoothstep(1.24, 1.43, h) * (1-.12*smoothstep(1.74, 1.84, h)) for h in y])
        lateral = np.minimum(np.maximum(np.abs(x)-.175, 0)*.12, .012)*factor
        p[:, 0] = x-np.sign(x)*lateral
    elif piece in GORGETS:
        lateral = np.minimum(np.maximum(np.abs(x)-.112, 0)*.11, .008)
        p[:, 0] = x-np.sign(x)*lateral
    elif piece in BELTS:
        lateral = np.minimum(np.maximum(np.abs(x)-.145, 0)*.11, .007)
        p[:, 0] = x-np.sign(x)*lateral
    elif piece == 'pouch-outfit-01':
        # Move chevron flap bag toward right-front hip, away from shirt hem.
        p[:, 0] = x+.014
        p[:, 1] = y-.023
        p[:, 2] = z+.009
    elif piece in POUCHES:
        # Small forward offset for only the pouch body.
        p[:, 2] = z+np.where(z>.14, .006, 0)
    else:
        raise ValueError('unsupported garment ID')
    return p.astype('<f4')


def measurements(positions):
    out = {}
    for lo, hi in [(0.65, 0.85), (0.85, 1.05), (1.05, 1.25), (1.25, 1.45), (1.45, 1.60)]:
        q = positions[(positions[:, 1] >= lo) & (positions[:, 1] < hi)]
        if len(q) < 30:
            continue
        out[f'{lo:.2f}-{hi:.2f}'] = {'vertexCount': len(q),
            'halfWidth95': round(float(np.quantile(np.abs(q[:, 0]), .95)), 5),
            'frontDepth95': round(float(np.quantile(q[:, 2], .95)), 5),
            'backDepth05': round(float(np.quantile(q[:, 2], .05)), 5)}
    return out


def make_candidate(source, piece, output, expected_sha=None):
    if piece not in ALLOWED:
        raise ValueError('unapproved garment ID')
    raw = Path(source).read_bytes()
    digest = hashlib.sha256(raw).hexdigest()
    if expected_sha and digest != expected_sha:
        raise ValueError('source SHA-256 does not match approved manifest')
    doc, binary = parse_glb(raw)
    original_binary = bytes(binary)
    count, modifications, changed, mesh_reports = 0, [], [], []
    for mesh in doc['meshes']:
        for primitive in mesh['primitives']:
            ai = primitive['attributes'].get('POSITION')
            if ai is None:
                continue
            positions, start, stop = position_array(doc, binary, ai)
            before = positions.copy()
            after = warp_piece(before, piece)
            displacement = np.linalg.norm(after-before, axis=1)
            movement = float(displacement.max(initial=0))
            bound = .035 if piece == 'pouch-outfit-01' else .023
            if movement > bound:
                raise ValueError('candidate displacement exceeds reviewed safety bound')
            positions[:] = after
            doc['accessors'][ai]['min'] = list(map(float, after.min(axis=0)))
            doc['accessors'][ai]['max'] = list(map(float, after.max(axis=0)))
            modifications.append((start, stop))
            count += len(after)
            changed.append(int(np.count_nonzero(displacement > 1e-6)))
            mesh_reports.append({'mesh': mesh.get('name'), 'vertices': len(after),
                 'modifiedVertices': changed[-1], 'maxDisplacementMetres': round(movement, 6),
                 'before': measurements(before), 'after': measurements(after)})
    mask = bytearray(len(binary))
    for start, stop in modifications:
        mask[start:stop] = b'\1' * (stop-start)
    if not all(old == new for old, new, flag in zip(original_binary, binary, mask) if not flag):
        raise AssertionError('non-POSITION GLB bytes were altered')
    result = write_glb(doc, binary)
    other, bout = parse_glb(result)
    if len(other['meshes']) != len(doc['meshes']) or len(bout) != len(binary):
        raise ValueError('invalid reexport')
    Path(output).parent.mkdir(parents=True, exist_ok=True)
    if Path(output).exists():
        raise FileExistsError('refusing to overwrite existing candidate GLB')
    Path(output).write_bytes(result)
    return {'piece': piece, 'sourceSha256': digest,
            'candidateSha256': hashlib.sha256(result).hexdigest(),
            'sourceBytes': len(raw), 'candidateBytes': len(result),
            'skinnedPrimitives': len(mesh_reports), 'positionVertices': count,
            'modifiedVertices': sum(changed), 'meshes': mesh_reports,
            'notes': ['Trial only: bind pose dimensions, no animated skin clearance',
                      'All non-POSITION geometry, materials, textures and rig data are copied verbatim',
                      'No inward rear-depth displacement; buttock/hamstring clearance remains unverified']}


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--input', type=Path, required=True)
    ap.add_argument('--piece', required=True, choices=sorted(ALLOWED))
    ap.add_argument('--output', type=Path, required=True)
    ap.add_argument('--expected-sha')
    args = ap.parse_args()
    report = make_candidate(args.input, args.piece, args.output, args.expected_sha)
    args.output.with_suffix('.report.json').write_text(json.dumps(report, indent=2) + '\n')
    print('Trial saved:', args.output, 'SHA-256', report['candidateSha256'])


if __name__ == '__main__':
    main()

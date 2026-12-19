"""Offline collision-only candidate. Requires exact private inputs; never installs assets."""
import io, json, struct, sys, zipfile
from pathlib import Path
import numpy as np
from prepare_west_pilots import glb, triangles, hits, digest, checked
from clip_west_apertures import candidate


def require(ok, message):
    if not ok:
        raise ValueError(message)


def encode(d, b):
    d['buffers'][0]['byteLength'] = len(b)
    j = json.dumps(d, separators=(',', ':'), allow_nan=False).encode()
    j += b' ' * (-len(j) % 4)
    require(len(b) % 4 == 0, 'unaligned binary')
    return (struct.pack('<4s4I', b'glTF', 2, 28+len(j)+len(b), len(j), 0x4e4f534a)
            + j + struct.pack('<2I', len(b), 0x004e4942) + b)


def append_accessor(d, b, a, kind, component, target):
    require(len(b) % 4 == 0 and a.nbytes % 4 == 0, 'unaligned view')
    v = len(d['bufferViews'])
    d['bufferViews'].append(dict(buffer=0, byteOffset=len(b), byteLength=a.nbytes, target=target))
    b.extend(a.tobytes())
    k = len(d['accessors'])
    d['accessors'].append(dict(bufferView=v, componentType=component, count=len(a), type=kind,
                               min=np.atleast_1d(a.min(axis=0)).tolist(), max=np.atleast_1d(a.max(axis=0)).tolist()))
    return k


def run(prepared, fragment_dir, output):
    fragment_dir, output = Path(fragment_dir), Path(output)
    fr = (fragment_dir/'receipt.json').read_bytes()
    require(digest(fr) == '06b5ddfed866c0540c198dac5792921800e81c487a9716dd919addf161801ec4', 'receipt revision')
    r = json.loads(fr)
    with checked(prepared, 'b6448da8477fe2250ab800fcbc0f6b3a9587a783cb4db14a94909d725093dd67') as z:
        raw = z.read('collision-review/shopping-mall-collision.glb')
        manifest = z.read('collision-review/mall-collision-manifest.json')
    require(digest(raw) == r['sourceCollisionSha256'] and digest(manifest) == r['sourceCollisionManifestSha256'], 'collision revision')
    d, old = glb(raw)
    original = {n['name']: triangles(d, old, n) for n in d['nodes']}
    require(len(original) == len(d['nodes']) == 759 and sum(map(len, original.values())) == 439553, 'source census')
    b = bytearray(old)
    expected, report = {}, {}
    archive = fragment_dir/'private-aperture-fragments.zip'
    with checked(archive, r['fragmentArchiveSha256']) as z:
        for unit, name, y in [('GW03', 'Empty_GW03', 0.), ('UW03', 'Shopfronts', 5.5)]:
            lo, hi = np.array(r['units'][unit]['bounds'])
            t = original[name]
            _, prior = candidate(t, lo, hi)
            for key, a in prior.items():
                saved = np.load(io.BytesIO(z.read(f'{unit}/collision/{name}/{key}.npy')), allow_pickle=False)
                require(np.array_equal(saved, a), 'fragment mismatch '+key)
            # Reduce the previous 13 mm lip without touching the 12 mm floor finish.
            lo[1] = y + .0121
            require({k for k, v in original.items() if len(hits(v, lo, hi))} == {name}, 'threshold touches other piece')
            stats, patch = candidate(t, lo, hi)
            mask = np.ones(len(t), dtype=bool)
            mask[patch['replace_indices']] = False
            keep = t[mask]
            merged = np.concatenate((keep, patch['retained_fragments'])).astype('<f4')
            # Keep an independent indexed mesh; exact duplicate vertices may share indices.
            vertices, indices = np.unique(merged.reshape(-1, 3), axis=0, return_inverse=True)
            p = next(n for n in d['nodes'] if n['name'] == name)
            mesh = d['meshes'][p['mesh']]
            require(len(mesh['primitives']) == 1 and sum(n.get('mesh') == p['mesh'] for n in d['nodes']) == 1, 'shared or compound mesh')
            prim = mesh['primitives'][0]
            prim['attributes']['POSITION'] = append_accessor(d, b, vertices.astype('<f4'), 'VEC3', 5126, 34962)
            prim['indices'] = append_accessor(d, b, indices.reshape(-1).astype('<u4'), 'SCALAR', 5125, 34963)
            expected[name] = merged.astype(float)
            report[unit] = dict(piece=name, unchangedTriangles=len(keep), outputTriangles=len(merged),
                                oldLowerBound=y+.025, newLowerBound=float(lo[1]), upperBound=float(hi[1]),
                                nominalLipAboveShopFinishMm=.1, **stats)
    result = encode(d, b)
    rd, rb = glb(result)
    require(rb[:len(old)] == old, 'original binary prefix changed')
    od, _ = glb(raw)
    require(rd['nodes'] == od['nodes'] and rd['scenes'] == od['scenes'], 'source identity changed')
    actual = {n['name']: triangles(rd, rb, n) for n in rd['nodes']}
    for name, t in actual.items():
        require(np.array_equal(t, expected.get(name, original[name])), 'reload geometry mismatch '+name)
    for unit, y in [('GW03', 0.), ('UW03', 5.5)]:
        lo, hi = np.array(r['units'][unit]['bounds']); lo[1] = y+.0121
        require(not any(len(hits(t, lo+1e-5, hi-1e-5)) for t in actual.values()), 'interior collision remains')
        # Check the existing floor surface covers the full passage, not just sample points.
        from shapely.geometry import Polygon, box
        from shapely.ops import unary_union
        floor = []
        for t in actual.values():
            flat = t[np.all(np.abs(t[:,:,1]-y) < 1e-5, axis=1)]
            flat = flat[hits(flat, [lo[0], y-1e-5, lo[2]], [hi[0], y+1e-5, hi[2]])]
            floor.extend(Polygon(v[:,[0,2]]) for v in flat if Polygon(v[:,[0,2]]).area > 0)
        target = box(lo[0],lo[2],hi[0],hi[2])
        missing = target.difference(unary_union(floor)).area
        require(missing < 1e-7, 'threshold support gap')
        report[unit]['uncoveredDatumFloorM2'] = missing
        report[unit]['shopFinishRiseMm'] = 12
        report[unit]['nativeThresholdTraversalRequired'] = True
    output.mkdir(parents=True, exist_ok=True)
    (output/'west-collision-candidate.glb').write_bytes(result)
    receipt = dict(evidenceClass='offline collision GLB composition only', active=False, nativeAccepted=False,
                   deployedRevision=None, sourceCollisionSha256=digest(raw), sourceManifestSha256=digest(manifest),
                   fragmentReceiptSha256=digest(fr), candidateSha256=digest(result), candidateBytes=len(result),
                   originalBytes=len(raw), pieces=len(actual), originalTriangles=439553,
                   outputTriangles=sum(map(len,actual.values())), unchangedPieces=len(actual)-len(expected),
                   oldBinaryPrefixPreserved=True, allTrianglesReloadExact=True, strictInteriorHits=0, units=report)
    (output/'receipt.json').write_text(json.dumps(receipt, indent=2, sort_keys=True)+'\n')


if __name__ == '__main__':
    run(*sys.argv[1:])

#!/usr/bin/env python3
"""Offline audit of generated v2 fixture envelopes against the private door candidate."""
import hashlib, json, math, sys
from pathlib import Path
import numpy as np
from shapely.geometry import Polygon, box
from shapely.ops import unary_union

EXPECTED = {
    'GE02-Door-Manifest.json': '69b3b15167e5f97b249ec2d8fd949a4716ee71ec7675eb3f672b71d2017d6a29',
    'Mall-Static-Without-GE02-Leaf.bin': '0d6efc874aa8b04611b8b62f86b7761c8b37fdc19fdafe17c8d2faf6128e98c6',
    'GE02-Hinged-Leaf-Collision.json': '5239498b02b00d46431ec0015a31bd804d7712ade3879ee8e0c35f9efc4318d2',
}

def checked(root, name):
    raw = (root / 'output' / name).read_bytes()
    if hashlib.sha256(raw).hexdigest() != EXPECTED[name]:
        raise ValueError('private source revision changed: ' + name)
    return json.loads(raw)

def triangles(mesh):
    v, i = np.asarray(mesh['vertices'], float), np.asarray(mesh['indices'])
    if v.ndim != 2 or v.shape[1] != 3 or not np.isfinite(v).all() or i.ndim != 2 or i.shape[1] != 3 or i.dtype.kind not in 'iu' or i.min() < 0 or i.max() >= len(v):
        raise ValueError('invalid triangle mesh')
    return v[i]

def contacts(ts, lo, hi):
    lo, hi = np.array(lo), np.array(hi)
    c, h = (lo + hi) / 2, (hi - lo) / 2
    select = np.all(ts.max(1) >= lo - 1e-9, axis=1) & np.all(ts.min(1) <= hi + 1e-9, axis=1)
    count = 0
    for t in ts[select] - c:
        edges = np.roll(t, -1, axis=0) - t
        axes = np.vstack([np.eye(3), np.cross(edges[0], edges[1]), np.cross(edges[:, None, :], np.eye(3)[None, :, :]).reshape(-1, 3)])
        axes = axes[np.linalg.norm(axes, axis=1) > 1e-12]
        p, r = t @ axes.T, np.abs(axes) @ h
        count += int(not np.any((p.min(0) > r + 1e-9) | (p.max(0) < -r - 1e-9)))
    return count

def uncovered(ts, rect, y):
    n = np.cross(ts[:, 1] - ts[:, 0], ts[:, 2] - ts[:, 0])
    norm = np.linalg.norm(n, axis=1)
    mask = (norm > 1e-12) & (n[:, 1] >= .68 * norm) & (np.max(np.abs(ts[:, :, 1] - y), axis=1) < 1e-5)
    polys = [Polygon(t[:, [0, 2]]) for t in ts[mask]]
    return float(rect.difference(unary_union([p.intersection(rect) for p in polys if p.is_valid and p.area > 0 and p.intersects(rect)])).area)

def audit(root, candidate):
    if candidate['candidateId'] != 'shopping-mall-ge02-fixed-fitout-v2' or candidate['unitId'] != 'sd-plaza-bonita/GE02' or candidate['activation'] is not False or candidate['nativeAccepted'] is not False:
        raise ValueError('unexpected candidate')
    e = candidate['fixtureSeatingEvidence']
    if [e['doorManifestSha256'], e['candidateStaticSha256'], e['candidateLeafSha256']] != list(EXPECTED.values()):
        raise ValueError('candidate collision binding changed')
    if e['offsetMetres'] != .012 or e['planBlob'] != '6547e1274defe6990f1e300e8dd26156b2a34063':
        raise ValueError('candidate seating binding changed')
    manifest, packed, leaf = [checked(root, name) for name in EXPECTED]
    mesh = next(a for a in packed['assets'] if a['id'] == 'shopping-mall-galleria')
    parts = {c['role']: triangles(c) for c in mesh['colliders']}
    if len(mesh['colliders']) != 3 or set(parts) != {'floor', 'walls', 'roof'}:
        raise ValueError('collision roles changed')
    static = np.concatenate(list(parts.values()))
    hinge = manifest['frame']['hinge']
    radius = float(np.linalg.norm(triangles(leaf)[:, :, [0, 2]], axis=2).max())
    fixtures = candidate['fixtures']
    if [f['id'] for f in fixtures] != [candidate['unitId'] + '/fixture-0' + str(i) for i in range(1, 5)]:
        raise ValueError('fixture identities changed')
    results = []
    for f in fixtures:
        x0, z0, x1, z1 = f['sourceEnvelope']
        x, y, z = f['sourcePosition']
        h = (f['sourceSize'] if f['kind'] == 'original-authored-box-components' else f['resourceSize'])[1]
        if not np.isfinite([x0,z0,x1,z1,x,y,z,h]).all() or not (x1>x0 and z1>z0 and h>0) or abs(x-(x0+x1)/2)>1e-9 or abs(z-(z0+z1)/2)>1e-9 or y != .012 or f['nominalBaseY'] != 0 or f['seatingOffsetMetres'] != .012 or f['active'] is not False:
            raise ValueError('incorrect generated fixture placement')
        rect = box(x0,z0,x1,z1)
        area = uncovered(static, rect, y)
        raised_hits = contacts(static, [x0,y+.001,z0], [x1,y+h,z1])
        nominal_hits = contacts(static, [x0,.001,z0], [x1,h,z1])
        gap = math.hypot(max(x0-hinge[0],hinge[0]-x1,0),max(z0-hinge[2],hinge[2]-z1,0))-radius
        results.append({'id':f['id'],'baseY':y,'uncoveredM2':area,'raisedHits':raised_hits,'nominalHits':nominal_hits,'fullCircleGapM':gap,'passed':area<=1e-9 and raised_hits==0 and nominal_hits>0 and gap>0})
    return {'evidence':'offline source-envelope replay, not native or actual fixture mesh support','candidateId':candidate['candidateId'],'privateDigests':EXPECTED,'fixtures':results,'passed':all(r['passed'] for r in results),'nativeAccepted':False,'deployedRevision':None}

if __name__ == '__main__':
    root, receipt = Path(sys.argv[1]), json.loads(Path(sys.argv[2]).read_text())
    result = audit(root, receipt.get('candidate', receipt))
    print(json.dumps(result, indent=2))
    raise SystemExit(0 if result['passed'] else 1)

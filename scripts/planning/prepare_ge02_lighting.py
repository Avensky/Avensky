#!/usr/bin/env python3
"""Inactive original GE02 pendant kit; exact private collision clearance, not engine lighting.
Usage: python prepare_ge02_lighting.py EXTRACTED_GE02_PACKAGE
Requires numpy and shapely. Only aggregate receipt/recipe may be published.
"""
import hashlib, json, sys
from pathlib import Path
import numpy as np
from shapely.geometry import Polygon, box
from shapely.ops import unary_union

MANIFEST='69b3b15167e5f97b249ec2d8fd949a4716ee71ec7675eb3f672b71d2017d6a29'
STATIC='0d6efc874aa8b04611b8b62f86b7761c8b37fdc19fdafe17c8d2faf6128e98c6'
LEAF='5239498b02b00d46431ec0015a31bd804d7712ade3879ee8e0c35f9efc4318d2'
PLAN='6547e1274defe6990f1e300e8dd26156b2a34063'
UNIT='sd-plaza-bonita/GE02'
# Public frozen retail-layouts.json targets, not a new survey.
OUTLINE=(8,40,20,48)
FIXTURES=((10.8,40.5,13,41.25,1.05),(10.8,42.1,14.5391,42.64183,2.683768),(10.8,43.5,12.6,44.4,.75),(13.4,43.5,15.92,43.96,1.01))
POSITIONS=((12.5,42.4),(17,42.4),(12.5,46),(17,46))
# Shared immutable render components, local to emitter bottom at y=3.1.
PARTS=(('diffuser',(0,.015,0),(1.2,.03,.30),'#f8f3df'),('housing',(0,.055,0),(1.24,.05,.34),'#363d42'),('stem',(0,.48,0),(.035,.80,.035),'#363d42'),('canopy',(0,.89,0),(.16,.02,.16),'#363d42'))

def checked(path,digest):
    raw=path.read_bytes()
    if hashlib.sha256(raw).hexdigest()!=digest: raise ValueError('revision mismatch: '+path.name)
    return json.loads(raw)

def triangles(m):
    v=np.asarray(m['vertices'],float); i=np.asarray(m['indices'])
    if v.ndim!=2 or v.shape[1]!=3 or not np.isfinite(v).all() or i.ndim!=2 or i.shape[1]!=3 or i.dtype.kind not in 'iu' or i.min()<0 or i.max()>=len(v): raise ValueError('invalid mesh')
    return v[i]

def verify(roles,positions=POSITIONS,ceiling=4.,base=3.1):
    if len(positions)!=4 or len(set(positions))!=4 or not np.isfinite([*sum((tuple(p) for p in positions),()),ceiling,base]).all(): raise ValueError('invalid lights')
    if abs(ceiling-base-.9)>1e-9 or base<3.1-1e-9: raise ValueError('wrong mounting datum')
    if set(roles)!={'floor','roof','walls'}: raise ValueError('missing role')
    roof=roles['roof']; faces=roof[np.max(abs(roof[:,:,1]-ceiling),axis=1)<1e-5]
    polygons=[Polygon(t[:,[0,2]]) for t in faces]
    polygons=[p for p in polygons if p.is_valid and p.area>0]
    rows=[]; footprints=[]
    for i,(x,z) in enumerate(positions,1):
        footprint=box(x-.62,z-.17,x+.62,z+.17)
        if not box(*OUTLINE).contains(footprint) or any(footprint.intersects(p) for p in footprints): raise ValueError('outside unit or overlapping light')
        footprints.append(footprint)
        mount=box(x-.08,z-.08,x+.08,z+.08)
        unsupported=mount.difference(unary_union([p.intersection(mount) for p in polygons if p.intersects(mount)])).area
        # Conservative AABB broad phase: zero overlaps proves clearance; any
        # possible overlap rejects, except the intended 1 mm ceiling contact.
        lo=np.array([x-.62,base,z-.17]); hi=np.array([x+.62,ceiling-.001,z+.17])
        hits={k:int(np.sum(np.all(t.max(1)>=lo,axis=1)&np.all(t.min(1)<=hi,axis=1))) for k,t in roles.items()}
        gap=min((base-(h+.012) for a,b,c,d,h in FIXTURES if footprint.intersects(box(a,b,c,d))),default=base-.012)
        if unsupported>1e-9 or any(hits.values()) or gap<.2: raise ValueError('unverified ceiling, obstruction or furniture clearance')
        rows.append({'id':f'{UNIT}/light-{i:02}', 'sourcePosition':[x,base,z], 'mountY':ceiling,'unsupportedMountM2':unsupported,'possibleStructureHits':hits,'minimumFixtureOrFloorGapM':round(gap,6),'active':False})
    return rows

def run(root):
    p=root/'output'; checked(p/'GE02-Door-Manifest.json',MANIFEST);checked(p/'GE02-Hinged-Leaf-Collision.json',LEAF)
    data=checked(p/'Mall-Static-Without-GE02-Leaf.bin',STATIC)
    asset=next(a for a in data['assets'] if a['id']=='shopping-mall-galleria')
    roles={m['role']:triangles(m) for m in asset['colliders']}
    lights=verify(roles)
    controls=[]
    def reject(name,fn):
        try: fn()
        except ValueError: controls.append(name);return
        raise AssertionError('accepted '+name)
    reject('duplicate location',lambda:verify(roles,(POSITIONS[0],)*4))
    reject('outside shop',lambda:verify(roles,((7,42),*POSITIONS[1:])))
    reject('unsupported ceiling',lambda:verify({**roles,'roof':np.empty((0,3,3))}))
    reject('incorrect datum',lambda:verify(roles,ceiling=3.9))
    reject('nonfinite coordinate',lambda:verify(roles,((float('nan'),42),*POSITIONS[1:])))
    t=np.array([[[12.4,3.4,42.3],[12.6,3.4,42.3],[12.4,3.4,42.5]]])
    reject('inserted obstacle',lambda:verify({**roles,'walls':np.concatenate((roles['walls'],t))}))
    assert lights==verify(roles);controls.append('determinism')
    return {'kind':'offline source collision envelope audit, not engine lighting','unitId':UNIT,'planBlob':PLAN,'manifestSha256':MANIFEST,'staticSha256':STATIC,'leafSha256':LEAF,'sharedResourceId':'retail-pendant-linear-v1','renderParts':PARTS,'lights':lights,'controlsPassed':controls,'suggestedLighting':{'kelvin':3500,'runtimeLightCountTarget':4,'shadows':False,'intensity':'unmeasured; calibrate in engine'},'metrics':{'sharedRenderParts':4,'renderPartInstances':16,'lightPlacements':4,'nativeBodies':None,'nativeColliders':None,'nativeMemoryBytes':None,'nativeTickMs':None},'activation':False,'nativeAccepted':False,'remaining':['actual visual ceiling/material contact','room/floor light residency and GPU measurement','private shelf and cabinet stock support','finished matched storefront and native interaction']}

if __name__=='__main__':
    print(json.dumps(run(Path(sys.argv[1])),indent=2))

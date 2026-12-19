"""Offline collision pairing for the frozen west original fixture kit. No activation."""
import hashlib, json, sys
from pathlib import Path
import numpy as np
import trimesh
from shapely.geometry import Polygon, box
from shapely.ops import unary_union
from prepare_west_pilots import glb, triangles, hits


def sha(b):
    return hashlib.sha256(b).hexdigest()


def read_bound(path, expected):
    b = Path(path).read_bytes()
    if sha(b) != expected:
        raise ValueError('digest mismatch: ' + str(path))
    return b


def run(kit, shell, out):
    kit, out = Path(kit), Path(out)
    r = json.loads(read_bound(kit/'receipt.json', '5f0308f4486f3c59fb2afb98fde95475f6646886b7a52fc40011a05c893505b0'))
    raw = read_bound(shell, 'adb84fea63d282f18ab936c17eb25c03858c960778f93664816bd0224c72c4ad')
    d, b = glb(raw)
    t = np.concatenate([triangles(d,b,n) for n in d['nodes']])
    if len(d['nodes']) != 759 or len(t) != 439169:
        raise ValueError('unexpected collision inventory')
    out.mkdir(exist_ok=False)
    receipt = {'evidenceClass':'offline original fixture visual/collision pair and source support preflight', 'active':False,'nativeAccepted':False,'deployedRevision':None,'shellSha256':sha(raw),'kitReceiptSha256':sha((kit/'receipt.json').read_bytes()),'resources':{},'placements':[],'pendingPrivateResources':[]}
    for key, res in sorted(r['resources'].items()):
        visual = read_bound(kit/(key+'.glb'),res['sha256'])
        scene = trimesh.load(kit/(key+'.glb'),force='scene')
        if len(scene.geometry)!=res['components']:
            raise ValueError('component count mismatch')
        collision = trimesh.Scene()
        for part in res['solidBoxes']:
            lo,hi = np.array(part['min']),np.array(part['max'])
            mat, mesh = scene.graph[part['id']]
            actual = scene.geometry[mesh].copy().apply_transform(mat)
            if not np.allclose(actual.bounds,[lo,hi],atol=1e-6,rtol=0):
                raise ValueError('visual/collision component mismatch')
            m = trimesh.creation.box(extents=hi-lo)
            m.apply_translation((lo+hi)/2)
            collision.add_geometry(m,node_name=part['id'],geom_name=part['id'])
        payload = collision.export(file_type='glb')
        p = out/(key+'.collision.glb'); p.write_bytes(payload)
        reload = trimesh.load(p,force='scene')
        for part in res['solidBoxes']:
            mat, mesh = reload.graph[part['id']]
            actual = reload.geometry[mesh].copy().apply_transform(mat)
            if not np.allclose(actual.bounds,[part['min'],part['max']],atol=1e-6,rtol=0):
                raise ValueError('collision reload mismatch')
        receipt['resources'][key]={'visualSha256':sha(visual),'visualBytes':len(visual),'collisionSha256':sha(payload),'collisionBytes':len(payload),'boxes':len(res['solidBoxes'])}
    support = {}
    for floor in (0.012,5.512):
        q=t[np.all(abs(t[:,:,1]-floor)<1e-5,axis=1)&np.all(t.max(1)>=[-20,floor-1e-4,32],axis=1)&np.all(t.min(1)<=[-7.4,floor+1e-4,40],axis=1)]
        support[floor]=unary_union([poly for tri in q if (poly:=Polygon(tri[:,[0,2]])).area>1e-10])
    reservations=[]
    for p in r['placements']:
        lo=np.array(p['sourceLocalMin']); hi=lo+np.array(p['size'])
        if any(np.all(np.minimum(hi,b)-np.maximum(lo,a)>1e-6) for a,b in reservations):
            raise ValueError('fixture reservations overlap')
        reservations.append((lo,hi))
        uncovered=box(lo[0],lo[2],hi[0],hi[2]).difference(support[p['floorY']]).area
        if uncovered>1e-7 or len(hits(t,lo+[0,.001,0],hi)):
            raise ValueError('revised shell support/clearance failure: '+p['id'])
        if 'resourceId' not in p:
            receipt['pendingPrivateResources'].append({'id':p['id'],'assetId':p['resource']['assetId'],'expectedSourceSha256':p['resource']['sourceSha256'],'reason':'actual mesh pivot and forward axis unavailable; envelope only'})
            continue
        key=p['resourceId']; res=r['resources'][key]
        for part in res['solidBoxes']:
            a=lo+part['min']; z=lo+part['max']; a[1]=max(a[1],lo[1]+.001)
            if len(hits(t,a,z)):
                raise ValueError('component obstructed: '+p['id']+'/'+part['id'])
        receipt['placements'].append({'id':p['id'],'unit':p['unit'],'resourceId':key,'sourceTranslation':lo.tolist(),'floorSupportUncoveredM2':round(uncovered,9),'solidBoxes':len(res['solidBoxes']),'shellObstructionHits':0})
    if len(reservations)!=11 or len(receipt['placements'])!=7 or len(receipt['pendingPrivateResources'])!=4:
        raise ValueError('frozen fixture scope mismatch')
    (out/'receipt.json').write_text(json.dumps(receipt,indent=2,sort_keys=True)+'\n')

if __name__=='__main__':
    run(*sys.argv[1:])

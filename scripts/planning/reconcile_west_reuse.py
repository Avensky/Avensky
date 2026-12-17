"""Offline catalog proxy transform audit; never admits or activates private meshes."""
import csv, hashlib, json, sys
from pathlib import Path
import numpy as np
from prepare_west_pilots import glb, triangles, hits


def bound(path, expected):
    raw = Path(path).read_bytes()
    if hashlib.sha256(raw).hexdigest() != expected:
        raise ValueError('digest mismatch: ' + str(path))
    return raw


def proxy_transform(p, row, catalog):
    res = p['resource']
    if row['item'] != 'prefab-' + res['assetId'] or catalog['world_id'] != row['item'] or catalog['sha256'] != res['sourceSha256']:
        raise ValueError('asset identity mismatch')
    if row['policy'] != 'authored-proxy' or catalog['world_collision'] != 'authored-proxy' or catalog['support'] != 'floor':
        raise ValueError('unsupported placement policy')
    lo, hi = (np.array(json.loads(row[k]), dtype=float) for k in ('localMin', 'localMax'))
    declared = np.array([float(catalog[k]) for k in ('width_m','height_m','depth_m')])
    if not np.all(np.isfinite([lo, hi, declared])) or np.any(hi <= lo) or not np.allclose(hi-lo, declared, atol=2e-6, rtol=0) or not np.allclose(declared,res['sourceSizeMetres'],atol=2e-6,rtol=0):
        raise ValueError('catalog bounds mismatch')
    yaw = res['orientationDegrees']
    if yaw not in (0,90,180,270) or res['scale'] != [1,1,1]:
        raise ValueError('unsupported orientation or scale')
    # Right-handed Y-up rotation; exact quarter turns avoid trigonometric drift.
    c,s = [(1,0),(0,1),(-1,0),(0,-1)][yaw//90]
    rot = np.array([[c,0,s],[0,1,0],[-s,0,c]])
    corners = np.array([[x,y,z] for x in (lo[0],hi[0]) for y in (lo[1],hi[1]) for z in (lo[2],hi[2])]) @ rot.T
    target = np.array(p['sourceLocalMin']); size = np.array(p['size'])
    if not np.all(np.isfinite([target,size])) or not np.allclose(corners.max(0)-corners.min(0),size,atol=2e-6,rtol=0) or abs(target[1]-p['floorY'])>1e-8:
        raise ValueError('reservation bounds mismatch')
    pos = target - corners.min(0)
    return {'id':p['id'],'unit':p['unit'],'assetId':res['assetId'],'sourceSha256':res['sourceSha256'],'proxyCatalogRevision':row['revision'],'yawDegrees':yaw,'sourceLocalTranslation':pos.round(9).tolist(),'proxyMin':(corners.min(0)+pos).round(9).tolist(),'proxyMax':(corners.max(0)+pos).round(9).tolist(),'meshBytesVerified':False,'forwardAxisVerified':False,'active':False}


def run(kit, audit, catalog, shell, out):
    r = json.loads(bound(kit,'5f0308f4486f3c59fb2afb98fde95475f6646886b7a52fc40011a05c893505b0'))
    a = {p['item']:p for p in csv.DictReader(bound(audit,'56ef46355dbb2f19f1194d76202e44b309a280c3260b5c8166426c9d910ef3c7').decode('utf-8-sig').splitlines())}
    c = {p['world_id']:p for p in csv.DictReader(bound(catalog,'304bd187d4367f175106324b24b977b46791b5039ed16b9f1001e8847d6c056b').decode('utf-8-sig').splitlines())}
    d,b = glb(bound(shell,'adb84fea63d282f18ab936c17eb25c03858c960778f93664816bd0224c72c4ad'))
    t = np.concatenate([triangles(d,b,n) for n in d['nodes']])
    if len(d['nodes']) != 759 or len(t) != 439169:
        raise ValueError('unexpected shell inventory')
    result=[]
    for p in r['placements']:
        if p['kind'] != 'registered-private-resource': continue
        key='prefab-'+p['resource']['assetId']
        q=proxy_transform(p,a[key],c[key]); lo=np.array(q['proxyMin']); hi=np.array(q['proxyMax'])
        if len(hits(t,lo+[0,.001,0],hi)): raise ValueError('proxy overlaps shell')
        q['shellObstructionHits']=0
        result.append(q)
    if len(result)!=4 or len({q['id'] for q in result})!=4 or len({q['sourceSha256'] for q in result})!=3: raise ValueError('unexpected fixture scope')
    Path(out).write_text(json.dumps({'evidenceClass':'offline catalog proxy transform only','active':False,'nativeAccepted':False,'deployedRevision':None,'placements':result},sort_keys=True,indent=2)+'\n')

if __name__=='__main__': run(*sys.argv[1:])

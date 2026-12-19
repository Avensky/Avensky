"""Private, inactive west storefront source and fixture preflight. Requires numpy.
No source geometry is modified or distributed. Run against the exact saved packages.
"""
import hashlib, json, re, struct, sys, zipfile
from pathlib import Path
import numpy as np

def digest(b): return hashlib.sha256(b).hexdigest()
def checked(path, sha):
    b=Path(path).read_bytes()
    if digest(b)!=sha: raise ValueError('source digest mismatch: '+str(path))
    return zipfile.ZipFile(path)
def glb(b):
    magic,version,length,n,kind=struct.unpack_from('<4s4I',b)
    if (magic,version,length,kind)!=(b'glTF',2,len(b),0x4e4f534a): raise ValueError('invalid GLB')
    return json.loads(b[20:20+n]),b[28+n:]
def triangles(d,b,node):
    if any(k in node for k in ('matrix','translation','rotation','scale','children')): raise ValueError('unexpected collision transform')
    def accessor(i):
        a=d['accessors'][i];v=d['bufferViews'][a['bufferView']]
        if 'extensions' in v or 'byteStride' in v or 'sparse' in a: raise ValueError('unsupported collision encoding')
        k={'SCALAR':1,'VEC3':3}[a['type']]; dt={5126:'<f4',5125:'<u4',5123:'<u2'}[a['componentType']]
        return np.frombuffer(b,dtype=dt,count=a['count']*k,offset=v.get('byteOffset',0)+a.get('byteOffset',0)).reshape(-1,k)
    out=[]
    for p in d['meshes'][node['mesh']]['primitives']:
        if p.get('mode',4)!=4: raise ValueError('not triangles')
        out.append(accessor(p['attributes']['POSITION'])[accessor(p['indices']).reshape(-1,3)])
    return np.concatenate(out).astype(float)
def hits(t,lo,hi):
    """Inclusive triangle/AABB SAT; not just triangle bounding boxes."""
    lo,hi=np.asarray(lo),np.asarray(hi)
    idx=np.flatnonzero(np.all(t.max(1)>=lo-1e-8,axis=1)&np.all(t.min(1)<=hi+1e-8,axis=1))
    q=t[idx]-(lo+hi)/2; half=(hi-lo)/2
    e=np.roll(q,-1,axis=1)-q
    axes=[np.cross(e[:,0],e[:,1])]+[np.cross(e[:,i],a) for i in range(3) for a in np.eye(3)]
    keep=np.ones(len(q),dtype=bool)
    for axis in axes:
        proj=np.einsum('nvi,ni->nv',q,axis); rad=np.abs(axis)@half
        keep &= (proj.min(1)<=rad+1e-8)&(proj.max(1)>=-rad-1e-8)
    return idx[keep]
def run(archive,plans,out):
    z=checked(archive,'b6448da8477fe2250ab800fcbc0f6b3a9587a783cb4db14a94909d725093dd67')
    p=checked(plans,'4e86ef936058ff28369e7ccf3218fa110befa1d36173b19060fc4f6c1c5b648f')
    raw=z.read('collision-review/shopping-mall-collision.glb'); manifest=z.read('collision-review/mall-collision-manifest.json')
    if digest(manifest)!='9ccada7dbc5ec7a63601adb6f6be605ee59c257f2b649bf1d04fcd48b89835c0': raise ValueError('collision manifest mismatch')
    d,b=glb(raw); pieces={n['name']:triangles(d,b,n) for n in d['nodes']}
    if len(pieces)!=len(d['nodes']) or sum(len(t) for t in pieces.values())!=439553: raise ValueError('collision identity/count mismatch')
    h=p.read('Avensky-Mall-Plan-Inspector.html').decode(); data=json.loads(re.search(r'<script[^>]+id="plan-data"[^>]*>(.*?)</script>',h,re.S).group(1))
    receipt={'evidenceClass':'offline private source and fixture envelope preflight','collisionGlbSha256':digest(raw),'collisionManifestSha256':digest(manifest),'triangles':439553,'pieces':len(pieces),'shops':{},'nativeAccepted':False,'active':False,'deployedRevision':None}
    for unit,y,sha in [('GW03',0,'ac0037ad384484bf7890b339b1b1ede02611a0da2bd0fc235af907150df89ea9'),('UW03',5.5,'49346b77cb09a7ece59c52139013df2ef9005232dd2664ef6fe7a9d14074d7fe')]:
        model=z.read('models/world/shopping-mall/unit-'+unit.lower()+'.v1.glb')
        if digest(model)!=sha: raise ValueError('unit revision mismatch')
        v,_=glb(model);scene=next(s for s in data['scenes'] if s['id']=='fitout-'+unit)
        def query(lo,hi):
            return {name:list(map(int,i)) for name,t in pieces.items() if len(i:=hits(t,lo,hi))}
        # Designed 1.8m centered aperture, 1.85m tall, excludes the 12mm floor finish.
        proposed=query([-10.4,y+.025,35.1],[-7.4,y+1.85,36.9])
        # Source door opening (GW03 only); the exact closed leaf remains included.
        old=query([-9.2,y+.025,32.86],[-7.4,y+1.85,33.72]) if unit=='GW03' else None
        fixtures=[]
        for item in scene['items']:
            f=item.get('detail',{})
            if 'resource' not in f or 'rect' not in f or not f.get('required'): continue
            x0,z0,x1,z1=f['rect']; top=y+f['height']
            q=query([x0,y+.025,z0],[x1,top,z1])
            fixtures.append({'id':f['id'],'resourceKind':f['resource']['kind'],'envelope':f['rect'],'sourceHits':{k:len(v) for k,v in q.items()},'blockedTriangleIndices':q})
        receipt['shops'][unit]={'sourceSha256':sha,'modelBytes':len(model),'visualNodes':[n.get('name') for n in v['nodes']],'compressed': 'EXT_meshopt_compression' in v.get('extensionsUsed',[]),'proposedApertureHits':{k:len(v) for k,v in proposed.items()},'proposedApertureTriangleIndices':proposed,'oldApertureHits':{k:len(v) for k,v in old.items()} if old is not None else None,'fixtures':fixtures,'floorY':y}
    Path(out).write_text(json.dumps(receipt,indent=2,sort_keys=True)+'\n')
if __name__=='__main__':
    if len(sys.argv)!=4: raise SystemExit('usage: prepare_west_pilots.py PREPARED.zip PLAN.zip PRIVATE_RECEIPT.json')
    run(*sys.argv[1:])

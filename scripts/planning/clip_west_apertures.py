"""Private offline aperture candidate: subtract a bounded box from selected triangles.
Requires numpy and the previously saved prepare_west_pilots.py. No world writes.
"""
import hashlib, json, struct, sys, zipfile, io
from pathlib import Path
import numpy as np
from prepare_west_pilots import glb, triangles, hits

def sha(b): return hashlib.sha256(b).hexdigest()
def area(t): return np.linalg.norm(np.cross(t[:,1,:3]-t[:,0,:3],t[:,2,:3]-t[:,0,:3]),axis=1)/2

def half(poly, axis, v, sign):
    # Keep sign*(coordinate-v)>=0. Attributes interpolate at the same edge t.
    if not len(poly): return poly
    out=[]
    for a,b in zip(poly,np.roll(poly,-1,axis=0)):
        da,db=sign*(a[axis]-v),sign*(b[axis]-v)
        if da>=0: out.append(a)
        if (da<0<db) or (db<0<da):
            p=a+(b-a)*(da/(da-db));p[axis]=v;out.append(p)
    return np.asarray(out,dtype=float).reshape(-1,poly.shape[1])

def fan(p):
    if len(p)<3:return []
    out=[]
    for i in range(1,len(p)-1):
        t=np.array([p[0],p[i],p[i+1]])
        if area(t[None])[0]>1e-12:out.append(t)
    return out

def cut(t,lo,hi):
    # Disjoint outside slabs: after extracting one slab, retain only the inside remainder.
    p=t; outside=[]
    for axis in range(3):
        for val,s in [(lo[axis],1),(hi[axis],-1)]:
            if not len(p):break
            d=s*(p[:,axis]-val)
            if np.all(d<=0): # coplanar box face belongs to preserved boundary
                outside.extend(fan(p));p=p[:0];break
            if np.any(d<0):outside.extend(fan(half(p,axis,val,-s)))
            p=half(p,axis,val,s)
    return outside,fan(p)

def candidate(ts,lo,hi):
    ids=hits(ts[:,:,:3],lo,hi); chosen=set(ids.tolist()); kept=[]; removed=[]; mapping=[]; split=0; maxerr=0.
    for i in ids:
        t=ts[i];o,inside=cut(t,lo,hi)
        if inside:split+=bool(o)
        before=area(t[None])[0];after=sum(area(x[None])[0] for x in o+inside)
        maxerr=max(maxerr,abs(before-after))
        if not np.isclose(before,after,rtol=1e-8,atol=1e-9):raise ValueError('area conservation failed')
        kept.extend(o);removed.extend(inside);mapping.extend([int(i)]*len(o))
    a=np.asarray(kept).reshape(-1,3,ts.shape[-1]);r=np.asarray(removed).reshape(-1,3,ts.shape[-1]); idx=np.array([i for i in range(len(ts)) if i not in chosen],dtype=np.int64)
    # Strict interior probe avoids deliberate aperture-boundary faces.
    if len(hits(a[:,:,:3],lo+1e-5,hi-1e-5)):raise ValueError('retained cut face inside aperture')
    if len(hits(ts[idx,:,:3],lo+1e-5,hi-1e-5)):raise ValueError('untouched face inside aperture')
    return {'sourceTriangleCount':len(ts),'intersecting':len(ids),'untouched':len(idx),'retainedFragments':len(a),'removedFragments':len(r),'partiallyClippedFaces':int(split),'retainedAreaM2':float(area(a).sum()),'removedAreaM2':float(area(r).sum()),'maxAreaErrorM2':maxerr}, {'replace_indices':ids,'retained_fragments':a,'retained_source_indices':np.array(mapping,dtype=np.int64),'removed_fragments':r}

def accessor(d,b,i):
    a=d['accessors'][i];v=d['bufferViews'][a['bufferView']];dt=np.dtype({5126:'<f4',5125:'<u4',5123:'<u2',5121:'u1'}[a['componentType']]);k={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}[a['type']]
    if 'sparse' in a or a.get('normalized') or v.get('extensions') or v.get('buffer',0)!=0:raise ValueError('unsupported accessor')
    stride=v.get('byteStride',dt.itemsize*k)
    return np.ndarray((a['count'],k),dtype=dt,buffer=b,offset=v.get('byteOffset',0)+a.get('byteOffset',0),strides=(stride,dt.itemsize))

def store(z,p,arrays):
    for k,a in arrays.items():
        bio=io.BytesIO();np.save(bio,a,allow_pickle=False);z.writestr(zipfile.ZipInfo(p+'/'+k+'.npy'),bio.getvalue(),compress_type=zipfile.ZIP_DEFLATED)

def main(prepared,original,out):
    prepared=Path(prepared);original=Path(original);out=Path(out);out.mkdir(exist_ok=True)
    if sha(prepared.read_bytes())!='b6448da8477fe2250ab800fcbc0f6b3a9587a783cb4db14a94909d725093dd67':raise ValueError('prepared revision')
    orig=original.read_bytes();origsha=sha(orig)
    if origsha!='271c2c3c57c57268ff562508c5a959ff55daf03f1b4aebe66d2d039adc8fa1f4':raise ValueError('source revision')
    d,b=glb(orig);parents={c for n in d['nodes'] for c in n.get('children',[])}
    with zipfile.ZipFile(prepared) as z:
        craw=z.read('collision-review/shopping-mall-collision.glb');m=z.read('collision-review/mall-collision-manifest.json')
    if sha(craw)!='79f4883a4d5d99805acbb873ddcece2ada185b08bd0a6372ebd5a577e8f3f1b5' or sha(m)!='9ccada7dbc5ec7a63601adb6f6be605ee59c257f2b649bf1d04fcd48b89835c0':raise ValueError('collision revision')
    cd,cb=glb(craw);pieces={n['name']:triangles(cd,cb,n) for n in cd['nodes']}
    if len(pieces)!=759 or sum(map(len,pieces.values()))!=439553:raise ValueError('collision source count')
    receipt={'evidenceClass':'offline source-space triangle subtraction candidate; not rendered or native','sourceSha256':origsha,'sourceCollisionSha256':sha(craw),'sourceCollisionManifestSha256':sha(m),'active':False,'nativeAccepted':False,'deployedRevision':None,'units':{}}
    with zipfile.ZipFile(out/'private-aperture-fragments.zip','w') as z:
        for unit,y,allowed,visual in [('GW03',0,'Empty_GW03',{'Empty_GW03','Empty_GW03_Print','Empty_GW03_Door_Leaf'}),('UW03',5.5,'Shopfronts',{'Shopfronts','Empty_UW03','Empty_UW03_Print'})]:
            lo=np.array([-10.4,y+.025,35.1]);hi=np.array([-7.4,y+1.85,36.9]);r={'bounds':[lo.tolist(),hi.tolist()],'collision':{},'visual':[]}
            found={name for name,t in pieces.items() if len(hits(t,lo,hi))}
            if found!={allowed}:raise ValueError('unexpected collision source '+str(found))
            s,a=candidate(pieces[allowed],lo,hi);store(z,unit+'/collision/'+allowed,a);r['collision'][allowed]=s
            for ni,n in enumerate(d['nodes']):
                if n.get('name') not in visual:continue
                if ni in parents or any(k in n for k in ['matrix','rotation','scale','children','skin']):raise ValueError('unexpected node transform')
                trans=np.array(n.get('translation',[0,0,0]));mesh=d['meshes'][n['mesh']]
                for pi,p in enumerate(mesh['primitives']):
                    if p.get('mode',4)!=4 or set(p['attributes'])!={'POSITION','NORMAL','TEXCOORD_0','TEXCOORD_1'}:raise ValueError('unexpected primitive')
                    attr=[accessor(d,b,p['attributes'][k]).astype(float) for k in ['POSITION','NORMAL','TEXCOORD_0','TEXCOORD_1']];attr[0]+=trans
                    ts=np.concatenate(attr,axis=1)[accessor(d,b,p['indices']).reshape(-1,3)]
                    if not len(hits(ts[:,:,:3],lo,hi)):continue
                    s,a=candidate(ts,lo,hi);store(z,f'{unit}/visual/{ni}-{pi}',a);r['visual'].append({'node':n['name'],'nodeIndex':ni,'primitive':pi,'materialIndex':p['material'],'material':d['materials'][p['material']].get('name'),'attributes':['POSITION(world source)','NORMAL','TEXCOORD_0','TEXCOORD_1'],**s})
            receipt['units'][unit]=r
    receipt['fragmentArchiveSha256']=sha((out/'private-aperture-fragments.zip').read_bytes());(out/'receipt.json').write_text(json.dumps(receipt,indent=2,sort_keys=True)+'\n')

if __name__=='__main__':main(*sys.argv[1:])

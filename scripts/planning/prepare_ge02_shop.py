#!/usr/bin/env python3
"""Original GE02 fixture GLB and inactive assembly manifest; no private geometry in source."""
import hashlib, json, math, struct, sys
from pathlib import Path
import numpy as np
from shapely.geometry import Polygon, box
from shapely.ops import unary_union

UNIT='sd-plaza-bonita/GE02'
PLAN='6547e1274defe6990f1e300e8dd26156b2a34063'
PARENT={'GE02-Door-Manifest.json':'69b3b15167e5f97b249ec2d8fd949a4716ee71ec7675eb3f672b71d2017d6a29','Mall-Static-Without-GE02-Leaf.bin':'0d6efc874aa8b04611b8b62f86b7761c8b37fdc19fdafe17c8d2faf6128e98c6','GE02-Hinged-Leaf-Collision.json':'5239498b02b00d46431ec0015a31bd804d7712ade3879ee8e0c35f9efc4318d2'}
SIGNED={'GE02-Static.v1.glb':'a3ee28d8f350a37638ca6be6696f7adeb78b021250fcfb78f29e2d2f3ed43efc','GE02-Hinged-Leaf.v1.glb':'bf23c760e6cf6242c7baf1a70c5e4a8f84a0abe9463ad9979fbc1f92e9bcd02f'}
RECTS=((10.8,40.5,13,41.25,1.05),(10.8,42.1,14.5391,42.64183,2.683768),(10.8,43.5,12.6,44.4,.75),(13.4,43.5,15.92,43.96,1.01))
ROUTES=((8.05,40.3,10.4,47.7),(9.4,45.6,19.5,47.4),(18.5,40.4,19.5,47.6))
LIGHTS=((12.5,42.4),(17,42.4),(12.5,46),(17,46))
STOCK=(((.23,.10,.19),'#c7d6e8'),((.25,.07,.20),'#f8f4e9'),((.20,.15,.12),'#466777'),((.18,.13,.14),'#d5a466'))
def require(ok,msg):
    if not ok: raise ValueError(msg)
def sha(raw): return hashlib.sha256(raw).hexdigest()
def checked(path,digest):
    raw=path.read_bytes(); require(sha(raw)==digest,'revision mismatch: '+path.name); return raw
def triangles(m):
    v=np.asarray(m['vertices'],float); i=np.asarray(m['indices']); require(v.ndim==2 and v.shape[1]==3 and np.isfinite(v).all() and i.ndim==2 and i.shape[1]==3 and i.dtype.kind in 'iu' and i.min()>=0 and i.max()<len(v),'mesh invalid'); return v[i]
def overlap(a,b): return min(a[2],b[2])-max(a[0],b[0])>1e-9 and min(a[3],b[3])-max(a[1],b[1])>1e-9
def clearance(ts,lo,hi):
    lo,hi=np.array(lo),np.array(hi); c,h=(lo+hi)/2,(hi-lo)/2
    select=np.all(ts.max(1)>=lo-1e-9,axis=1)&np.all(ts.min(1)<=hi+1e-9,axis=1)
    for t in ts[select]-c:
        e=np.roll(t,-1,axis=0)-t; axes=np.vstack([np.eye(3),np.cross(e[0],e[1]),np.cross(e[:,None,:],np.eye(3)[None,:,:]).reshape(-1,3)])
        axes=axes[np.linalg.norm(axes,axis=1)>1e-12]; p,r=t@axes.T,np.abs(axes)@h
        if not np.any((p.min(0)>r+1e-9)|(p.max(0)<-r-1e-9)): return False
    return True
def supported(ts,rect,y):
    n=np.cross(ts[:,1]-ts[:,0],ts[:,2]-ts[:,0]); length=np.linalg.norm(n,axis=1)
    mask=(length>1e-12)&(n[:,1]>=.68*length)&(np.max(np.abs(ts[:,:,1]-y),axis=1)<1e-5)
    polys=[Polygon(t[:,[0,2]]) for t in ts[mask]]; return rect.difference(unary_union([p.intersection(rect) for p in polys if p.is_valid and p.area>0 and p.intersects(rect)])).area<=1e-9
def recipe():
    parts=[]; proxies=[]
    for i,(x0,z0,x1,z1,h) in enumerate(RECTS,1):
        ident=f'{UNIT}/fixture-{i:02}'; w,d=x1-x0,z1-z0; origin=np.array([(x0+x1)/2,.012,(z0+z1)/2]); begin=len(parts)
        def add(role,c,s,color,solid=False):
            c,s=np.array(c,float),np.array(s,float); lo,hi=c-s/2,c+s/2
            require(np.all(s>0) and np.all(lo>=np.array([-w/2,0,-d/2])-1e-8) and np.all(hi<=np.array([w/2,h,d/2])+1e-8),'fixture part outside envelope')
            parts.append({'id':ident+'/'+role,'center':(origin+c).tolist(),'size':s.tolist(),'color':color,'solid':solid})
        if i==1:
            for row in [('plinth',(0,.07,0),(2.15,.14,.70),'#3b4b50',True),('case',(0,.46,0),(2.08,.78,.65),'#d8c5a7',True),('worktop',(0,.89,0),(2.2,.08,.75),'#3b4b50',True),('terminal',(-.70,.99,-.10),(.28,.12,.22),'#24343e'),('receipt-tray',(.65,.965,-.12),(.38,.07,.26),'#d8e5e6'),('paper-stack',(.65,1.025,-.12),(.28,.05,.19),'#f8f4e9')]: add(*row)
        elif i==3:
            for row in [('pedestal',(0,.065,0),(1.6,.13,.76),'#45545a',True),('base',(0,.35,0),(1.64,.44,.78),'#d8c5a7',True),('display-top',(0,.61,0),(1.8,.08,.9),'#e1dbc9',True)]: add(*row)
            for j,x in enumerate((-.60,-.20,.20,.60)):
                add(f'art-pad-{j}',(x,.685,-.12),(.31,.07,.46),('#c7d6e8','#f4dcb2','#b6d8cd','#e3b8b5')[j]); add(f'marker-pack-{j}',(x,.70,.29),(.25,.10,.14),('#354b70','#9d533c','#36634f','#8d5385')[j])
        else:
            t=.04
            for row in [('left',(-w/2+t/2,h/2,0),(t,h,d),'#d8c5a7'),('right',(w/2-t/2,h/2,0),(t,h,d),'#d8c5a7'),('back',(0,h/2,-d/2+t/2),(w-2*t,h,t),'#3b4b50'),('cap',(0,h-t/2,t/2),(w-2*t,t,d-t),'#d8c5a7')]: add(*row)
            tiers,count=((.18,.72,1.26,1.8),8) if i==2 else ((.15,.57),6)
            for j,y in enumerate(tiers):
                add(f'tier-{j+1}',(0,y-t/2,t/2),(w-2*t,t,d-t),'#d8c5a7')
                for k in range(count):
                    s,color=STOCK[(j+k)%4]; add(f'stock-{j+1}-{k+1}',(-w/2+t+(k+.5)*(w-2*t)/count,y+s[1]/2,.035),s,color)
            proxies.append({'id':ident+'/proxy','center':(origin+[0,h/2,0]).tolist(),'size':[w,h,d]})
        proxies.extend({'id':p['id']+'/proxy','center':p['center'],'size':p['size']} for p in parts[begin:] if p['solid'])
    for i,(x,z) in enumerate(LIGHTS,1):
        for name,c,s,color in [('diffuser',(0,.015,0),(1.2,.03,.30),'#f8f3df'),('housing',(0,.055,0),(1.24,.05,.34),'#363d42'),('stem',(0,.48,0),(.035,.80,.035),'#363d42'),('canopy',(0,.89,0),(.16,.02,.16),'#363d42')]:
            parts.append({'id':f'{UNIT}/light-{i:02}/{name}','center':[x+c[0],3.1+c[1],z+c[2]],'size':list(s),'color':color,'solid':False})
    require(len({p['id'] for p in parts})==len(parts) and len(proxies)==8,'identity or collider count'); return parts,proxies

def glb(parts):
    # One unit cube vertex/index buffer shared across all immutable color meshes.
    faces=[((1,0,0),[(.5,-.5,-.5),(.5,.5,-.5),(.5,.5,.5),(.5,-.5,.5)]),((-1,0,0),[(-.5,-.5,.5),(-.5,.5,.5),(-.5,.5,-.5),(-.5,-.5,-.5)]),((0,1,0),[(-.5,.5,-.5),(-.5,.5,.5),(.5,.5,.5),(.5,.5,-.5)]),((0,-1,0),[(-.5,-.5,.5),(-.5,-.5,-.5),(.5,-.5,-.5),(.5,-.5,.5)]),((0,0,1),[(.5,-.5,.5),(.5,.5,.5),(-.5,.5,.5),(-.5,-.5,.5)]),((0,0,-1),[(-.5,-.5,-.5),(-.5,.5,-.5),(.5,.5,-.5),(.5,-.5,-.5)])]
    v=[p for n,ps in faces for p in ps]; n=[n for n,ps in faces for p in ps]; idx=[4*i+j for i in range(6) for j in (0,1,2,0,2,3)]
    chunks=[struct.pack('<72f',*sum((list(x) for x in v),[])),struct.pack('<72f',*sum((list(x) for x in n),[])),struct.pack('<36H',*idx)]; binary=b''.join(chunks)
    colors=sorted({p['color'] for p in parts}); materials=[]
    for c in colors:
        rgb=[int(c[k:k+2],16)/255 for k in (1,3,5)]; linear=[v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4 for v in rgb]; materials.append({'name':c,'pbrMetallicRoughness':{'baseColorFactor':linear+[1],'roughnessFactor':.75,'metallicFactor':0}})
    doc={'asset':{'version':'2.0'},'scene':0,'scenes':[{'nodes':list(range(len(parts)))}],'nodes':[{'name':p['id'],'mesh':colors.index(p['color']),'translation':p['center'],'scale':p['size']} for p in parts],'meshes':[{'primitives':[{'attributes':{'POSITION':0,'NORMAL':1},'indices':2,'material':i}]} for i in range(len(colors))],'materials':materials,'buffers':[{'byteLength':len(binary)}],'bufferViews':[{'buffer':0,'byteOffset':sum(map(len,chunks[:i])),'byteLength':len(c),'target':34963 if i==2 else 34962} for i,c in enumerate(chunks)],'accessors':[{'bufferView':0,'componentType':5126,'count':24,'type':'VEC3','min':[-.5]*3,'max':[.5]*3},{'bufferView':1,'componentType':5126,'count':24,'type':'VEC3'},{'bufferView':2,'componentType':5123,'count':36,'type':'SCALAR'}]}
    raw=json.dumps(doc,separators=(',',':'),allow_nan=False).encode(); raw+=b' '*(-len(raw)%4); return struct.pack('<4sIIII',b'glTF',2,28+len(raw)+len(binary),len(raw),0x4e4f534a)+raw+struct.pack('<II',len(binary),0x004e4942)+binary

def run(root,dest,signed=None):
    require(not dest.exists(),'refuse overwrite'); out=root/'output'; m,p,l=[json.loads(checked(out/name,digest)) for name,digest in PARENT.items()]
    require(m['doorId']==UNIT+'/entry-01' and not m['active'] and not m['registered'],'wrong source')
    a=next(x for x in p['assets'] if x['id']=='shopping-mall-galleria'); roles={c['role']:triangles(c) for c in a['colliders']}; require(set(roles)=={'floor','walls','roof'},'collision roles'); ts=np.concatenate(list(roles.values())); hinge=m['frame']['hinge']; radius=float(np.linalg.norm(triangles(l)[:,:,[0,2]],axis=2).max())
    for i,(x0,z0,x1,z1,h) in enumerate(RECTS):
        r=(x0,z0,x1,z1); require(not any(overlap(r,q) for q in ROUTES) and not any(overlap(r,q) for q in RECTS[:i]),'route or fixture conflict'); require(supported(ts,box(*r),.012) and clearance(ts,[x0,.013,z0],[x1,h+.012,z1]),'fixture structure or support'); require(math.hypot(max(x0-hinge[0],hinge[0]-x1,0),max(z0-hinge[2],hinge[2]-z1,0))>radius,'door sweep')
    for r in ROUTES: require(supported(roles['floor'],box(*r),0),'route support')
    for x,z in LIGHTS:
        mount=box(x-.08,z-.08,x+.08,z+.08); roof=roles['roof']; polys=[Polygon(t[:,[0,2]]) for t in roof[np.max(abs(roof[:,:,1]-4),axis=1)<1e-5]]; require(mount.difference(unary_union([q.intersection(mount) for q in polys if q.is_valid and q.area>0 and q.intersects(mount)])).area<=1e-9,'mount support'); require(clearance(ts,[x-.62,3.1,z-.17],[x+.62,3.999,z+.17]),'light collision'); require(all(not overlap((x-.62,z-.17,x+.62,z+.17),r) or 3.1-(r[4]+.012)>.2 for r in RECTS),'light fixture clearance')
    parts,proxies=recipe(); raw=glb(parts); require(raw==glb(recipe()[0]),'nondeterminism'); verified=False
    if signed is not None:
        for name,digest in SIGNED.items(): checked(signed/name,digest)
        verified=True
    receipt={'candidateId':'shopping-mall-ge02-original-furnished-review-v1','unitId':UNIT,'floorId':'G','doorId':UNIT+'/entry-01','planBlob':PLAN,'parentDigests':PARENT,'signedStorefrontRequired':SIGNED,'signedStorefrontVerifiedThisRun':verified,'interior':{'file':'GE02-Original-Furnishings.glb','sha256':sha(raw),'bytes':len(raw)},'fixtureResources':['original-checkout','original-stock-shelf','original-art-display','original-stock-cabinet'],'lightResource':'retail-pendant-linear-v1','collisionProposals':proxies,'metrics':{'renderInstances':len(parts),'uniqueColorMeshes':len({p['color'] for p in parts}),'sharedCubeGeometry':1,'renderTriangles':len(parts)*12,'stockShelfCabinetInstances':sum('/stock-' in p['id'] for p in parts),'fixtureProxyBoxes':len(proxies),'lights':4,'nativeBodies':None,'nativeColliders':None,'nativeTickMs':None},'checks':{'fixtureEnvelopeSupportAndClearance':4,'doorFullCircleClearance':4,'routeSupport':3,'lightMountAndClearance':4,'deterministic':True},'activation':False,'nativeAccepted':False,'deployedRevision':None,'limitations':['Original alternatives replace, never duplicate, the private shelf and cabinet references.','Separate GLB and manifest, not engine scene or a live shop. Decorative stock and light meshes only; no sales, real illumination or native route acceptance.','Signed storefront bytes must be separately verified before full assembly review.']}
    dest.mkdir(); (dest/'GE02-Original-Furnishings.glb').write_bytes(raw); (dest/'receipt.json').write_text(json.dumps(receipt,indent=2)+'\n'); return receipt
if __name__=='__main__': print(json.dumps(run(Path(sys.argv[1]),Path(sys.argv[2]),Path(sys.argv[3]) if len(sys.argv)>3 else None),indent=2))

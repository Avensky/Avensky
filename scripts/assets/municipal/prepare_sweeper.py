"""Prepare the Mint CC0 sweeper. Run python3 prepare_sweeper.py input.glb output.glb
Needs Python 3.10, numpy and scipy. No model, image or licensing data is fetched.
"""
from pathlib import Path
import sys, json, hashlib, struct, zlib
import numpy as np
from scipy.sparse import coo_matrix, csgraph

source = Path(sys.argv[1]).read_bytes()
out = Path(sys.argv[2])
if out.exists() or hashlib.sha256(source).hexdigest() != '3723f0cd491ebc07ededb39b47d3f4b64721452d53a933cf9280342d12752304':
    raise ValueError('Expected the reviewed sweeper and a new output path')
size = struct.unpack_from('<I',source,12)[0]
s = json.loads(source[20:20+size])
b = source[28+size:]
def attr(i):
    a = s['accessors'][i]
    v = s['bufferViews'][a['bufferView']]
    return np.frombuffer(b,dtype={5126:'<f4',5125:'<u4',5123:'<u2'}[a['componentType']],
        count=a['count']*{'VEC3':3,'VEC2':2,'SCALAR':1}[a['type']],
        offset=v.get('byteOffset',0)+a.get('byteOffset',0)).reshape(a['count'],-1)
v, normals, uv, F = attr(0), attr(1), attr(2), attr(3).reshape(-1,3)
V,m = np.unique(np.round(v,5),axis=0,return_inverse=True)
m = m.flatten()
T = m[F]
edges = np.concatenate([T[:,[0,1]],T[:,[0,2]],T[:,[1,2]]],0)
def weld(test):
    e = edges[test[edges].all(1)]
    graph = coo_matrix((np.ones(len(e)),(e[:,0],e[:,1])),(len(V),len(V)))
    return csgraph.connected_components(graph,directed=False)[1]
components = weld(np.ones(len(V),bool))
scale = 2/np.ptp(v[:,0])
offset = (v.max(0)+v.min(0))*.5
offset[1] = v[:,1].min()
W = (v-offset)*scale
x,y,z = ((V-offset)*scale).T
# The repaired heads determine the front edge. Recenter on the original rear edge.
W[:,2] -= W[:,2].min()+2.008
# Reset the front spring pockets inboard of the swept inner tire sidewall.
# Narrow only the axle flanges and frame web, not the fenders or hub stubs.
u,h,d=W.T
t=np.clip((abs(u)-.26)/.15,0,1)*np.clip((.63-abs(u))/.095,0,1)
t*=np.clip((.68-h)/.13,0,1)*np.clip((.405-abs(d-.581))/.115,0,1)
u-=np.sign(u)*t*.115

doc = {'asset':{'version':'2.0','generator':'Avensky | municipal sweeper fit'},
       'buffers':[{}], 'bufferViews':[], 'accessors':[], 'images':[],
       'textures':s['textures'], 'materials':s['materials'], 'meshes':[], 'nodes':[],
       'scenes':[{'nodes':[]}], 'scene':0}
blob = bytearray()
def add(key,value):
    idx = len(doc[key]); doc[key].append(value)
    return idx
def raw(data,target=0):
    view = {'buffer':0,'byteOffset':len(blob),'byteLength':len(data)}
    if target: view['target'] = target
    blob.extend(data)
    blob.extend(b'\0'*(-len(blob)%4))
    return add('bufferViews',view)
def accessor(a,semantic):
    index = semantic=='index'
    a = np.ascontiguousarray(a,'<u2' if index else '<f4')
    if index:a = a.reshape(-1,1)
    assert np.isfinite(a).all()
    item = {'componentType':5123 if index else 5126,'count':len(a),
            'bufferView':raw(a.tobytes(),34963 if index else 34962),
            'type':{1:'SCALAR',2:'VEC2',3:'VEC3',4:'VEC4'}[a.shape[1]]}
    if semantic=='POSITION' or index:
        item['min'] = a.min(0).tolist(); item['max'] = a.max(0).tolist()
    return add('accessors',item)
def primitive(mat,faces,**attrs):
    assert 0<=np.min(faces)<=np.max(faces)<len(attrs['POSITION'])<65535
    return {'indices':accessor(faces,'index'),'material':mat,
            'attributes':{k:accessor(a,k) for k,a in attrs.items()}}
def node(name,primitives,translation=(0,0,0),quaternion=None):
    index = add('meshes',{'name':name,'primitives':primitives}) if type(primitives)==list else primitives
    item = {'name':name,'mesh':index,'translation':list(translation)}
    if quaternion: item['rotation']=list(quaternion)
    doc['scenes'][0]['nodes'].append(add('nodes',item))
    return index
for image in s['images']:
    view = s['bufferViews'][image['bufferView']]
    start = view.get('byteOffset',0)
    add('images',dict(image,bufferView=raw(b[start:start+view['byteLength']])))
# Keep all source colour, packed roughness and tangent detail embedded.
doc['materials'][0]['name'] = 'Municipal enamel'
doc['materials'][0]['normalTexture']['scale'] = .50
doc['materials'][0]['pbrMetallicRoughness']['baseColorFactor'] = [.84,.88,.89,1]
def png(rgb):
    def part(kind,data):
        return struct.pack('>I',len(data))+kind+data+struct.pack('>I',zlib.crc32(kind+data))
    h,w,_ = rgb.shape
    return b'\x89PNG\r\n\x1a\n'+part(b'IHDR',struct.pack('>IIBBBBB',w,h,8,2,0,0,0))+part(b'IDAT',zlib.compress(
        b''.join(b'\0'+row.tobytes() for row in np.clip(rgb,0,255).astype('u1')),9))+part(b'IEND',b'')
def material(name,metal,rough,image=None):
    pbr = {'roughnessFactor':rough,'metallicFactor':metal}
    if image is not None:
        i = add('images',{'name':name,'mimeType':'image/png','bufferView':raw(png(image))})
        pbr['baseColorTexture'] = {'index':add('textures',{'source':i})}
    return add('materials',{'name':name,'pbrMetallicRoughness':pbr})
# Procedural tile maps in UV space. Tire sipes follow the rounded shoulders.
rng = np.random.default_rng(8)
p,t = np.mgrid[-1:1:128j,0:1:512j]
cut = (t*42 + .82*abs(p) + .27*np.floor(p*2.5))%1
tread = np.where(abs(p)<.95,np.where(cut<.13,.36,np.where(cut<.21,1.18,1)),1)
tread *= 1 + .045*rng.standard_normal(p.shape)
rubber = material('Grooved tire rubber',.02,.85,tread[:,:,None]*[255,255,255])
p,t = np.mgrid[0:1:64j,0:1:512j]
fibre = .62+.38*rng.random((1,512))+.04*rng.standard_normal(p.shape)
nylon = material('Sweeping filaments',0,.72,fibre[:,:,None]*[255,248,239])
metal = material('Stamped wheels and fittings',.58,.31)
trim = material('Sleeves and gaskets',.14,.56)
def unit(a):
    return a/np.maximum(np.linalg.norm(a,axis=-1,keepdims=True),1e-10)
def rgb(color):
    return np.array([(color>>16)&255,(color>>8)&255,color&255],float)**2.2/255**2.2
def basis(axis):
    a=unit(np.array(axis,dtype=float))
    v=unit(np.cross([0,0,1] if abs(a[2])<.95 else [1,0,0],a))
    return a,v,np.cross(a,v)
class Batch:
    def __init__(self,mat):
        self.mat=mat
        self.pos=[];self.normal=[];self.color=[];self.uv=[];self.faces=[]
    def push(self,P,N,C,faces,U=None):
        P=np.asarray(P)
        a=len(self.pos);self.pos.extend(P)
        self.normal.extend(unit(np.broadcast_to(N,P.shape)))
        self.color.extend(np.broadcast_to(rgb(C) if np.isscalar(C) else C,P.shape))
        if self.mat in [rubber,nylon]:
            self.uv.extend(U if U is not None else np.zeros((len(P),2)))
        self.faces.extend(a+np.asarray(faces))
    def build(self):
        return primitive(self.mat,self.faces,POSITION=self.pos,NORMAL=self.normal,COLOR_0=np.clip(self.color,0,1),
            **({'TEXCOORD_0':self.uv} if self.uv else {}))
    def revolve(self,profile,color,segments=40,center=(0,0,0),axis=(1,0,0),tread=False):
        a,r,s=basis(axis)
        theta=(2*np.pi/segments)*np.arange(segments+1)[:,None]
        radial=np.cos(theta)*r+np.sin(theta)*s
        j=np.arange(segments)
        # Each profile edge has its own tangents. Angular interpolation stays smooth.
        for i,((x0,r0),(x1,r1)) in enumerate(zip(profile,profile[1:])):
            rr=np.array([x0,x1])
            if not (r0 or r1):continue
            n=radial*(x1-x0)-a*(r1-r0)
            P=np.vstack([center+a*x0+radial*r0,center+a*x1+radial*r1])
            N=np.vstack([n,n])
            k=j+segments+1
            faces=[]
            if r0:faces.extend(np.stack([j,j+1,k],1))
            if r1:faces.extend(np.stack([j+1,k+1,k],1))
            uv=np.stack([np.tile(np.arange(segments+1)/segments,2),
                np.repeat(np.clip(rr/.163+.5,0,1),segments+1)],1) if tread else None
            self.push(P,N,color[i] if type(color)==list else color,faces,uv)
    def tube(self,start,end,r,c,segments=12):
        axis=np.subtract(end,start)
        self.revolve([(0,0),(0,r),(np.linalg.norm(axis),r),(np.linalg.norm(axis),0)],c,segments,start,axis)
    def plate(self,center,u,v,color):
        u=np.asarray(u);v=np.asarray(v);c=np.asarray(center)
        self.push([c-u-v,c+u-v,c+u+v,c-u+v],np.cross(u,v),color,[[0,1,2],[0,2,3]])
    def box(self,center,u,v,w,c):
        axes=np.asarray([u,v,w])
        if np.linalg.det(axes)<0:axes[2]*=-1
        for i in range(3):
            for h in [-1,1]:
                self.plate(center+h*axes[i],h*axes[(i+1)%3],axes[(i+2)%3],c)


# Segment the disconnected wiper, left head and four fused tires. The only
# boundaries are four axle stubs, the RR arch contact and the RH drive spindle.
rd = np.minimum(np.hypot(z-.584,y-.333),np.hypot(z+1.059,y-.333))
labels = weld((abs(x)>.59)&(rd<.336))
sel = np.isin(labels,np.argsort(-np.bincount(labels))[:4])
sel |= (components!=np.argmax(np.bincount(components))) | ((z>1.28)&(y<.378))
keep = ~sel[T].any(1)
idx,ii = np.unique(F[keep],return_inverse=True)
# Build tangent frames from the retained indexed UV chart. A handful of
# degenerate UV corners use an orthogonal fallback, never a zero tangent.
faces=ii.reshape(-1,3)
P=W[idx].astype(float); N=unit(normals[idx].astype(float)); U=uv[idx].astype(float)
a,b,c=faces.T
q1,q2=P[b]-P[a],P[c]-P[a]
s1,t1=(U[b]-U[a]).T
s2,t2=(U[c]-U[a]).T
det=s1*t2-s2*t1
inv=np.divide(1,det,out=np.zeros_like(det),where=abs(det)>1e-12)
S=np.zeros_like(P); B=np.zeros_like(P)
for i in [a,b,c]:
    np.add.at(S,i,unit((q1*t2[:,None]-q2*t1[:,None])*inv[:,None]))
    np.add.at(B,i,unit((q2*s1[:,None]-q1*s2[:,None])*inv[:,None]))
Tn=S-N*(N*S).sum(axis=1,keepdims=True)
for i in np.where(np.linalg.norm(Tn,axis=1)<1e-8)[0]:
    Tn[i]=basis(N[i])[1]
hand=np.where((np.cross(N,Tn)*B).sum(axis=1)<0,-1,1)
body=primitive(0,faces,POSITION=P,NORMAL=N,TEXCOORD_0=U,TANGENT=np.column_stack([unit(Tn),hand]))
fixed = Batch(trim)
rest = T[keep]
original = np.zeros(len(V),int)
original[m] = np.arange(len(m))
ee = np.concatenate([rest[:,[0,1]],rest[:,[1,2]],rest[:,[2,0]]],0)
_,idx,count = np.unique(np.sort(ee,axis=1),return_counts=True,return_index=True,axis=0)
rim = ee[idx[count==1]]
assert len(rim)==58 and len(np.unique(rim))==58
# Close each cut separately with the original perimeter and opposite winding.
labels = csgraph.connected_components(coo_matrix((np.ones(len(rim)),(rim[:,0],rim[:,1])),(len(V),len(V))),directed=False)[1]
assert len(np.unique(labels[rim]))==6
for k in np.unique(labels[rim]):
    loop = rim[labels[rim[:,0]]==k]
    center = W[original[np.unique(loop)]].mean(0)
    for i,j in loop:
        a,b = W[original[[j,i]]]
        fixed.push([a,b,center],np.cross(b-a,center-a),0x23292f,[[0,1,2]])
# Rotate the entire wheel around the true hub. Mirror the shape through
# the profile direction, keeping the same local +X axis on both sides.
def wheel(sign):
    tire,alloy = Batch(rubber),Batch(metal)
    profile = [(-.069,.181),(-.082,.202),(-.091,.241),(-.089,.277),(-.084,.305),
               (-.077,.317),(-.068,.323),(-.051,.323),(-.048,.316),(-.043,.316),
               (-.040,.323),(-.006,.323),(-.003,.316),(.003,.316),(.006,.323),
               (.040,.323),(.043,.316),(.048,.316),(.051,.323),(.068,.323),
               (.077,.317),(.084,.305),(.089,.277),(.091,.241),(.09,.230),
               (.088,.228),(.088,.225),(.09,.223),(.082,.202),(.069,.181),(-.069,.181)]
    colors = [0x25272b,0x2c3034,0x303337,0x2f3235,0x24272a,0x25282b,
              0x303338,0x202226,0x131518,0x1a1d20,0x303337,0x181a1d,0x101316,
              0x1e2124,0x34373b,0x1f2225,0x121418,0x171a1d,0x33363a,
              0x25292e,0x262a30,0x2e3134,0x303337,0x2d3034,0x404246,0x43464b,
              0x26292c,0x2d3033,0x212426,0x202224]
    axis=(sign,0,0)
    tire.revolve(profile,colors,48,axis=axis,tread=True)
    alloy.revolve([(-.093,0),(-.093,.116),(-.061,.144),(-.072,.187),(.074,.187),
                   (.082,.192),(.086,.188),(.086,.178),(.078,.170),(.042,.158),
                   (.039,.145),(.055,.111),(.063,.105),(.063,.074),(.074,.07),(.074,0)],
                  [0x373d44,0x444953,0x878e98,0x9da6af,0xc6cbd0,0xe9edf3,0xd9dfe5,
                   0x949faa,0xb9c3cd,0x5f6972,0xacb4bd,0xd0d5d8,0xadb4be,0x9ea9b2,0x727c88],40,axis=axis)
    alloy.revolve([(.073,0),(.073,.059),(.089,.059),(.094,.051),(.094,0)],
                  [0x252931,0x242932,0x666e78,0x38424d],24,axis=axis)
    for a in np.arange(6)*np.pi/3:
        r=np.array([0,np.cos(a),np.sin(a)])
        alloy.revolve([(.062,0),(.062,.014),(.076,.014),(.080,.011),(.080,0)],
                      [0x333844,0x878e94,0xf2f4f6,0xc0cbd3],6,.089*r,axis)
        # Recesses on the sloping web. Match its measured axial gradient.
        a+=np.pi/6
        r=np.array([0,np.cos(a),np.sin(a)])
        p=np.array([0,-np.sin(a),np.cos(a)])
        theta=(2*np.pi/12)*np.arange(12)[:,None]
        ring=.131*r+.013*np.cos(theta)*r+.029*np.sin(theta)*p
        radius=np.linalg.norm(ring,axis=1)
        ring[:,0]=sign*(.055-.016*(radius-.111)/.034+.001)
        ring=np.vstack([ring,[sign*.0467,*(r[1:]*.131)]])
        faces=[[12,i,(i+1)%12] for i in range(12)]
        alloy.push(ring,[sign,.47*r[1],.47*r[2]],0x161a21,faces if sign==1 else np.flip(faces,1))
    return [tire.build(),alloy.build()]

for sign,side in [(-1,'L'),(1,'R')]:
    mesh = wheel(sign)
    for end,depth in [('F',.581),('R',-1.062)]:
        mesh=node('wheel_'+end+side,mesh,[sign*.731,.323,depth])
        fixed.revolve([(0,0),(0,.050),(.040,.066),(.18,.066),(.18,0)],0x343d43,
                      14,[sign*.481,.323,depth],[sign,0,0])

def brush(sign):
    plate,tufts=Batch(trim),Batch(nylon)
    axis=(0,1,0)
    plate.revolve([(-.116,0),(-.116,.253),(-.112,.266),(-.106,.274),(-.078,.274),
                   (-.065,.267),(-.055,.259),(-.050,.245),(-.044,.237),(-.027,.213),
                   (-.021,.098),(-.012,.08),(0,.069),(0,0)],
                  [0x282b32,0x31363b,0x414a51,0x30373c,0x57616b,0x30363e,0x68737e,
                   0x23292f,0x383f46,0x424d56,0x2b3339,0x657180,0x29333d],48,axis=axis)
    for a in np.arange(8)*np.pi/4:
        p = [.155*np.cos(a),-.027,.155*np.sin(a)]
        plate.tube(p,np.add(p,[0,.011,0]),.012,0xbbc7ce,6)
    # Darker inner sweep skirt behind 72 individually raked nylon bunches.
    tufts.revolve([(-.337,.208),(-.336,.304),(-.113,.216),(-.112,.184),(-.337,.208)],
                  [0x6b310e,0xba5416,0xa1450a,0x8d3c0d],48,axis=axis,tread=True)
    for i in range(72):
        a=2*np.pi*i/72-.025*sign-.0375
        lean=.025*sign
        radius=.338 if i%2==0 else .332
        colors=[0xff8322,0xff972d,0xf38324,0xfb8c27,0xff9e2d]
        col=rgb(colors[i%len(colors)])
        for low,high,q in [(0,.65,1),(.65,1,1.10)]:
            points=[]
            for f in [low,high]:
                angle=a+f*lean
                r=.244+(radius-.244)*f
                for outer,edge in [(0,-1),(1,-1),(1,1),(0,1)]:
                    t=angle+edge*(.0405-.003*f)
                    rad=r-(1-outer)*.031
                    points.append([rad*np.cos(t),-.112-.228*f,rad*np.sin(t)])
            for j in range(4):
                k=(j+1)%4
                p=np.array(points)[[j,k,k+4,j+4]]
                n=np.cross(p[1]-p[0],p[2]-p[0])
                shade=[.46,1,.51,.45][j]
                cols=col[None,:]*shade*q*np.array([.76+.24*low,.76+.24*low,.76+.24*high,.76+.24*high])[:,None]
                tex=np.array([[i/72,low],[(i+1)/72,low],[(i+1)/72,high],[i/72,high]])
                tufts.push(p,n,cols,[[0,1,2],[0,2,3]],tex)
    return [plate.build(),tufts.build()]

for sign,side in [(-1,'L'),(1,'R')]:
    node('brush_'+side,brush(sign),[sign*.662,.340,1.670])
    fixed.revolve([(.335,0),(.335,.042),(.362,.042),(.371,.057),(.405,.057),(.405,0)],
                  0x333a42,20,[sign*.662,0,1.670],[0,1,0])


# Rounded rectangular panels extruded along local Z, with optional rake.
def panel(batch,center,width,height,radius,depth,color,side=1,slope=0):
    ring=[]
    for i in range(4):
        a=(i+.5)*np.pi/2
        offset=np.sign([np.cos(a),np.sin(a)])*np.array([width/2-radius,height/2-radius])
        for t in np.linspace(i*np.pi/2,(i+1)*np.pi/2,5):
            ring.append(offset+[radius*np.cos(t),radius*np.sin(t)])
    ring=np.array(ring)
    base=np.column_stack([ring,ring[:,1]*slope])+center
    front=base+[0,0,side*depth]
    points=np.vstack([front,[*center[:2],center[2]+side*depth]])
    ids=np.arange(len(ring)); nxt=(ids+1)%len(ring)
    faces=np.stack([np.full_like(ids,len(ring)),ids,nxt],axis=1)
    tint=color
    if slope and batch is glass:
        # Cooler sky above, dark dashboard reflection below.
        tint=rgb(color)[None,:]*(1.02+1.5*(points[:,1:2]-center[1]))
    batch.push(points,np.array([0,-slope,1])*side,tint,faces if side>0 else faces[:,::-1])
    for i,j in zip(ids,nxt):
        q=np.array([base[i],base[j],front[j],front[i]])[::side]
        batch.push(q,np.cross(q[1]-q[0],q[2]-q[0]),color,[[0,1,2],[0,2,3]])

# Shield the broken mirror-like windscreen and the baked mark under the
# detached wiper. The replacement blades are mounted through the lower gasket.
glass=Batch(material('Smoked laminated glass',.24,.27))
rake=-.251
def plane(x,y,lift=0):
    return np.array([x,y,1.356+rake*(y-1.7)+lift])
panel(fixed,plane(0,1.717,-.046),1.584,.97,.057,.056,0x161d25,slope=rake)
panel(glass,plane(0,1.717,.007),1.509,.907,.048,.012,0x373e48,slope=rake)
def arm(batch,start,end,width,color):
    direction=end-start
    cross=unit(np.cross(direction,[0,-rake,1]))
    batch.box((start+end)/2,direction/2,width*cross,[0,-rake*.008,.008],color)
for side in [-1,1]:
    a=plane(side*.354,1.241,.04)
    b=plane(side*.354-.080,1.465,.046)
    c=plane(side*.354+.04,1.598,.048)
    fixed.tube(a-[0,0,.057],a,.03,0x141b21)
    arm(fixed,a,b,.014,0x212932)
    arm(fixed,b,c,.012,0x212932)
    arm(fixed,plane(side*.354-.178,1.351,.031),plane(side*.354+.252,1.842,.031),.014,0x11181d)
    # Enclose the distorted pack below the frame. Two debossed service
    # doors sit clear of the wheel envelope even on full steering lock.
    fixed.box([side*.752,.335,-.148],[.157,0,0],[0,.226,0],[0,0,.308],0x303941)
    fixed.box([side*.914,.339,-.148],[.007,0,0],[0,.190,0],[0,0,.276],0x434c55)
    for z0 in [-.365,.071]:
        fixed.box([side*.926,.467,z0],[.009,0,0],[0,.031,0],[0,0,.019],0x9ba7b0)
        fixed.box([side*.937,.464,z0],[.003,0,0],[0,.013,0],[0,0,.010],0x182228)
    for h in [.235,.271,.307]:
        fixed.box([side*.923,h,-.148],[.004,0,0],[0,.007,0],[0,0,.164],0x212b34)
    fixed.revolve([(.10,0),(.10,.082),(.12,.096),(.28,.096),(.29,.101),(.32,.101),
                   (.33,.095),(.58,.095),(.59,.084),(.59,0)],
                  [0x273039,0x3c4953,0x384048,0x171e24,0x65737b,0x2c3641,0x343d47,0x222c34,0x333942],
                  20,[side*.808,0,-.588],[0,1,0])
    # Narrow folding mirror stalks, clear of the door frames.
    h=[side*.916,1.743,1.318]
    fixed.tube([side*.765,1.587,1.373],[side*.90,1.587,1.318],.018,0x29353f)
    fixed.tube([side*.90,1.587,1.318],h,.018,0x29353f)
    panel(fixed,[side*.916,1.743,1.291],.146,.294,.032,.068,0x283039)
    panel(glass,[side*.916,1.743,1.294],.128,.267,.027,.006,0x758896,-1)
# Compact louver pack on the existing blank service access panel.
panel(fixed,[0,1.007,1.389],.687,.341,.027,.074,0x303b43)
panel(fixed,[0,1.007,1.46],.646,.309,.016,.008,0x111820)
for y0 in np.linspace(.893,1.122,7):
    fixed.box([0,y0,1.468],[.301,0,0],[0,.006,-.003],[0,.004,.011],0x54616a)

# Separate lens materials allow the game to drive only the active surfaces.
beacon=material('Amber warning lens',.09,.24)
head=material('Headlight clear optic',.37,.22)
tail=material('Red stop optic',.16,.24)
for sign,side in [(-1,'L'),(1,'R')]:
    rotator=Batch(beacon)
    axis=(0,1,0)
    center=[sign*.52,2.418,.752]
    fixed.revolve([(-.031,0),(-.031,.114),(-.021,.116),(0,.110),(.004,.097),(.004,0)],
                  0x262e35,32,center,axis)
    rotator.revolve([(.002,0),(.002,.103),(.011,.104),(.033,.101),(.038,.102),
                      (.063,.097),(.067,.099),(.093,.094),(.097,.095),(.146,.087),(.162,.081),(.166,.072),(.167,0)],
                    [0xa7480e,0xefa01b,0xf9830d,0xffba2b,0xff9416,0xffc32f,0xfd9213,
                     0xffc42a,0xff9519,0xffae22,0xf28b09,0xffae22],32,axis=axis)
    node('beacon_'+side,[rotator.build()],center)

    beam=Batch(head)
    panel(fixed,[sign*.586,1.115,1.403],.364,.174,.024,.058,0x202731)
    panel(fixed,[sign*.689,1.115,1.458],.101,.136,.014,.014,0xff8e13)
    panel(beam,[sign*.53,1.115,1.457],.194,.126,.015,.016,0xafc1cb)
    for j in [-1,1]:
        beam.revolve([(0,0),(0,.046),(.004,.049),(.009,.044),(.013,.042),(.019,.028),(.020,0)],
                     [0x333f47,0x7e8793,0xd6dce1,0x657583,0xa6b3be,0xeef3f5],20,
                     [sign*.53+j*.047,1.115,1.471],[0,0,1])
    node('headlight_'+side,[beam.build()])

    stop=Batch(tail)
    panel(fixed,[sign*.603,.674,-1.84],.383,.156,.025,.093,0x26313b,-1)
    panel(fixed,[sign*.74,.674,-1.931],.067,.110,.012,.015,0xeb7c15,-1)
    panel(fixed,[sign*.47,.674,-1.931],.064,.110,.012,.015,0xe4ebef,-1)
    panel(stop,[sign*.604,.674,-1.931],.184,.111,.014,.018,0xcb251b,-1)
    for j in range(-2,3):
        panel(stop,[sign*.604+j*.032,.674,-1.948],.018,.082,.006,.005,0xeb352b,-1)
    node('taillight_'+side,[stop.build()])
node('sweeper_body',[body,fixed.build(),glass.build()])

doc['buffers'][0]['byteLength']=len(blob)
j=json.dumps(doc,separators=(',',':')).encode()
j+=b' '*(-len(j)%4)
glb=struct.pack('<4sIII4s',b'glTF',2,28+len(j)+len(blob),len(j),b'JSON')+j+struct.pack('<I4s',len(blob),b'BIN\0')+blob
out.write_bytes(glb)
print(out.name,len(glb),hashlib.sha256(glb).hexdigest())

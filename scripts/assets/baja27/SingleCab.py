"""Build a 2-door, long-bed study from the original Tacoma TRD Pro source GLB.
Python 3.10+, NumPy and SciPy. Source and kit are read only. Distances are metres.
"""
import hashlib,json,struct
from copy import deepcopy
import numpy as np
from scipy.spatial.transform import Rotation
from scipy.interpolate import PchipInterpolator

SOURCE='1a67ce3c2deca657a019d496350e0809a52c8cb9b25a4b4770062039ea33921f'
LENGTH=.640

def unpack(f):
    sig,version,total,n,kind=struct.unpack_from('<4sIII4s',f)
    assert (sig,version,total,kind)==(b'glTF',2,len(f),b'JSON')
    g=json.loads(f[20:20+n]);data=f[28+n:]
    assert len(g['buffers'])==1 and len(data)==struct.unpack_from('<I',f,20+n)[0]
    return g,data

def encode(g,data):
    assert len(data)%4==0
    g['buffers']=[{'byteLength':len(data)}]
    s=json.dumps(g,ensure_ascii=False,separators=(',',':')).encode()
    s+=b' '*(-len(s)%4)
    return struct.pack('<4sIII4s',b'glTF',2,28+len(s)+len(data),len(s),b'JSON')+s+struct.pack('<I4s',len(data),b'BIN\0')+data

def matrix(node):
    if 'matrix' in node:return np.array(node['matrix']).reshape(4,4).T
    m=np.eye(4)
    m[:3,:3]=Rotation.from_quat(node.get('rotation',[0,0,0,1])).as_matrix()@np.diag(node.get('scale',[1]*3))
    m[:3,3]=node.get('translation',[0,0,0])
    return m

def unit(a):
    return a/np.maximum(np.linalg.norm(a,axis=1,keepdims=True),1e-12)

def transform(v,m):
    return v@m[:3,:3].T+m[:3,3]

class Build:
    def __init__(self,donor):
        if hashlib.sha256(donor).hexdigest()!=SOURCE: raise ValueError('Use the original 2024 Metallic Blue GLB')
        self.g,self.data=unpack(donor)
        self.nodes=self.g['nodes']
        self.changed={}

    def primitives(self,i,parent=np.eye(4)):
        node=self.nodes[i]
        mat=parent@matrix(node)
        if 'mesh' in node:
            for p in self.g['meshes'][node['mesh']]['primitives']:yield p,mat
        for c in node.get('children',[]):yield from self.primitives(c,mat)

    def read(self,i):
        a=self.g['accessors'][i]
        v=self.g['bufferViews'][a['bufferView']]
        t=np.dtype({5126:'<f4',5125:'<u4',5123:'<u2'}[a['componentType']])
        cols={'VEC2':2,'VEC3':3,'VEC4':4,'SCALAR':1}[a['type']]
        offset=v.get('byteOffset',0)+a.get('byteOffset',0)
        return np.ndarray((a['count'],cols),t,self.data,offset,(v.get('byteStride',cols*t.itemsize),t.itemsize)).astype(float)

    def add(self,array):
        ix=array.ndim==1
        ar=np.ascontiguousarray(array,dtype='<u4' if ix else '<f4')
        assert np.all(np.isfinite(ar))
        views=self.g['bufferViews'];acc=self.g['accessors'];vid=len(views)
        self.changed[vid]=ar.tobytes()
        views.append(dict(buffer=0,byteLength=ar.nbytes,target=34963 if ix else 34962))
        a=dict(bufferView=vid,componentType=5125 if ix else 5126,count=len(ar),
               type='SCALAR' if ix else 'VEC'+str(ar.shape[1]))
        if not ix and ar.shape[1]==3:a.update(min=ar.min(0).tolist(),max=ar.max(0).tolist())
        acc.append(a)
        return len(acc)-1

    def shift(self,i,d):
        self.nodes[i].setdefault('translation',[0.,0.,0.])[2]+=d

    def shorten(self,i):
        # The new rear wall is a rigid translation. Compress the span of
        # sill, roof and liner that was between it and the front hinges.
        for p,m in self.primitives(i):
            attrs=p['attributes']
            v=transform(self.read(attrs['POSITION']),m)
            if v[:,2].min()>=0:continue
            z=v[:,2].copy()
            start=.050 if i in (274,294) else 0.
            v[:,2]+=LENGTH*np.clip((-z-start)/(.754-start),0,1)
            attrs['POSITION']=self.add(transform(v,np.linalg.inv(m)))
            scale=np.ones((len(z),1));scale[(z<-start)&(z>-.754)]=1-LENGTH/(.754-start)
            rot=m[:3,:3]
            for key in ('NORMAL','TANGENT'):
                if key not in attrs:continue
                ar=self.read(attrs[key])
                w=ar[:,:3]@rot.T
                w[:,2:3]*=(1/scale if key=='NORMAL' else scale)
                ar[:,:3]=unit(w@np.linalg.inv(rot).T)
                attrs[key]=self.add(ar)

    def extend(self,i,zcut):
        # Intersect the panel at a full cross-section in front of the rear flare.
        # Bridge matching cut edges and carry source UVs through both boundaries.
        # The rear fenders, wheel wells, lights, hinges and gate stay where they were.
        for p,m in self.primitives(i):
            attrs=p['attributes'];names=list(attrs)
            arrays={k:self.read(a) for k,a in attrs.items()}
            cols={};n=0
            for k,ar in arrays.items():cols[k]=slice(n,n+ar.shape[1]);n+=ar.shape[1]
            pos=cols['POSITION'];arrays['POSITION']=transform(arrays['POSITION'],m)
            src=np.hstack([arrays[k] for k in names])
            tris=self.read(p['indices']).astype(int).reshape(-1,3)
            z=arrays['POSITION'][:,2]
            moved=z>zcut
            verts=list(src.copy())
            for j in np.flatnonzero(moved):verts[j][pos.start+2]+=LENGTH
            faces=[];cross={}
            def edge(a,b):
                key=tuple(sorted((a,b)))
                if key not in cross:
                    f=(zcut-z[a])/(z[b]-z[a])
                    w=src[a]+f*(src[b]-src[a]);u=w.copy()
                    u[pos.start+2]+=LENGTH
                    cross[key]=(len(verts),len(verts)+1)
                    verts.extend([w,u])
                return cross[key]
            def bridge(a,b):
                # Separate normals and UVs on the new flat longitudinal strip.
                # The factory material retains the same flake density.
                first=len(verts);ids=[a[0],b[0],b[1],a[1]]
                quad=np.array([verts[q] for q in ids])
                d=quad[1,pos]-quad[0,pos]
                if np.linalg.norm(d)<1e-10:return
                # Source normals identify which way the new wall faces.
                if 'NORMAL' in cols:
                    no=quad[:,cols['NORMAL']]@m[:3,:3].T
                    no[:,2]=0
                    quad[:,cols['NORMAL']]=unit(no@np.linalg.inv(m[:3,:3]).T)
                if 'TEXCOORD_0' in cols:
                    uv=cols['TEXCOORD_0']
                    # The donor's body material is a tiling flake map with about
                    # eight repeats per metre. Continue both cut-edge UVs and
                    # add five full repeats, so the two seams land in phase.
                    step=int(np.argmax(np.abs(quad[1,uv]-quad[0,uv])))
                    quad[2:,uv.start+1-step]+=5
                verts.extend(quad)
                faces.extend([(first,first+1,first+2),(first,first+2,first+3)])
            for tri in tris:
                if moved[tri].all() or not moved[tri].any():faces.append(tri);continue
                low=[];high=[]
                for a,b in zip(tri,np.roll(tri,-1)):
                    (high if moved[a] else low).append(a)
                    if moved[a]!=moved[b]:
                        pair=edge(a,b)
                        low.append(pair[0]);high.append(pair[1])
                        if moved[a]:enter=pair
                        else:leave=pair
                for poly in [low,high]:
                    for j in range(1,len(poly)-1):faces.append((poly[0],poly[j],poly[j+1]))
                bridge(enter,leave)
            final=np.array(verts)
            final[:,pos]=transform(final[:,pos],np.linalg.inv(m))
            for k in names:
                ar=final[:,cols[k]]
                if k in ['NORMAL','TANGENT']:ar[:,:3]=unit(ar[:,:3])
                if k=='TANGENT':ar[:,3]=np.where(ar[:,3]<0,-1,1)
                attrs[k]=self.add(ar)
            p['indices']=self.add(np.asarray(faces).reshape(-1))

    def mesh(self,name,prims):
        ms=self.g['meshes'];ms.append(dict(name=name,primitives=prims))
        self.nodes.append(dict(name=name,mesh=len(ms)-1))
        self.nodes[317]['children'].append(len(self.nodes)-1)

    def panel(self,grid,material,side):
        h,w,_=grid.shape; v=grid.reshape(-1,3)
        ix=np.array([[k,k+1,k+w+1,k,k+w+1,k+w] for k in range((h-1)*w) if k%w<w-1]).reshape(-1,3)
        if side<0:ix=ix[:,::-1]
        du=np.gradient(grid,axis=1).reshape(-1,3);dv=np.gradient(grid,axis=0).reshape(-1,3)
        normal=side*unit(np.cross(du,dv))
        attrs=dict(POSITION=self.add(v),NORMAL=self.add(normal),
                   TEXCOORD_0=self.add(np.column_stack([-v[:,2],v[:,1]])*8.15),
                   TANGENT=self.add(np.column_stack([unit(du),np.full(len(v),side)])))
        return dict(attributes=attrs,material=material,mode=4,indices=self.add(ix.ravel()))

    def pillars(self):
        # Front door reveal and original rear-wall corner measured at matching heights.
        # Y, leading X/Z, trailing X/Z. Intermediate rows round the panel in plan.
        samples=np.array([
        [522,817,68,814,-97],[531,833,69,830,-92],[546,844,72,840,-82],[587,873,75,869,-81],
        [636,895,78,888,-99],[702,905,82,899,-119],[755,898,82,896,-124],
        [815,889,82,887,-139],[843,887,82,881,-142],[857,888,82,875,-143],
        [871,892,82,879,-144],[897,895,81,883,-150],[957,897,79,886,-161],
        [1061,897,72,886,-183],[1141,888,65,880,-189],[1218,866,56,865,-193],
        [1251,853,52,853,-193],[1295,818,45,829,-193],[1361,782,39,792,-190],
        [1490,742,25,752,-170],[1590,708,14,715,-163],[1680,674,6,672,-148],
        [1714,663,0,657,-142],[1740,650,-3,645,-135],[1764,637,-6,635,-110],
        [1782,607,-8,601,-112]],float)*.001
        y=np.linspace(samples[0,0],samples[-1,0],121)
        x0,z0,x1,z1=PchipInterpolator(samples[:,0],samples[:,1:],axis=0)(y).T
        parts=[]
        for side in [-1,1]:
            def row(x,z):return np.stack([.0011+side*x,y,z],axis=1)
            shell=[row(x0-.021,z0-.007),row(x0-.008,z0-.001),row(x0-.002,z0-.0015),row(x0,z0-.004)]
            for t in np.linspace(.06,1.,15):
                shell.append(row(x0*(1-t)+x1*t+.003*np.sin(t*np.pi),z0*(1-t)+z1*t))
            shell += [row(x1-.004,z1-.012),row(x1-.023,z1-.021)]
            parts.append(self.panel(np.stack(shell,axis=1),2,side))
            inner=[row(x1-.021,z1-.009),row(x1-.055,z1+.012),row(x0-.057,z0-.011),row(x0-.020,z0-.006)]
            parts.append(self.panel(np.stack(inner,axis=1),1,side))
        self.mesh('SingleCab_Pillars',parts)

    def cab(self):
        parent=self.nodes[317]
        parent['name']='Tacoma_TRD_SingleCab_LongBed'
        parent['children']=[i for i in parent['children'] if i not in {220,225,229}]
        for an in self.g['animations']:
            if an['name']=='OpenDoors':
                channels=[c for c in an['channels'] if c['target']['node'] in (223,227)]
                an['channels']=channels
                an['samplers']=[an['samplers'][c['sampler']] for c in channels]
                for j,c in enumerate(channels):c['sampler']=j
        for i in [197,199,274,277,293,294]:self.shorten(i)
        for i in [206,207,208,*range(211,219),307,308,312]:self.shift(i,LENGTH)
        self.shift(295,.557)
        for i,z in [(301,-.9983),(303,-.9823),(304,-.9782),(306,-.9191)]:self.extend(i,z)
        self.pillars()

    def compact(self):
        # Strip unused rear doors, seat, obsolete accessors and buffer ranges.
        g=self.g
        used=set()
        def visit(i):
            if i in used:return
            used.add(i)
            for j in self.nodes[i].get('children',[]):visit(j)
        for scene in g['scenes']:
            for i in scene['nodes']:visit(i)
        def prune(key,ids):
            order=sorted(set(ids));g[key]=[g[key][i] for i in order]
            return {old:j for j,old in enumerate(order)}
        idx=prune('nodes',used)
        for n in g['nodes']+g['scenes']:
            for k in ['children','nodes']:
                if k in n:n[k]=[idx[j] for j in n[k]]
        for a in g['animations']:
            for c in a['channels']:c['target']['node']=idx[c['target']['node']]
        meshes=prune('meshes',[n['mesh'] for n in g['nodes'] if 'mesh' in n])
        for n in g['nodes']:
            if 'mesh' in n:n['mesh']=meshes[n['mesh']]
        refs=[]
        for m in g['meshes']:
            for p in m['primitives']:
                refs.extend((p['attributes'],k) for k in p['attributes'])
                refs.append((p,'indices'))
        for a in g['animations']:
            for s in a['samplers']:refs.extend([(s,'input'),(s,'output')])
        acc=prune('accessors',[o[k] for o,k in refs])
        for o,k in refs:o[k]=acc[o[k]]
        parts=g['accessors']+g['images']
        views=prune('bufferViews',[s['bufferView'] for s in parts])
        for s in parts:s['bufferView']=views[s['bufferView']]
        binary=bytearray()
        for old,j in views.items():
            v=g['bufferViews'][j];base=v.get('byteOffset',0)
            v['byteOffset']=len(binary)
            binary.extend(self.changed[old] if old in self.changed else self.data[base:base+v['byteLength']])
            binary.extend(b'\0'*(-len(binary)%4))
        return encode(g,binary)

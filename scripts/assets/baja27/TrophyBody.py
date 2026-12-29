"""Shape the No. 27 wide fenders, open the wheel tubs and apply racing vinyl."""
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import connected_components
import numpy as np
from SingleCab import Build,unpack,matrix,unit,transform

class Trophy(Build):
    def __init__(self,data):
        self.g,self.data=unpack(data)
        self.nodes=self.g['nodes']
        self.changed={}
    def each(self,i,parent=np.eye(4)):
        n=self.nodes[i]
        m=parent@matrix(n)
        if 'mesh' in n:
            for p in self.g['meshes'][n['mesh']]['primitives']:
                yield i,p,m,transform(self.read(p['attributes']['POSITION']),m)
        for j in n.get('children',[]):yield from self.each(j,m)
    def strip(self,p,v,m):
        # Weld vertices solely for connectivity so material edges and separate normals survive.
        f=self.read(p['indices']).reshape(-1,3).astype(int)
        pts,remap=np.unique(v.round(4),axis=0,return_inverse=True)
        wf=remap.reshape(-1)[f]
        graph=csr_matrix((np.ones(wf.size),(wf.ravel(),np.roll(wf,1,axis=1).ravel())),shape=(len(pts),len(pts)))
        count,cc=connected_components(graph,directed=False)
        assert count==59
        # Stock fixed A-arms, hubs, struts, rear springs and both axle dummies.
        omit=[0,1,2,4,5,6,7,8,9,10,*range(13,19),46,47,48,49,*range(50,59)]
        f=f[~np.isin(cc[wf[:,0]],omit)]
        kept,ix=np.unique(f,return_inverse=True)
        p['indices']=self.add(ix.ravel())
        # Narrow the frame near the front differential to make room at full wheel lock.
        v[:,0]*=1-.146*(1-smooth(np.abs(v[:,2]-1.792),.50,.88))
        for name,a in p['attributes'].items():
            ar=transform(v,np.linalg.inv(m)) if name=='POSITION' else self.read(a)
            p['attributes'][name]=self.add(ar[kept])
    def shell(self):
        # Front and rear plastic mud tabs are not needed on the competition shell.
        for i in [63,131]:del self.nodes[i]['mesh']
        self.skins={}
        for i,p,m,v in self.each(309):
            if i==142:
                self.strip(p,v,m)
                continue
            if i in (58,59,95,135) and p['material']==2:
                f=self.read(p['indices']).reshape(-1,3).astype(int)
                self.skins[i]=[v[f],m]
            if i>141 or i in (58,59,57,103,104,105,36):continue
            w=shape(v,i)
            if np.max(np.abs(w-v))<1e-8:continue
            if i in (95,135):self.skins[i]=[w[f],m]
            if i in (62,134):p['material']=31
            a=p['attributes']
            a['POSITION']=self.add(transform(w,np.linalg.inv(m)))
            # Differential of the full deformation transports normals and tangent frames.
            jac=np.stack([(shape(v+h,i)-shape(v-h,i))/.00002 for h in np.eye(3)*1e-5],axis=2)
            r=m[:3,:3]
            for key in ('NORMAL','TANGENT'):
                if key not in a:continue
                ar=self.read(a[key])
                d=ar[:,:3]@r.T
                d=np.einsum('ijk,ik->ij',np.linalg.inv(jac).transpose(0,2,1) if key=='NORMAL' else jac,d)
                ar[:,:3]=unit(d@np.linalg.inv(r).T)
                a[key]=self.add(ar)
        self.nodes[309]['name']='Tacoma_Trophy_SingleCab_27'
    def markings(self):
        from Markings import sample,triangles,text_contours
        def label(i,primlist,name):
            # Inherit local panel motion including on both doors and the hood.
            ms=self.g['meshes']
            ms.append(dict(name=name,primitives=primlist))
            self.nodes.append(dict(name=name,mesh=len(ms)-1))
            self.nodes[i].setdefault('children',[]).append(len(self.nodes)-1)
        def make(i,material,xyz,normal,idx):
            m=self.skins[i][1]
            local=transform(xyz,np.linalg.inv(m))
            normals=unit(normal@m[:3,:3])
            return dict(material=material,attributes=dict(POSITION=self.add(local),NORMAL=self.add(normals)),indices=self.add(idx.ravel()),mode=4)
        for side,d in [(1,58),(-1,59)]:
            tag='L' if side==1 else 'R'
            def band(pts):
                return np.array([[-side*z,y] for z,y in pts])
            def pack(i,k,coords):
                xy,idx=triangles(coords)
                xyz=sample(xy,self.skins[i][0],side)
                return make(i,k,xyz,np.tile([float(side),0.,0.],(len(xyz),1)),idx)
            door=[
                pack(d,32,text_contours('27',.523,.293,-side*.625,.977,.082)),
                pack(d,33,[band([(.135,.66),(.803,.66),(.997,.766),(.135,.766)]),
                           band([(.991,.842),(1.063,.842),(1.116,1.127),(1.045,1.127)])]),
                pack(d,34,[band([(.136,.603),(.698,.603),(.776,.645),(.136,.645)]),
                           band([(.941,.842),(.974,.842),(1.027,1.127),(.994,1.127)])]),
                pack(d,32,[band([(.136,.781),(1.023,.781),(1.049,.795),(.136,.795)])])]
            label(d,door,'T27_Door_'+tag)
            bed=[pack(135,32,text_contours('AVENSKY',.515,.098,side*.607,1.063,.020)),
                 pack(135,34,text_contours('B A J A   R A C I N G',.438,.036,side*.605,.969,.007)),
                 pack(135,33,[band([(-.266,.66),(-.690,.66),(-.812,.79),(-.812,.896),(-.685,.766),(-.266,.766)])]),
                 pack(135,34,[band([(-.266,.603),(-.713,.603),(-.812,.703),(-.812,.768),(-.691,.645),(-.266,.645)])]),
                 pack(135,32,[band([(-.266,.781),(-.677,.781),(-.805,.903),(-.785,.903),(-.671,.795),(-.266,.795)])])]
            label(135,bed,'T27_Bed_'+tag)
        # Cut the angled hood stripes on the donor triangles themselves to carry
        # the two pinstripes cleanly over the shoulder without texture stretching.
        hood=[]
        for lo,hi,k in [(.328,.438,33),(.455,.487,34),(.503,.515,32)]:
            pts=[];ix=[];nrm=[]
            for t in self.skins[95][0]:
                normal=np.cross(t[1]-t[0],t[2]-t[0])
                if normal[1]<1e-9:continue
                normal/=np.linalg.norm(normal)
                poly=list(t)
                for vec,limit in [([1,0,.075],lo+.14),([-1,0,-.075],-hi-.14),([0,0,1],1.478),([0,0,-1],-2.501)]:
                    out=[]
                    for a,b in zip(poly,poly[1:]+poly[:1]):
                        x,y=a@vec-limit,b@vec-limit
                        if x>=0:out.append(a)
                        if (x<0)!=(y<0):out.append(a+(b-a)*x/(x-y))
                    poly=out
                    if not poly:break
                if len(poly)<3:continue
                off=len(pts)
                pts.extend(poly);nrm.extend([normal]*len(poly))
                for j in range(1,len(poly)-1):ix.append([off,off+j,off+j+1])
            if len(ix):hood.append(make(95,k,np.asarray(pts)+[0,.0017,0],np.asarray(nrm),np.asarray(ix)))
        label(95,hood,'T27_Hood')
    def finishes(self):
        mats=self.g['materials']
        assert len(mats)==31
        mats[2]['pbrMetallicRoughness']['baseColorFactor']=[.008,.032,.073,1]
        mats[2]['name']='Midnight blue | TRD metallic'
        for name,rgb,metal,rough in [('Flare | competition orange',[.89,.119,.009],.12,.28),
                                    ('Vinyl | luminous white',[.94,.943,.862],.0,.38),
                                    ('Vinyl | sunset',[1.,.165,.007],.04,.36),
                                    ('Vinyl | amber',[1.,.49,.024],.04,.36),
                                    ('Vinyl | carbon',[.008,.011,.017],.0,.42)]:
            mats.append(dict(name=name,doubleSided=True,pbrMetallicRoughness=dict(
                baseColorFactor=[*rgb,1],metallicFactor=metal,roughnessFactor=rough)))

def smooth(x,lo,hi):
    t=np.clip((x-lo)/(hi-lo),0,1)
    return t*t*(3.-2.*t)

def shape(v,i):
    x,y,z=v.T
    ax=np.abs(x)
    front=z>0
    dy=np.maximum(y-.434,0.)
    dz=z-np.where(front,1.792,-1.477)
    r=np.maximum(.0001,np.hypot(dy,dz))
    # Offset lip to follow a wider, higher tire. Roll the shoulder out into the upper quarter.
    trim=smooth(ax,.54,.755)
    if i==1:trim=smooth(ax,.697,.79)
    d=(.056+.019*front)*trim*(1.-smooth(r,.475,.728))*smooth(r,.228,.426)
    width=.198*smooth(ax,.701,.958)*(1.-smooth(r,.535,.82))
    # Bring the forward lip into the bumper and taper the rearward sweep at the door reveal.
    width*=np.where(front,smooth(z,1.203,1.366),1.)
    xx=x+np.sign(x)*width
    if i==0:
        # Re-form the entire inner wheel tub, including the deep inboard return.
        zone=(1.-smooth(r,.434,.63))*smooth(ax,.32,.493)*front*(1.-smooth(ax,.552,.775))
        d+=.139*zone*smooth(r,.19,.325)
        xx-=np.sign(x)*.067*zone
    # Keep the original cab seam fixed and blend into the leading front arch.
    d*=np.where(front,np.clip((z-1.218)/.098,0.,1.),1.)
    return np.column_stack([xx,y+dy*d/r,z+dz*d/r])

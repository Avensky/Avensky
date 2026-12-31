"""Assemble the neutral rig. Game wheel samples drive the arms and dampers."""
import math
import numpy as np
from scipy.spatial.transform import Rotation
from SingleCab import Build,unpack,unit
X=.99
F,R=1.79235709,-1.47652316
BASE=.394013703-.19
TIRE=.47
EXT,BUMP=.28,.23
TAU=math.tau

def rod(r=1,n=16):
    ang=np.arange(n)*TAU/n
    circle=np.c_[np.cos(ang),np.zeros(n),np.sin(ang)]
    pos=np.vstack((circle*r,circle*r+[0,1,0]))
    normal=np.vstack((circle,circle))
    ind=[]
    for i in range(n):
        j=(i+1)%n
        ind.extend([i,i+n,j,j,i+n,j+n])
    return pos,normal,np.array(ind)
def spring(n=9):
    # Unit height. Only axial pitch changes under compression.
    t=np.linspace(0,1,201);a=t*TAU*10.4
    line=np.c_[np.cos(a)*.077,t,np.sin(a)*.077]
    tangent=unit(np.gradient(line,axis=0))
    axis=np.c_[np.cos(a),np.zeros(len(t)),np.sin(a)]
    binormal=np.cross(tangent,axis)
    pos=[];normal=[];ix=[]
    for i,p in enumerate(line):
        for k in range(n):
            u=k*TAU/n
            direction=axis[i]*math.cos(u)+binormal[i]*math.sin(u)
            pos.append(p+direction*[.011,.019,.011]);normal.append(direction)
            if i>0:
                h=i*n+k;j=i*n+(k+1)%n
                ix.extend([h-n,j-n,h,h,j-n,j])
    return np.array(pos),np.array(normal),np.array(ix)
def lugs():
    pos=[];norm=[];ix=[]
    def face(vertices):
        v=np.array(vertices)
        n=np.cross(v[1]-v[0],v[2]-v[0]);n/=np.linalg.norm(n)
        start=len(pos);pos.extend(vertices);norm.extend([n]*4)
        ix.extend([start,start+1,start+2,start,start+2,start+3])
    for i in range(48):
        for j in range(4):
            angle=(i+[0,.34,.65,.05][j])*TAU/48.
            t=Rotation.from_rotvec([angle,0,0])
            x=(j-1.5)*.075
            corners=[]
            for y,dx,dz in [(.416,.042,.023),(.458 if j in (0,3) else .469,.036,.017)]:
                for u,w in [(-1,-1),(-1,1),(1,1),(1,-1)]:
                    corners.append(t.apply([x+u*dx,y,w*dz+u*.011*(1 if j<2 else -1)]))
            face(corners[4:]);face(corners[:4][::-1])
            for k in range(4):
                l=(k+1)%4;face([corners[k],corners[l],corners[4+l],corners[4+k]])
    return np.array(pos),np.array(norm),np.array(ix)
class Rig(Build):
    def __init__(self,src):
        self.g,self.data=unpack(src)
        self.nodes=self.g['nodes'];self.changed={};self.g['asset']['generator']='Avensky | Baja 27 • Four corner rig'
        self.meshcache={}
        self.mats={}
        for name,rgb,m,r in [('Arm',(.128,.158,.167),.84,.24),('Axle',(.054,.063,.072),.66,.28),('Chrome',(.64,.71,.76),.96,.12),('Coil',(.98,.152,.009),.45,.31),('Damper',(.026,.21,.43),.73,.24),('Collar',(.82,.52,.136),.76,.29),('Tread',(.014,.013,.012),.02,.8)]:
            self.mats[name]=len(self.g['materials'])
            self.g['materials'].append(dict(name='Baja 27 / '+name,doubleSided=True,pbrMetallicRoughness=dict(baseColorFactor=[*rgb,1],metallicFactor=m,roughnessFactor=r)))
    def geom(self,role,shape='rod'):
        if (role,shape) not in self.meshcache:
            pos,normal,indices={'rod':rod,'coil':spring,'lugs':lugs}[shape]()
            v=self.add(pos);n=self.add(normal);i=self.add(indices)
            mesh=dict(name=role+' | '+shape,primitives=[dict(attributes={'POSITION':v,'NORMAL':n},material=self.mats[role],indices=i,mode=4)])
            self.meshcache[role,shape]=len(self.g['meshes']);self.g['meshes'].append(mesh)
        return self.meshcache[role,shape]
    def node(self,name,parent=None,**kv):
        n=len(self.nodes)
        self.nodes.append(dict(name=name,**kv))
        if parent!=None:self.nodes[parent].setdefault('children',[]).append(n)
        return n
    def beam(self,name,parent,start,end,radius,role,shape='rod'):
        u=end-start
        length=np.linalg.norm(u,axis=1)
        forward=u/length[:,None]
        axis=np.cross(np.array([0,1,0]),forward)
        quaternion=unit(np.column_stack([axis,1+forward[:,1]]))
        scale=np.c_[np.full(len(u),radius),length,np.full(len(u),radius)]
        self.node(name,parent,mesh=self.geom(role,shape),translation=start[0].tolist(),rotation=quaternion[0].tolist(),scale=scale[0].tolist())
        return length
    def assemble(self):
        src=self.g['scenes'][0]['nodes'][:]
        b=self.node('TT27_Sprung',children=src,translation=[0,TIRE-BASE,0])
        self.g['scenes'][0]['nodes']=[b]
        nodes=self.nodes
        tread=self.geom('Tread','lugs')
        def fixed(point):
            return np.array([point])
        for tag,x,z in [('FL_',X,F),('FR_',-X,F),('RL_',X,R),('RR_',-X,R)]:
            side=1 if x>0 else -1
            suffix=('Front' if z>0 else 'Rear')+'_'+('Left' if side>0 else 'Right')
            hub=next(k for k,o in enumerate(nodes) if o.get('name')=='Tire_Empty_'+suffix)
            h=nodes[hub];assert hub in src
            tire=next(k for k in h['children'] if nodes[k].get('name')=='Tire_'+suffix)
            center=fixed([x,BASE,z])
            h['translation']=center[0].tolist()
            h['children'].remove(tire)
            spin=self.node(tag+'Roll',hub)
            self.node(tag+'Wheel',spin,children=[tire],scale=[.34/.28644,.455/.39542,.455/.39542])
            self.node(tag+'Rally_blocks',spin,mesh=tread)
            # Rotate the hub and tread together, keep caliper off the rolling branch.
            for k in h['children']:
                if k!=spin:nodes[k]['scale']=(np.array(nodes[k].get('scale',[1,1,1]))*1.15).tolist()
            group=self.node(tag+'Suspension',b)
            def link(title,p0,p1,r,role,shape='rod'):
                return self.beam(tag+title,group,p0,p1,r,role,shape)
            # Parallel upper & lower control arms. Inboard hinge axes are parallel to Z.
            for level,dy in [('Lower',-.112),('Upper',.128)]:
                out=center+[-side*.165,dy,0]
                for idx,dz in enumerate([-.222,.222]):
                    link(level+str(idx),fixed([side*.175,BASE+dy,z+dz]),out,.031 if dy<0 else .025,'Arm')
            link('Knuckle',center+[-side*.165,-.132,0],center+[-side*.165,.155,0],.045,'Arm')
            link('Halfshaft',fixed([.175*side,BASE,z]),center+[-side*.105,0,0],.033,'Axle')
            # The lower damper mount follows the actual arm. Two sleeves nest around a chrome rod.
            low=fixed([side*.175,BASE-.112,z])
            bottom=low+.83*(center+[-side*.165,-.112,0]-low)
            top=fixed([.535*side,BASE+.605,z])
            direction=unit(top-bottom)
            link('Rod',bottom,top,.022,'Chrome')
            link('Bypass',top-direction*.386,top,.043,'Damper')
            link('Coil',bottom+direction*.055,top-direction*.045,1,'Coil','coil')
            for a1,p in [('Foot',bottom+direction*.016),('Hat',top-direction*.052)]:
                link(a1,p,p+direction*.036,.088,'Collar')
            link('Tower',fixed([.175*side,BASE+.128,z]),top,.042,'Arm')
            for dy in [-.112,.128]:
                link('Mount'+str(dy),fixed([.175*side,BASE+dy,z-.26]),fixed([.175*side,BASE+dy,z+.26]),.042,'Axle')
            link('Brace',fixed([.175*side,BASE-.112,z]),fixed([.175*side,BASE+.128,z]),.052,'Arm')
        for z,label in [(F,'Front'),(R,'Rear')]:
            self.beam(label+'_Differential',b,fixed([-.18,BASE,z]),fixed([.18,BASE,z]),.095,'Axle')
            self.beam(label+'_Bridge',b,fixed([-.53,BASE+.605,z]),fixed([.53,BASE+.605,z]),.036,'Arm')
        self.g.setdefault('extras',{})['Avensky']=dict(variant='TT27',suspension='parallel wishbones',strokeM=[-EXT,BUMP],radiusM=TIRE,trackM=2*X,wheelbaseM=F-R)
        return self.compact()

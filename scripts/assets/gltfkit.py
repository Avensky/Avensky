"""Small, dependency-light GLB extraction helpers for the private pier kit.

These helpers preserve shared mesh references, materials, texture encodings and
both UV sets. Source files are always read-only.
"""
from __future__ import annotations
import copy, json, struct
from pathlib import Path
import numpy as np

DTYPES={5120:np.int8,5121:np.uint8,5122:np.int16,5123:np.uint16,5125:np.uint32,5126:np.float32}
COMPONENTS={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT2':4,'MAT3':9,'MAT4':16}

def transform(node):
    if 'matrix' in node:
        return np.asarray(node['matrix'],dtype=float).reshape(4,4,order='F')
    x,y,z,w=node.get('rotation',[0,0,0,1])
    r=np.array([[1-2*y*y-2*z*z,2*x*y-2*z*w,2*x*z+2*y*w],
                [2*x*y+2*z*w,1-2*x*x-2*z*z,2*y*z-2*x*w],
                [2*x*z-2*y*w,2*y*z+2*x*w,1-2*x*x-2*y*y]])
    out=np.eye(4);out[:3,:3]=r@np.diag(node.get('scale',[1,1,1]));out[:3,3]=node.get('translation',[0,0,0])
    return out

def quaternion_y(degrees):
    angle=np.deg2rad(degrees)/2
    return [0,float(np.sin(angle)),0,float(np.cos(angle))]

class GLB:
    def __init__(self,path):
        self.path=Path(path);raw=self.path.read_bytes()
        magic,version,length=struct.unpack_from('<4sII',raw)
        if (magic,version,length)!=(b'glTF',2,len(raw)):
            raise ValueError('Invalid GLB header')
        chunks={};offset=12
        while offset<len(raw):
            n,t=struct.unpack_from('<II',raw,offset)
            chunks[t]=raw[offset+8:offset+8+n];offset+=n+8
        self.doc=json.loads(chunks[0x4e4f534a]);self.binary=chunks[0x004e4942]
        self.names={n.get('name'):i for i,n in enumerate(self.doc.get('nodes',[]))}
        self.cache={}

    def accessor(self,index):
        if index not in self.cache:
            a=self.doc['accessors'][index];v=self.doc['bufferViews'][a['bufferView']]
            if a.get('sparse'):raise ValueError('Sparse accessor not supported')
            d=np.dtype(DTYPES[a['componentType']]).newbyteorder('<');c=COMPONENTS[a['type']]
            off=v.get('byteOffset',0)+a.get('byteOffset',0);stride=v.get('byteStride',d.itemsize*c)
            self.cache[index]=np.ndarray((a['count'],c),dtype=d,buffer=self.binary,offset=off,strides=(stride,d.itemsize))
        return self.cache[index]

    def mesh_points(self,index):
        return np.concatenate([self.accessor(p['attributes']['POSITION']) for p in self.doc['meshes'][index]['primitives']])

    def empty_scene(self,name):
        d=copy.deepcopy(self.doc)
        d['nodes']=[];d['scenes']=[{'name':name,'nodes':[]}];d['scene']=0
        d.pop('animations',None);d.pop('skins',None)
        d['asset']['generator']='Avenlab Pier Kit v1; preserved Landing Stage Pier geometry'
        return d

    def clone(self,target,source_name,position=None,yaw=None,prefix='',exclude=()):
        source_index=self.names[source_name];excluded=set(exclude)
        def visit(index,is_root=False):
            original=self.doc['nodes'][index]
            if original.get('name') in excluded:return None
            node=copy.deepcopy(original);node['name']=prefix+node.get('name',str(index))
            node.pop('children',None)
            if is_root:
                node.pop('matrix',None)
                if position is not None:node['translation']=list(position)
                if yaw is not None:node['rotation']=quaternion_y(yaw)
            ni=len(target['nodes']);target['nodes'].append(node)
            children=[visit(c) for c in original.get('children',[])]
            children=[c for c in children if c is not None]
            if children:node['children']=children
            return ni
        return visit(source_index,True)

    def append_wrapper(self,target,name,children,position=(0,0,0),yaw=0):
        i=len(target['nodes']);target['nodes'].append({'name':name,'children':children,'translation':list(position),'rotation':quaternion_y(yaw)})
        return i

    def bounds(self,doc):
        pts=[]
        def walk(i,parent):
            n=doc['nodes'][i];m=parent@transform(n)
            if 'mesh' in n:
                p=self.mesh_points(n['mesh']);pts.append(p@m[:3,:3].T+m[:3,3])
            for c in n.get('children',[]):walk(c,m)
        for i in doc['scenes'][0]['nodes']:walk(i,np.eye(4))
        p=np.concatenate(pts)
        return {'min':p.min(axis=0).tolist(),'max':p.max(axis=0).tolist(),'size':np.ptp(p,axis=0).tolist()}

    def compact(self,doc):
        d=copy.deepcopy(doc)
        used_mesh=sorted({n['mesh'] for n in d['nodes'] if 'mesh' in n})
        mesh_map={old:new for new,old in enumerate(used_mesh)}
        d['meshes']=[d['meshes'][i] for i in used_mesh]
        for n in d['nodes']:
            if 'mesh' in n:n['mesh']=mesh_map[n['mesh']]
        primitives=[p for m in d['meshes'] for p in m['primitives']]
        used_mat=sorted({p['material'] for p in primitives if 'material' in p})
        mat_map={old:new for new,old in enumerate(used_mat)}
        d['materials']=[d['materials'][i] for i in used_mat]
        for p in primitives:
            if 'material' in p:p['material']=mat_map[p['material']]
        texture_nodes=[]
        def find_textures(obj):
            if isinstance(obj,dict):
                for k,v in obj.items():
                    if k.endswith('Texture') and isinstance(v,dict) and 'index' in v:texture_nodes.append(v)
                    else:find_textures(v)
            elif isinstance(obj,list):
                for v in obj:find_textures(v)
        for m in d['materials']:find_textures(m)
        used_tex=sorted({n['index'] for n in texture_nodes});tex_map={old:new for new,old in enumerate(used_tex)}
        d['textures']=[d['textures'][i] for i in used_tex]
        for n in texture_nodes:n['index']=tex_map[n['index']]
        used_img=sorted({t['source'] for t in d['textures'] if 'source' in t});img_map={old:new for new,old in enumerate(used_img)}
        d['images']=[d['images'][i] for i in used_img]
        for t in d['textures']:
            if 'source' in t:t['source']=img_map[t['source']]
        used_sam=sorted({t['sampler'] for t in d['textures'] if 'sampler' in t});sam_map={old:new for new,old in enumerate(used_sam)}
        d['samplers']=[d['samplers'][i] for i in used_sam]
        for t in d['textures']:
            if 'sampler' in t:t['sampler']=sam_map[t['sampler']]
        used_acc=set()
        for p in primitives:
            used_acc.update(p['attributes'].values())
            if 'indices' in p:used_acc.add(p['indices'])
            for target in p.get('targets',[]):used_acc.update(target.values())
        used_acc=sorted(used_acc);acc_map={old:new for new,old in enumerate(used_acc)}
        d['accessors']=[d['accessors'][i] for i in used_acc]
        for p in primitives:
            p['attributes']={k:acc_map[v] for k,v in p['attributes'].items()}
            if 'indices' in p:p['indices']=acc_map[p['indices']]
            for target in p.get('targets',[]):
                for k,v in target.items():target[k]=acc_map[v]
        used_views={a['bufferView'] for a in d['accessors'] if 'bufferView' in a}
        used_views.update(i['bufferView'] for i in d['images'] if 'bufferView' in i)
        used_views=sorted(used_views);view_map={old:new for new,old in enumerate(used_views)}
        old_views=d['bufferViews'];d['bufferViews']=[];out=bytearray()
        for vi in used_views:
            v=copy.deepcopy(old_views[vi]);start=v.get('byteOffset',0)
            while len(out)%4:out.append(0)
            v['byteOffset']=len(out);v['buffer']=0
            out.extend(self.binary[start:start+v['byteLength']]);d['bufferViews'].append(v)
        for a in d['accessors']:
            if 'bufferView' in a:a['bufferView']=view_map[a['bufferView']]
        for i in d['images']:
            if 'bufferView' in i:i['bufferView']=view_map[i['bufferView']]
        d['buffers']=[{'byteLength':len(out)}]
        for key in ['meshes','materials','textures','images','samplers','accessors','bufferViews']:
            if not d[key]:d.pop(key)
        return d,bytes(out)

    def write(self,doc,path):
        d,b=self.compact(doc);write_glb(d,b,path)
        return d

    def add_lod_geometry(self,path):
        """Append recovered LOD geometry while retaining the original materials."""
        other=GLB(path);d=self.doc
        material_by_name={m.get('name'):i for i,m in enumerate(d['materials'])}
        if any(m.get('name') not in material_by_name for m in other.doc['materials']):
            raise ValueError('LOD material cannot be matched to source')
        data=bytearray(self.binary)
        while len(data)%4:data.append(0)
        offset=len(data);data.extend(other.binary);self.binary=bytes(data)
        view_offset=len(d['bufferViews']);accessor_offset=len(d['accessors']);mesh_offset=len(d['meshes'])
        for view in other.doc['bufferViews']:
            v=copy.deepcopy(view);v['byteOffset']=offset+v.get('byteOffset',0);v['buffer']=0;d['bufferViews'].append(v)
        for accessor in other.doc['accessors']:
            a=copy.deepcopy(accessor);a['bufferView']+=view_offset;d['accessors'].append(a)
        for mesh in other.doc['meshes']:
            m=copy.deepcopy(mesh)
            for p in m['primitives']:
                p['attributes']={k:v+accessor_offset for k,v in p['attributes'].items()}
                if 'indices' in p:p['indices']+=accessor_offset
                if 'material' in p:p['material']=material_by_name[other.doc['materials'][p['material']]['name']]
            d['meshes'].append(m)
        d['buffers']=[{'byteLength':len(self.binary)}]
        mapping={}
        for node in other.doc['nodes']:
            e=node.get('extras',{})
            if 'base_mesh' in e and 'lod_level' in e:
                mapping[(e['base_mesh'],e['lod_level'])]=mesh_offset+node['mesh']
        return mapping

def write_glb(doc,binary,path):
    payload=json.dumps(doc,separators=(',',':'),ensure_ascii=False).encode()
    payload+=b' '*((-len(payload))%4);binary+=b'\0'*((-len(binary))%4)
    raw=struct.pack('<4sII',b'glTF',2,12+8+len(payload)+8+len(binary))
    raw+=struct.pack('<II',len(payload),0x4e4f534a)+payload
    raw+=struct.pack('<II',len(binary),0x004e4942)+binary
    path=Path(path);path.parent.mkdir(parents=True,exist_ok=True)
    temporary=path.with_name(path.name+'.tmp');temporary.write_bytes(raw);temporary.replace(path)

def recolor(doc,palette):
    palettes={
        'original':{},
        'harbor-green':{'LSP_Iron_Main':[0.055,0.20,0.16,1],'LSP_Iron_Accent':[0.70,0.66,0.48,1]},
        'coastal-blue':{'LSP_Iron_Main':[0.06,0.19,0.32,1],'LSP_Iron_Accent':[0.72,0.73,0.69,1]},
    }
    if palette not in palettes:raise ValueError('Unknown palette')
    for m in doc.get('materials',[]):
        if m.get('name') in palettes[palette]:
            m.setdefault('pbrMetallicRoughness',{})['baseColorFactor']=palettes[palette][m['name']]
    return doc

BOX_VERTICES=np.array([[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]],float)
BOX_TRIANGLES=[[0,2,1],[0,3,2],[4,5,6],[4,6,7],[0,1,5],[0,5,4],[3,7,6],[3,6,2],[0,4,7],[0,7,3],[1,2,6],[1,6,5]]

def shape_triangles(shape):
    if shape['shape']=='box':
        m=transform({'translation':shape['center'],'rotation':shape.get('rotation_xyzw',[0,0,0,1])})
        p=BOX_VERTICES*np.asarray(shape['half_extents'])
        return (p@m[:3,:3].T+m[:3,3]).tolist(),copy.deepcopy(BOX_TRIANGLES)
    if shape['shape']=='trimesh':return shape['vertices'],shape.get('triangles',shape.get('indices'))
    raise ValueError('Unknown collider shape '+shape['shape'])

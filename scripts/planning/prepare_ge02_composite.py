#!/usr/bin/env python3
"""Compose inactive GE02 signed review GLBs from the frozen private package.
Usage: python prepare_ge02_composite.py EXTRACTED_PACKAGE NEW_PRIVATE_OUTPUT
Requires CairoSVG, numpy, shapely. Never register the outputs or publish meshes.
"""
import copy
import hashlib
import json
import struct
import sys
from pathlib import Path
import cairosvg
import numpy as np
from shapely.geometry import Polygon, box
from shapely.ops import unary_union

DOOR = 'sd-plaza-bonita/GE02/entry-01'
MANIFEST = '69b3b15167e5f97b249ec2d8fd949a4716ee71ec7675eb3f672b71d2017d6a29'
NEUTRAL = {
    'GE02-Static.v1.glb': 'add322153427a15276cf3f4b0a46d3850c66cca315db5283898c9f7697526f59',
    'GE02-Hinged-Leaf.v1.glb': 'bf23c760e6cf6242c7baf1a70c5e4a8f84a0abe9463ad9979fbc1f92e9bcd02f',
    'GE02-Closed-Review.glb': '2b55c68507d7bc2648baf194e8965c02fb512c6dc6f1d8f78c87765f261dedf0',
    'GE02-Open-Review.glb': '339e1e1fb96965e38fe3dbcc87c1f5ccda4a35cd0a89a8590a6eebaeaa76922c',
}
COLLISION = {'Mall-Static-Without-GE02-Leaf.bin':'0d6efc874aa8b04611b8b62f86b7761c8b37fdc19fdafe17c8d2faf6128e98c6', 'GE02-Hinged-Leaf-Collision.json':'5239498b02b00d46431ec0015a31bd804d7712ade3879ee8e0c35f9efc4318d2'}
TARGETS = {'SM_Hoarding_Graphic', 'SM_Print_Hoarding_Let3', 'SM_Print_ToLet'}
SIGNS = [('fascia',(2.4,45.95,3.04,47.45),8.054,8.05751767,'SM_Print_Hoarding_Let3'),('category',(.4201,43.7849,1.1198,44.7846),8.037,8.03948245,'SM_Print_ToLet')]
ART = {
    'fascia':'<svg xmlns="http://www.w3.org/2000/svg" width="1500" height="640" viewBox="0 0 1500 640"><rect width="1500" height="640" fill="#183b38"/><rect x="28" y="28" width="1444" height="584" rx="12" fill="none" stroke="#d8bb86" stroke-width="4"/><path d="M100 104h180v12H100z" fill="#d8bb86"/><text x="750" y="302" text-anchor="middle" fill="#faf2df" font-family="sans-serif" font-size="160" font-weight="bold">PAPER &amp; INK</text><text x="750" y="425" text-anchor="middle" fill="#d8bb86" font-family="sans-serif" font-size="50" letter-spacing="5">STATIONERY / ART SUPPLIES</text></svg>\n',
    'category':'<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="700" viewBox="0 0 1000 700"><rect width="1000" height="700" fill="#183b38"/><rect x="22" y="22" width="956" height="656" fill="none" stroke="#d8bb86" stroke-width="4"/><g fill="#faf2df" font-family="sans-serif" text-anchor="middle"><text x="500" y="170" font-size="76" font-weight="bold">PAPER &amp; INK</text><text x="500" y="340" font-size="65">NOTEBOOKS</text><text x="500" y="440" font-size="65">PAPER / PENS</text><text x="500" y="540" font-size="65">ART MATERIALS</text></g></svg>\n',
}

def sha(raw): return hashlib.sha256(raw).hexdigest()
def require(ok, message):
    if not ok: raise ValueError(message)
def checked(path, digest):
    raw = path.read_bytes(); require(sha(raw)==digest, 'changed input: '+path.name); return raw

def decode(raw):
    magic,version,total,n,kind=struct.unpack_from('<4sIIII',raw)
    require(magic==b'glTF' and version==2 and total==len(raw) and kind==0x4e4f534a,'bad GLB')
    doc=json.loads(raw[20:20+n]); size,kind=struct.unpack_from('<II',raw,20+n); binary=raw[28+n:]
    require(kind==0x004e4942 and size==len(binary) and len(doc['buffers'])==1 and doc['buffers'][0]['byteLength']==size,'bad binary')
    return doc,binary

def encode(doc,binary):
    data=json.dumps(doc,ensure_ascii=True,separators=(',',':'),allow_nan=False).encode(); data+=b' '*(-len(data)%4)
    require(len(binary)%4==0,'unaligned binary')
    return struct.pack('<4sIIII',b'glTF',2,28+len(data)+len(binary),len(data),0x4e4f534a)+data+struct.pack('<II',len(binary),0x004e4942)+binary

def neutral(raw,name):
    doc,binary=decode(raw); require(doc['extras']['doorId']==DOOR,'wrong door')
    chosen=[i for i,m in enumerate(doc['materials']) if m.get('name') in TARGETS]
    require(len(chosen)==3,'wrong finish materials')
    for i in chosen:
        m=doc['materials'][i]; require(m.get('doubleSided') is True,'wrong face policy')
        doc['materials'][i]={'name':m['name'],'doubleSided':True,'pbrMetallicRoughness':{'baseColorFactor':[0.0091340587,0.0437350293,0.0395462353,1.0],'roughnessFactor':0.72,'metallicFactor':0}}
    result=encode(doc,binary); require(sha(result)==NEUTRAL[name],'neutral reproduction differs'); return result

def overlay(raw,pngs):
    doc,binary=decode(raw); before=copy.deepcopy(doc); original=binary; buf=bytearray(binary)
    require(doc['extras']['doorId']==DOOR and doc['scene']==0,'wrong signed scene')
    def append(key,row):
        index=len(doc[key]); doc[key].append(row); return index
    def view(data,target=None):
        offset=len(buf); buf.extend(data); buf.extend(b'\0'*(-len(buf)%4))
        row={'buffer':0,'byteOffset':offset,'byteLength':len(data)}
        if target: row['target']=target
        return append('bufferViews',row)
    def accessor(values,kind,code,target,bounds=False):
        flat=[v for row in values for v in row]; fmt='f' if code==5126 else 'H'
        row={'bufferView':view(struct.pack('<'+fmt*len(flat),*flat),target),'componentType':code,'count':len(values),'type':kind}
        if bounds: row.update(min=[min(c) for c in zip(*values)],max=[max(c) for c in zip(*values)])
        return append('accessors',row)
    sampler=append('samplers',{'magFilter':9729,'minFilter':9987,'wrapS':33071,'wrapT':33071})
    for key,(y0,z0,y1,z1),x,_,_ in SIGNS:
        vertices=[(x,y0,z0),(x,y0,z1),(x,y1,z1),(x,y1,z0)]
        pos=accessor(vertices,'VEC3',5126,34962,True)
        norm=accessor([(-1,0,0)]*4,'VEC3',5126,34962)
        uv=accessor([(0,1),(1,1),(1,0),(0,0)],'VEC2',5126,34962)
        idx=accessor([(i,) for i in (0,1,2,0,2,3)],'SCALAR',5123,34963)
        im=append('images',{'bufferView':view(pngs[key]),'mimeType':'image/png','name':'PaperInk-'+key})
        tex=append('textures',{'source':im,'sampler':sampler})
        mat=append('materials',{'name':'PaperInk-'+key,'pbrMetallicRoughness':{'baseColorTexture':{'index':tex},'metallicFactor':0,'roughnessFactor':.72}})
        mesh=append('meshes',{'name':'PaperInk-'+key,'primitives':[{'attributes':{'POSITION':pos,'NORMAL':norm,'TEXCOORD_0':uv},'indices':idx,'material':mat,'mode':4}]})
        node=append('nodes',{'name':'sd-plaza-bonita/GE02/sign-'+key,'mesh':mesh})
        doc['scenes'][0]['nodes'].append(node)
    doc['buffers'][0]['byteLength']=len(buf); result=encode(doc,bytes(buf)); actual,data=decode(result)
    require(data[:len(original)]==original,'original binary changed')
    restored=copy.deepcopy(actual)
    for key in ('accessors','bufferViews','samplers','textures','images','materials','meshes','nodes'):
        restored[key]=restored[key][:len(before[key])]
    restored['scenes'][0]['nodes']=restored['scenes'][0]['nodes'][:-2]; restored['buffers']=before['buffers']
    require(restored==before,'original scene or hinge changed')
    return result

def validate_backing(root, manifest, static):
    checked(root/'validation/review_ge02.py','dff2e0430e345228569ab0c753b1bc078a5c787367ae3babc8160657dae309d3')
    sys.path.insert(0,str(root/'validation'))
    from review_ge02 import Gltf
    primitives=Gltf(static).primitives()
    asset=next(a for a in json.loads(checked(root/'output/Mall-Static-Without-GE02-Leaf.bin',COLLISION['Mall-Static-Without-GE02-Leaf.bin']))['assets'] if a['id']=='shopping-mall-galleria')
    roles={m['role']:np.asarray(m['vertices'],float)[np.asarray(m['indices'])] for m in asset['colliders']}
    aperture=manifest['frame']['clearFrameOpeningYZ']; opening=box(aperture['yMin'],aperture['zMin'],aperture['yMax'],aperture['zMax'])
    rows=[]
    for key,r,x,back,mat in SIGNS:
        rect=box(*r); require(not rect.intersects(opening) and back-x>.001,'invalid sign location')
        faces=np.concatenate([p['triangles'] for p in primitives if p['material']==mat]); faces=faces[np.max(abs(faces[:,:,0]-back),axis=1)<1e-5]
        polys=[Polygon(t[:,1:]) for t in faces]; missing=rect.difference(unary_union([p.intersection(rect) for p in polys if p.is_valid and p.area>0 and p.intersects(rect)])).area
        lo=np.array([x-.0001,r[0],r[1]]); hi=np.array([x+.0001,r[2],r[3]])
        hits=sum(int(np.sum(np.all(t.min(1)<=hi,axis=1)&np.all(t.max(1)>=lo,axis=1))) for t in roles.values())
        require(missing<1e-9 and hits==0,'unbacked or obstructed overlay')
        rows.append({'id':DOOR.rsplit('/',1)[0]+'/sign-'+key,'unsupportedM2':missing,'collisionCandidates':hits,'offsetMetres':round(back-x,8)})
    return rows

def run(root,dest):
    root,dest=root.resolve(),dest.resolve(); require(not dest.exists() and root not in dest.parents and dest not in root.parents,'use new separate private output')
    source=root/'output'; manifest=json.loads(checked(source/'GE02-Door-Manifest.json',MANIFEST)); require(manifest['doorId']==DOOR and not manifest['active'] and not manifest['registered'],'active or wrong source')
    records={a['file']:a for a in manifest['artifacts']}
    for name,digest in COLLISION.items(): checked(source/name,digest)
    signs=validate_backing(root,manifest,source/'GE02-Static.v1.glb')
    pngs={k:cairosvg.svg2png(bytestring=v.encode()) for k,v in ART.items()}; outputs={}
    for name in NEUTRAL:
        raw=neutral(checked(source/name,records[name]['sha256']),name)
        new=raw if 'Hinged-Leaf' in name else overlay(raw,pngs)
        require('Hinged-Leaf' in name or overlay(raw,pngs)==new,'nondeterministic overlay'); outputs[name]=new
    require(sha(outputs['GE02-Hinged-Leaf.v1.glb'])==NEUTRAL['GE02-Hinged-Leaf.v1.glb'],'moving leaf changed')
    receipt={'candidateId':'shopping-mall-ge02-signed-storefront-review-v1','doorId':DOOR,'parentManifestSha256':MANIFEST,'neutralInputs':NEUTRAL,'unchangedCollision':COLLISION,'signs':signs,'svgSha256':{k:sha(v.encode()) for k,v in ART.items()},'pngSha256':{k:sha(v) for k,v in pngs.items()},'rasterizer':'CairoSVG '+cairosvg.__version__,'outputs':{k:{'sha256':sha(v),'bytes':len(v)} for k,v in outputs.items()},'newRenderTrianglesPerStaticScene':4,'newCollisionShapes':0,'activation':False,'nativeAccepted':False,'evidenceClass':'offline GLB composition and source backing audit, not render or native acceptance'}
    dest.mkdir(parents=True)
    for name,raw in outputs.items(): (dest/name).write_bytes(raw)
    (dest/'receipt.json').write_text(json.dumps(receipt,indent=2)+'\n'); return receipt

if __name__=='__main__': print(json.dumps(run(Path(sys.argv[1]),Path(sys.argv[2])),indent=2))

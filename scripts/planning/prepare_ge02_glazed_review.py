#!/usr/bin/env python3
"""Private alternative frontage, visual-only; never register or activate.
Usage: python prepare_ge02_glazed_review.py EXTRACTED_PACKAGE NEW_PRIVATE_OUTPUT
Requires numpy and CairoSVG. Original collider and moving leaf remain unchanged.
"""
import copy, hashlib, json, os, struct, sys
from pathlib import Path
import numpy as np
import cairosvg

MANIFEST='69b3b15167e5f97b249ec2d8fd949a4716ee71ec7675eb3f672b71d2017d6a29'
DOOR='sd-plaza-bonita/GE02/entry-01'
COLLISION={'Mall-Static-Without-GE02-Leaf.bin':'0d6efc874aa8b04611b8b62f86b7761c8b37fdc19fdafe17c8d2faf6128e98c6','GE02-Hinged-Leaf-Collision.json':'5239498b02b00d46431ec0015a31bd804d7712ade3879ee8e0c35f9efc4318d2'}
NAMES=('GE02-Static.v1.glb','GE02-Closed-Review.glb','GE02-Open-Review.glb','GE02-Hinged-Leaf.v1.glb')
TARGETS={'SM_Hoarding_Graphic','SM_Print_Hoarding_Let3','SM_Print_ToLet'}
GREEN=[0.0091340587,0.0437350293,0.0395462353,1.0]
LEAF='bf23c760e6cf6242c7baf1a70c5e4a8f84a0abe9463ad9979fbc1f92e9bcd02f'
ART='''<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="240" viewBox="0 0 1600 240"><rect width="1600" height="240" fill="#183b38"/><rect x="14" y="14" width="1572" height="212" fill="none" stroke="#d8bb86" stroke-width="3"/><text x="800" y="115" text-anchor="middle" font-family="sans-serif" font-size="91" font-weight="bold" fill="#faf2df">PAPER &amp; INK</text><text x="800" y="174" text-anchor="middle" font-family="sans-serif" font-size="35" letter-spacing="5" fill="#d8bb86">STATIONERY / ART SUPPLIES</text></svg>'''

CATEGORY='''<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="700" viewBox="0 0 1000 700"><rect width="1000" height="700" fill="#183b38"/><rect x="22" y="22" width="956" height="656" fill="none" stroke="#d8bb86" stroke-width="4"/><g fill="#faf2df" font-family="sans-serif" text-anchor="middle"><text x="500" y="170" font-size="76" font-weight="bold">PAPER &amp; INK</text><text x="500" y="340" font-size="65">NOTEBOOKS</text><text x="500" y="440" font-size="65">PAPER / PENS</text><text x="500" y="540" font-size="65">ART MATERIALS</text></g></svg>'''

def sha(raw): return hashlib.sha256(raw).hexdigest()
def need(ok,msg):
    if not ok: raise ValueError(msg)
def checked(path,digest):
    raw=path.read_bytes(); need(sha(raw)==digest,'changed input: '+path.name); return raw

def decode(raw):
    magic,version,total,n,kind=struct.unpack_from('<4sIIII',raw)
    need((magic,version,total,kind)==(b'glTF',2,len(raw),0x4e4f534a),'bad GLB')
    d=json.loads(raw[20:20+n]); size,kind=struct.unpack_from('<II',raw,20+n); b=raw[28+n:]
    need(kind==0x004e4942 and size==len(b) and len(d['buffers'])==1 and d['buffers'][0]['byteLength']==size,'bad buffer')
    return d,b

def encode(d,b):
    s=json.dumps(d,ensure_ascii=True,separators=(',',':'),allow_nan=False).encode(); s+=b' '*(-len(s)%4)
    need(len(b)%4==0,'unaligned buffer')
    return struct.pack('<4sIIII',b'glTF',2,28+len(s)+len(b),len(s),0x4e4f534a)+s+struct.pack('<II',len(b),0x004e4942)+b

def material(name,color,mode='OPAQUE'):
    m={'name':name,'doubleSided':True,'pbrMetallicRoughness':{'baseColorFactor':color,'roughnessFactor':0.72,'metallicFactor':0}}
    if mode!='OPAQUE': m['alphaMode']=mode
    return m

def alter(raw,png,category,leaf=False):
    d,b=decode(raw); before=copy.deepcopy(d); buf=bytearray(b)
    need(d['extras']['doorId']==DOOR,'wrong door')
    targets=[i for i,m in enumerate(d['materials']) if m.get('name') in TARGETS];need(len(targets)==3,'wrong materials')
    for i in targets:
        m=d['materials'][i];need(m.get('doubleSided') is True,'wrong face policy');d['materials'][i]=material(m['name'],GREEN)
    if leaf:
        result=encode(d,b);need(sha(result)==LEAF,'moving leaf changed');return result,None
    def append(k,row):
        i=len(d[k]);d[k].append(row);return i
    def view(data,target=None):
        off=len(buf);buf.extend(data);buf.extend(b'\0'*(-len(buf)%4));row={'buffer':0,'byteOffset':off,'byteLength':len(data)}
        if target:row['target']=target
        return append('bufferViews',row)
    def access(values,kind,code,target,bounds=False):
        a=np.asarray(values,dtype='<f4' if code==5126 else '<u2');row={'bufferView':view(a.tobytes(),target),'componentType':code,'count':len(a),'type':kind}
        if bounds:row.update(min=a.min(0).tolist(),max=a.max(0).tolist())
        return append('accessors',row)
    def read(i,dt,k):
        a=d['accessors'][i];v=d['bufferViews'][a['bufferView']];dt=np.dtype(dt)
        need('sparse' not in a,'sparse source');return np.ndarray((a['count'],k),dtype=dt,buffer=b,offset=v.get('byteOffset',0)+a.get('byteOffset',0),strides=(v.get('byteStride',dt.itemsize*k),dt.itemsize)).copy()
    body=next(n for n in d['nodes'] if n['name']=='GE02_Static_Body');mesh=d['meshes'][body['mesh']];p=next(p for p in mesh['primitives'] if d['materials'][p['material']]['name']=='SM_Hoarding_Graphic')
    ia=d['accessors'][p['indices']];pa=d['accessors'][p['attributes']['POSITION']]
    need(ia['componentType']==5125 and pa['componentType']==5122 and pa['normalized'] and not any(k in body for k in ('matrix','rotation')),'unexpected encoding')
    idx=read(p['indices'],'<u4',1).reshape(-1,3);xyz=np.maximum(read(p['attributes']['POSITION'],'<i2',3).astype(float)/32767,-1)*body['scale']+body['translation'];tri=xyz[idx]
    need(len(idx)==36,'unexpected static panel count')
    # The complete broad fixed panel, not the jamb, upper transom or moving door.
    take=(np.arange(len(idx))>=12)&(np.arange(len(idx))<24);need(int(take.sum())==12,'unexpected glazing selection')
    pane=tri[take];lo=pane.min((0,1));hi=pane.max((0,1));need(np.allclose(lo,[8.06,0,40.44],atol=.002) and np.allclose(hi,[8.10,3.60,46.24],atol=.002),'unexpected glazing bounds')
    need(np.array_equal(np.concatenate([idx[~take],idx[take]])[np.argsort(np.concatenate([np.flatnonzero(~take),np.flatnonzero(take)]))],idx),'triangle partition changed')
    glass=append('materials',material('PaperInk-fixed-glazing',[.58,.76,.78,.14],'BLEND'))
    hidden=append('materials',material('PaperInk-retired-fixed-print',[0,0,0,0],'MASK'))
    gp=copy.deepcopy(p);gp['material']=glass;gp['indices']=access(idx[take].reshape(-1,1),'SCALAR',5123,34963);p['indices']=access(idx[~take].reshape(-1,1),'SCALAR',5123,34963);mesh['primitives'].append(gp)
    printnode=next(n for n in d['nodes'] if n['name']=='GE02_Static_Print')
    pp=next(p for p in d['meshes'][printnode['mesh']]['primitives'] if d['materials'][p['material']]['name']=='SM_Print_Hoarding_Let3');pp['material']=hidden
    # Planar finish overlays stay on fixed glass backing, outside leaf sweep.
    trim=append('materials',material('PaperInk-frame',GREEN));gold=append('materials',material('PaperInk-brass',[.53,.35,.12,1]))
    sampler=append('samplers',{'magFilter':9729,'minFilter':9987,'wrapS':33071,'wrapT':33071})
    im=append('images',{'bufferView':view(png),'mimeType':'image/png','name':'PaperInk-wide-fascia'});tex=append('textures',{'source':im,'sampler':sampler})
    sm=append('materials',{'name':'PaperInk-wide-fascia','pbrMetallicRoughness':{'baseColorTexture':{'index':tex},'metallicFactor':0,'roughnessFactor':.72}})
    cim=append('images',{'bufferView':view(category),'mimeType':'image/png','name':'PaperInk-category'});ctex=append('textures',{'source':cim,'sampler':sampler})
    cm=append('materials',{'name':'PaperInk-category','pbrMetallicRoughness':{'baseColorTexture':{'index':ctex},'metallicFactor':0,'roughnessFactor':.72}})
    rects=[('sill',.01,40.45,.44,46.23,trim),('header',2.83,40.45,3.59,46.23,trim),('left',.44,40.45,2.83,40.54,trim),('right',.44,46.14,2.83,46.23,trim),('mullion-1',.44,42.30,2.83,42.38,trim),('mullion-2',.44,44.10,2.83,44.18,trim),('accent',.44,40.54,.47,46.14,gold),('sign',2.91,40.67,3.51,46.01,sm),('category',.4201,43.7849,1.1198,44.7846,cm)]
    prim=[]
    for name,y0,z0,y1,z1,mat in rects:
        need(lo[1]-1e-3<=y0<y1<=hi[1]+1e-3 and lo[2]<=z0<z1<=hi[2] and z1<46.24,'overlay outside fixed backing')
        x=8.037 if name=='category' else 8.050 if name=='sign' else 8.054
        pos=access([(x,y0,z0),(x,y0,z1),(x,y1,z1),(x,y1,z0)],'VEC3',5126,34962,True)
        nor=access([(-1,0,0)]*4,'VEC3',5126,34962);uv=access([(0,1),(1,1),(1,0),(0,0)],'VEC2',5126,34962);ix=access([[0],[1],[2],[0],[2],[3]],'SCALAR',5123,34963)
        prim.append({'attributes':{'POSITION':pos,'NORMAL':nor,'TEXCOORD_0':uv},'indices':ix,'material':mat,'mode':4})
    mi=append('meshes',{'name':'PaperInk-fixed-frontage-overlays','primitives':prim});ni=append('nodes',{'name':DOOR.rsplit('/',1)[0]+'/glazed-frontage-review','mesh':mi});d['scenes'][0]['nodes'].append(ni)
    d['buffers'][0]['byteLength']=len(buf);result=encode(d,bytes(buf));after,data=decode(result)
    need(data[:len(b)]==b and after['nodes'][:-1]==before['nodes'] and after['accessors'][:len(before['accessors'])]==before['accessors'],'source binary, transforms or accessors changed')
    for i,m in enumerate(before['meshes']):
        if i not in (body['mesh'],printnode['mesh']):need(after['meshes'][i]==m,'unrelated mesh changed')
    return result,{'glazedSourceTriangles':12,'retainedOpaqueSourceTriangles':24,'panelBounds':[lo.tolist(),hi.tolist()],'overlayTriangles':2*len(rects),'overlayPrimitiveCount':len(rects),'newCollisionShapes':0,'doorTransformUnchanged':True}

def run(root,dest):
    root,dest=root.resolve(),dest.resolve();repo=Path(__file__).resolve().parents[2]
    need(not dest.exists() and dest.parent.is_dir() and root not in dest.parents and dest not in root.parents and dest!=root and repo not in dest.parents and dest!=repo,'fresh private output required')
    src=root/'output';m=json.loads(checked(src/'GE02-Door-Manifest.json',MANIFEST));need(m['doorId']==DOOR and not m['registered'] and not m['active'],'wrong source')
    records={a['file']:a['sha256'] for a in m['artifacts']};[checked(src/k,v) for k,v in COLLISION.items()]
    png=cairosvg.svg2png(bytestring=ART.encode());category=cairosvg.svg2png(bytestring=CATEGORY.encode());outputs={};checks={}
    for name in NAMES:
        raw=checked(src/name,records[name]);result,check=alter(raw,png,category,'Hinged-Leaf' in name);need(alter(raw,png,category,'Hinged-Leaf' in name)[0]==result,'nondeterministic');outputs[name]=result;checks[name]=check
    for k,v in COLLISION.items():checked(src/k,v)
    receipt={'candidateId':'shopping-mall-ge02-glazed-frontage-review-v1','parentManifestSha256':MANIFEST,'collisionUnchanged':COLLISION,'inputs':{k:records[k] for k in NAMES},'outputs':{k:{'sha256':sha(v),'bytes':len(v)} for k,v in outputs.items()},'checks':checks,'artSha256':sha(ART.encode()),'signPngSha256':sha(png),'categoryArtSha256':sha(CATEGORY.encode()),'categoryPngSha256':sha(category),'evidenceClass':'offline visual alternative; no native acceptance','nativeAccepted':False,'active':False,'deployedRevision':None,'limitations':['Original physical wall remains solid glass; no collision edits.','This is an alternative to, not a replacement of, the signed and furnished candidate.','Planar overlays and blended glass require engine transparency and appearance review.']}
    mask=os.umask(0o077)
    try:
        dest.mkdir(mode=0o700)
        for k,v in outputs.items():(dest/k).write_bytes(v)
        (dest/'receipt.json').write_text(json.dumps(receipt,indent=2)+'\n')
    finally:os.umask(mask)
    return receipt

if __name__=='__main__': print(json.dumps(run(Path(sys.argv[1]),Path(sys.argv[2])),indent=2))

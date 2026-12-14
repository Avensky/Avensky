#!/usr/bin/env python3
"""Inactive original GE02 signage; exact private-source support audit, not activation.
Usage: python prepare_ge02_storefront.py EXTRACTED_PRIVATE_PACKAGE OUTPUT_DIRECTORY
Requires numpy and shapely; output stays private until reviewed.
"""
import hashlib, json, math, sys
from pathlib import Path
import numpy as np
from shapely.geometry import Polygon, box
from shapely.ops import unary_union

UNIT='sd-plaza-bonita/GE02'
BINDINGS={
    'GE02-Door-Manifest.json':'69b3b15167e5f97b249ec2d8fd949a4716ee71ec7675eb3f672b71d2017d6a29',
    'Mall-Static-Without-GE02-Leaf.bin':'0d6efc874aa8b04611b8b62f86b7761c8b37fdc19fdafe17c8d2faf6128e98c6',
    'GE02-Hinged-Leaf-Collision.json':'5239498b02b00d46431ec0015a31bd804d7712ade3879ee8e0c35f9efc4318d2',
    'GE02-Static.v1.glb':'a1b8fdca1a18aa5afa8d3d74ce3e276dd6fbb10d261ecd8525686bf4bc90c459'}
REVIEW_SHA='dff2e0430e345228569ab0c753b1bc078a5c787367ae3babc8160657dae309d3'
PLAN_BLOB='6547e1274defe6990f1e300e8dd26156b2a34063'
MAIN=(2.4,45.95,3.04,47.45) # YZ; above preserved opening
SECOND=(.4201,43.7849,1.1198,44.7846) # inside original To Let graphic

def sha(raw): return hashlib.sha256(raw).hexdigest()
def checked(path,expected):
    raw=path.read_bytes()
    if sha(raw)!=expected: raise ValueError('revision mismatch: '+path.name)
    return raw

def area_missing(rect,triangles):
    target=box(*rect)
    polygons=[Polygon(t[:,1:]) for t in triangles]
    return target.difference(unary_union([p.intersection(target) for p in polygons if p.is_valid and p.area>0 and p.intersects(target)])).area

def plane(triangles,x,tol=1e-5):
    return triangles[np.max(abs(triangles[:,:,0]-x),axis=1)<tol]

def verify(roles,visual,opening,main=MAIN,secondary=SECOND):
    if set(roles)!={'floor','walls','roof'} or set(visual)!={'SM_Print_Hoarding_Let3','SM_Print_ToLet'}: raise ValueError('missing source role')
    for r in (main,secondary):
        if len(r)!=4 or not all(math.isfinite(v) for v in r) or not (r[0]<r[2] and r[1]<r[3]): raise ValueError('invalid YZ rectangle')
    aperture=box(opening['yMin'],opening['zMin'],opening['yMax'],opening['zMax'])
    if box(*main).intersects(aperture) or box(*secondary).intersects(aperture): raise ValueError('door opening overlap')
    if main[0]<opening['yMax']+.20 or main[2]>3.3 or not (40.44<=main[1]<main[3]<=47.56): raise ValueError('fascia limits')
    if not box(*SECOND).covers(box(*secondary)): raise ValueError('outside existing sign graphic')
    rows=[]
    for key,r,x,back,mat in [('fascia',main,8.054,8.05751767,'SM_Print_Hoarding_Let3'),('category',secondary,8.037,8.03948245,'SM_Print_ToLet')]:
        support=area_missing(r,plane(visual[mat],back))
        if support>1e-9 or back-x<.001: raise ValueError('unbacked or coplanar graphic')
        if key=='fascia' and area_missing(r,plane(roles['walls'],8.06))>1e-9: raise ValueError('unbacked structural fascia')
        lo=np.array([x-.0001,r[0],r[1]]);hi=np.array([x+.0001,r[2],r[3]])
        hits={k:int(np.sum(np.all(t.min(1)<=hi,axis=1)&np.all(t.max(1)>=lo,axis=1))) for k,t in roles.items()}
        if any(hits.values()): raise ValueError('graphic collision envelope intersects structure')
        y0,z0,y1,z1=r
        rows.append({'id':UNIT+'/sign-'+key,'sourceVertices':[[x,y0,z0],[x,y0,z1],[x,y1,z1],[x,y1,z0]],'indices':[0,1,2,0,2,3],'uv':[[0,1],[1,1],[1,0],[0,0]],'normal':[-1,0,0],'texture':key+'.svg','sourceMaterialBacker':mat,'unsupportedAreaM2':support,'possibleStructureHits':hits,'visualOffsetM':round(back-x,8),'collision':'none','active':False})
    return rows

def artwork():
    return {
        'fascia.svg':'<svg xmlns="http://www.w3.org/2000/svg" width="1500" height="640" viewBox="0 0 1500 640"><rect width="1500" height="640" fill="#183b38"/><rect x="28" y="28" width="1444" height="584" rx="12" fill="none" stroke="#d8bb86" stroke-width="4"/><path d="M100 104h180v12H100z" fill="#d8bb86"/><text x="750" y="302" text-anchor="middle" fill="#faf2df" font-family="sans-serif" font-size="160" font-weight="bold">PAPER &amp; INK</text><text x="750" y="425" text-anchor="middle" fill="#d8bb86" font-family="sans-serif" font-size="50" letter-spacing="5">STATIONERY / ART SUPPLIES</text></svg>\n',
        'category.svg':'<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="700" viewBox="0 0 1000 700"><rect width="1000" height="700" fill="#183b38"/><rect x="22" y="22" width="956" height="656" fill="none" stroke="#d8bb86" stroke-width="4"/><g fill="#faf2df" font-family="sans-serif" text-anchor="middle"><text x="500" y="170" font-size="76" font-weight="bold">PAPER &amp; INK</text><text x="500" y="340" font-size="65">NOTEBOOKS</text><text x="500" y="440" font-size="65">PAPER / PENS</text><text x="500" y="540" font-size="65">ART MATERIALS</text></g></svg>\n'}

def run(root):
    out=root/'output'; data={name:checked(out/name,digest) for name,digest in BINDINGS.items()}
    manifest=json.loads(data['GE02-Door-Manifest.json']);opening=manifest['frame']['clearFrameOpeningYZ']
    if manifest['doorId']!=UNIT+'/entry-01' or manifest['active'] or manifest['registered']: raise ValueError('wrong source door')
    asset=next(a for a in json.loads(data['Mall-Static-Without-GE02-Leaf.bin'])['assets'] if a['id']=='shopping-mall-galleria')
    roles={m['role']:np.asarray(m['vertices'],float)[np.asarray(m['indices'])] for m in asset['colliders']}
    checked(root/'validation/review_ge02.py',REVIEW_SHA)
    sys.path.insert(0,str(root/'validation'))
    from review_ge02 import Gltf
    primitives=Gltf(out/'GE02-Static.v1.glb').primitives()
    visual={k:np.concatenate([p['triangles'] for p in primitives if p['material']==k]) for k in ('SM_Print_Hoarding_Let3','SM_Print_ToLet')}
    rows=verify(roles,visual,opening);controls=[]
    def reject(name,fn):
        try: fn()
        except ValueError: controls.append(name);return
        raise AssertionError('accepted '+name)
    reject('aperture overlap',lambda:verify(roles,visual,opening,main=(1.8,46.4,2.5,47.0)))
    reject('missing visual backing',lambda:verify(roles,{**visual,'SM_Print_Hoarding_Let3':np.empty((0,3,3))},opening))
    reject('missing structural backing',lambda:verify({**roles,'walls':np.empty((0,3,3))},visual,opening))
    reject('nonfinite',lambda:verify(roles,visual,opening,main=(float('nan'),45.95,3.04,47.45)))
    reject('secondary overflow',lambda:verify(roles,visual,opening,secondary=(.3,43.7,1.2,44.8)))
    obstacle=np.array([[[8.054,2.5,46.1],[8.054,2.7,46.3],[8.054,2.8,46.1]]])
    reject('inserted collision',lambda:verify({**roles,'walls':np.concatenate((roles['walls'],obstacle))},visual,opening))
    assert rows==verify(roles,visual,opening);controls.append('determinism')
    textures=artwork()
    return {'candidateId':'shopping-mall-ge02-fixed-sign-v1','kind':'inactive original artwork and source-plane clearance; not native or installed','unitId':UNIT,'floorId':'G','planGitBlob':PLAN_BLOB,'bindings':BINDINGS,'signs':rows,'artworkSha256':{k:sha(v.encode()) for k,v in textures.items()},'doorId':manifest['doorId'],'openingWidthMetres':opening['zMax']-opening['zMin'],'minimumFasciaAboveDoorM':MAIN[0]-opening['yMax'],'controlsPassed':controls,'materials':{'base':'#183b38','trim':'#d8bb86','type':'#faf2df','suggestedRoughness':.72,'unlit':False},'metrics':{'renderQuads':2,'renderTriangles':4,'newCollisionShapes':0,'nativeBodies':None,'nativeColliders':None,'nativeFrameMs':None},'activation':False,'nativeAccepted':False,'limitations':['Original temporary hoarding/door retained; existing text and retail facade outside the two overlays remain unchanged. Category overlay covers only the inner print, so edge strips and original graphic must be reviewed in engine.','SVG artwork uses sans-serif fallback; engine texture rasterization, contrast, z-fighting, contact and font appearance not validated.','No installed room admission, native movement, gameplay or staging change.']},textures

if __name__=='__main__':
    receipt,textures=run(Path(sys.argv[1]));destination=Path(sys.argv[2]);destination.mkdir(parents=True,exist_ok=True)
    for name,svg in textures.items(): (destination/name).write_text(svg)
    (destination/'receipt.json').write_text(json.dumps(receipt,indent=2)+'\n')

"""Generate inactive original portal trim and signage; verify exact private collision candidate.
No licensed geometry is copied into generated GLBs. No installed-world writes.
"""
import hashlib, json, sys
from pathlib import Path
import numpy as np
import trimesh
from PIL import Image, ImageDraw, ImageFont
from prepare_west_pilots import glb, triangles, hits

EXPECTED='bc76a94d7292c47447f02c560310502ac01dbb7cd3dc4b1ac9be793d118de6ef'
PORTALS={'GW03':(0,-8.08,'Empty_GW03','TRAVEL ESSENTIALS'), 'UW03':(5.5,-8.136,'Shopfronts','SALON & NAIL STUDIO')}
# Local X normal to frontage, Y above mall datum, Z centered on opening.
FRAME=[('south-jamb',[-.08,.0121,-.98],[.08,1.85,-.90]),('north-jamb',[-.08,.0121,.90],[.08,1.85,.98]),('header',[-.08,1.85,-.98],[.08,1.95,.98])]
SIGN=[[-.025,2.02,-1.10],[.13,2.34,1.10]]
def sha(b): return hashlib.sha256(b).hexdigest()
def add_box(scene,name,lo,hi,color):
    lo,hi=np.asarray(lo),np.asarray(hi)
    mesh=trimesh.creation.box(extents=hi-lo);mesh.apply_translation((lo+hi)/2);mesh.visual.face_colors=color
    scene.add_geometry(mesh,node_name=name,geom_name=name)
def export(scene,path):
    raw=scene.export(file_type='glb');path.write_bytes(raw)
    reread=trimesh.load(path,force='scene');assert np.allclose(reread.bounds,scene.bounds,atol=1e-6)
    assert len(reread.geometry)==len(scene.geometry)
    return {'bytes':len(raw),'sha256':sha(raw),'triangles':sum(len(m.faces) for m in reread.geometry.values())}
def query(pieces,lo,hi): return {n:len(i) for n,t in pieces.items() if len(i:=hits(t,lo,hi))}
def validate(pieces,unit,offset,allowed,boxes):
    lo=np.array([-10.4,offset[1]+.0121,35.1]);hi=np.array([-7.4,offset[1]+1.85,36.9])
    # Strict interiors exclude retained walls, floor finish and cut boundary.
    if query(pieces,lo+1e-5,hi-1e-5): raise ValueError('existing aperture obstruction: '+unit)
    checks=[]
    for name,a,b in boxes:
        a,b=np.array(a)+offset,np.array(b)+offset
        if np.all(np.minimum(b,hi)-np.maximum(a,lo)>1e-6): raise ValueError('new component reduces aperture: '+name)
        touched=query(pieces,a,b)
        if set(touched)!={allowed}: raise ValueError('missing mount or unexpected collision: '+str(touched))
        checks.append({'component':name,'sourceContactTriangleCounts':touched,'sourceMin':a.tolist(),'sourceMax':b.tolist()})
    return checks

def sign_scene(label):
    s=trimesh.Scene(); add_box(s,'sign-backing',*SIGN,[30,38,43,255])
    # Original text only; use Pillow default bundled font, not a distributed font file.
    im=Image.new('RGB',(1024,160),(30,38,43));draw=ImageDraw.Draw(im);font=ImageFont.load_default(size=72)
    draw.text((512,80),label,font=font,anchor='mm',fill=(245,239,218))
    # From atrium (+X), screen-right is -Z; upright UV convention verified by plane winding.
    v=[[.131,2.02,1.10],[.131,2.02,-1.10],[.131,2.34,-1.10],[.131,2.34,1.10]]
    m=trimesh.Trimesh(vertices=v,faces=[[0,1,2],[0,2,3]],process=False)
    assert np.all(m.face_normals[:,0]>0.99)
    m.visual=trimesh.visual.texture.TextureVisuals(uv=[[0,0],[1,0],[1,1],[0,1]],image=im)
    s.add_geometry(m,node_name='sign-face',geom_name='sign-face');return s

def fixed_panel(pieces,visual_json,out):
    raw=Path(visual_json).read_bytes()
    if sha(raw)!='c35445971466fbdf44ff9c7e6ee60089a94018029379acdaa4092f8506bc9011':raise ValueError('visual revision changed')
    j=json.loads(raw);old=pieces['Empty_GW03_Door_Leaf']
    mesh=trimesh.Trimesh(vertices=old.reshape(-1,3),faces=np.arange(old.size//3).reshape(-1,3),process=True)
    components=sorted(mesh.split(only_watertight=False),key=lambda m:m.volume,reverse=True)
    assert len(components)==2 and all(len(m.faces)==12 and m.is_watertight for m in components)
    ni,n=next((i,n) for i,n in enumerate(j['nodes']) if n.get('name')=='Empty_GW03_Door_Leaf')
    primitives=j['meshes'][n['mesh']]['primitives'];assert len(primitives)==2
    for m,p in zip(components,primitives):
        a=j['accessors'][p['attributes']['POSITION']];bounds=np.array([a['min'],a['max']])+n['translation']
        assert np.allclose(bounds,m.bounds,atol=1e-5,rtol=0) and np.isclose(m.volume,np.prod(m.extents),atol=1e-8)
    lo,hi=components[0].bounds;dx,dy,dz=hi-lo;w=.045
    sc=trimesh.Scene()
    for name,a,b in [('bottom',[0,0,0],[dx,w,dz]),('top',[0,dy-w,0],[dx,dy,dz]),('south',[0,w,0],[dx,dy-w,w]),('north',[0,w,dz-w],[dx,dy-w,dz])]:add_box(sc,name,a,b,[54,58,61,255])
    # One double-sided pane; approximate alpha blended glass, not optical transmission.
    v=[[dx/2,w,dz-w],[dx/2,w,w],[dx/2,dy-w,w],[dx/2,dy-w,dz-w]]
    glass=trimesh.Trimesh(vertices=v,faces=[[0,1,2],[0,2,3]],process=False)
    mat=trimesh.visual.material.PBRMaterial(name='fixed-glass-preview',baseColorFactor=[.68,.85,.89,.26],metallicFactor=0,roughnessFactor=.12,alphaMode='BLEND',doubleSided=True)
    glass.visual=trimesh.visual.texture.TextureVisuals(material=mat);sc.add_geometry(glass,node_name='pane',geom_name='pane')
    asset=export(sc,out/'fixed-glass-panel.glb');doc,_=glb((out/'fixed-glass-panel.glb').read_bytes());assert any(m.get('alphaMode')=='BLEND' and m.get('doubleSided') for m in doc['materials'])
    assert np.allclose(sc.bounds+lo,components[0].bounds,atol=1e-6,rtol=0)
    return {'piece':n['name'],'visualNodeIndex':ni,'visualJsonSha256':sha(raw),'sourceComponents':2,'panelTriangles':12,'handleTriangles':12,'visualBoundsMatchCollision':True,'asset':asset,'sourceTranslation':lo.tolist(),'replacementBoxLocal':[[0,0,0],[dx,dy,dz]],'status':'inactive replacement proposal; preserve panel collision envelope; remove handle only in paired installation','intersectsNewEntrance':len(hits(old,[-10.4,.01211,35.10001],[-7.4,1.84999,36.89999]))}

def run(collision,visual_json,out):
    raw=Path(collision).read_bytes()
    if sha(raw)!=EXPECTED:raise ValueError('candidate hash changed')
    d,b=glb(raw);pieces={n['name']:triangles(d,b,n) for n in d['nodes']}
    if len(pieces)!=759 or sum(map(len,pieces.values()))!=439085:raise ValueError('candidate piece count changed')
    out=Path(out);out.mkdir(exist_ok=False)
    frame=trimesh.Scene()
    for name,a,b in FRAME:add_box(frame,name,a,b,[54,58,61,255])
    receipt={'collisionCandidateSha256':EXPECTED,'evidenceClass':'offline original frame/tenant category signs; source collision contact only','active':False,'nativeAccepted':False,'deployedRevision':None,'resources':{'frame':export(frame,out/'shared-frame.glb')},'placements':{}}
    for unit,(y,x,allowed,label) in PORTALS.items():
        offset=np.array([x,y,36.]);checks=validate(pieces,unit,offset,allowed,FRAME+[('sign-backing',*SIGN)])
        receipt['resources'][unit]=export(sign_scene(label),out/(unit+'-sign.glb'))
        receipt['placements'][unit]={'id':'sd-plaza-bonita/'+unit+'/entry-01','sourceTranslation':offset.tolist(),'label':label,'widthM':1.8,'headroomAboveShopFinishM':1.838,'mountChecks':checks,'collisionBoxesLocal':FRAME+[('sign-backing',*SIGN)]}
    receipt['oldTemporaryLeaf']=fixed_panel(pieces,visual_json,out)
    # Deliberate failure controls: intruding jamb, orphan mounting, unexpected obstacle.
    for kind in ('intrusion','orphan','obstacle'):
        p=pieces.copy(); boxes=list(FRAME)
        if kind=='intrusion':boxes[0]=('intrusion',[-.08,.02,-.95],[.08,1.8,-.85])
        if kind=='orphan':p.pop('Empty_GW03')
        if kind=='obstacle':p['unexpected']=np.array([[[-8.1,.4,35.8],[-8.0,.4,36.1],[-8.0,1.0,36.1]]])
        try:validate(p,'GW03',np.array([-8.08,0,36]),'Empty_GW03',boxes)
        except ValueError:pass
        else:raise AssertionError('negative control accepted: '+kind)
    receipt['negativeControlsPassed']=3
    (out/'receipt.json').write_text(json.dumps(receipt,indent=2,sort_keys=True)+'\n')
if __name__=='__main__':run(*sys.argv[1:])

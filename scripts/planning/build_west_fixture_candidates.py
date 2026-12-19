"""Inactive original fixture-kit prototype, in mall source metre coordinates.
Reads the frozen plan and collision archive; never writes to source or installed world.
"""
import json, re, sys, hashlib
from pathlib import Path
import numpy as np
import trimesh
from shapely.geometry import Polygon, box
from shapely.ops import unary_union
from prepare_west_pilots import checked, glb, triangles, hits

def sha(b): return hashlib.sha256(b).hexdigest()
# Normalized boxes in [0,1]^3; dimensions derive from frozen fixture leaf envelopes.
# Each tuple: component name, min/max XYZ, RGBA. Visual-only decor is tagged explicitly.
WOOD=[120,87,62,255]; WHITE=[229,227,220,255]; DARK=[47,52,58,255]; METAL=[160,166,171,255]; BLUE=[71,101,114,255]; MIRROR=[183,210,220,255]
def part(name,lo,hi,color,solid=True): return (name,lo,hi,color,solid)
KIT={
'counter':[part('cabinet',[.02,0,.04],[.98,.9,.96],WOOD),part('worktop',[0,.9,0],[1,1,1],WHITE),part('front_inset',[.09,.17,0],[.91,.72,.04],DARK,False)],
'display':[part('plinth',[0,0,0],[1,.18,1],DARK),part('shelf',[0,.55,0],[1,.65,1],WOOD),part('tabletop',[0,.89,0],[1,1,1],WOOD),part('left_support',[.06,.18,.09],[.12,.89,.91],METAL),part('right_support',[.88,.18,.09],[.94,.89,.91],METAL)],
'styling':[part('counter',[.04,0,.76],[.96,.43,.99],WOOD),part('countertop',[0,.43,.72],[1,.48,1],WHITE),part('mirror_frame',[.12,.5,.91],[.88,1,1],DARK),part('mirror_insert',[.16,.54,.9],[.84,.96,.92],MIRROR,False),part('chair_base',[.29,0,.19],[.71,.04,.61],METAL),part('chair_post',[.45,.04,.35],[.55,.22,.45],METAL),part('chair_seat',[.24,.22,.16],[.76,.31,.62],BLUE),part('chair_back',[.24,.29,.13],[.76,.58,.23],BLUE)],
'nail-desk':[part('top',[0,.88,0],[1,1,1],WHITE),part('leg-A',[.05,0,.07],[.12,.88,.93],METAL),part('leg-B',[.88,0,.07],[.95,.88,.93],METAL),part('drawer',[.69,.44,.18],[.87,.88,.82],WOOD)],
'wash':[part('base',[.07,0,.52],[.93,.36,.94],DARK),part('seat_base',[.12,0,.06],[.88,.16,.56],METAL),part('seat',[.12,.16,.06],[.88,.34,.58],BLUE),part('seat_back',[.12,.32,.46],[.88,.62,.62],BLUE),part('basin_base',[.13,.36,.62],[.87,.72,.97],WHITE),part('basin_front_rim',[.1,.72,.62],[.9,.82,.68],WHITE),part('basin_left_rim',[.1,.72,.68],[.19,.82,.98],WHITE),part('basin_right_rim',[.81,.72,.68],[.9,.82,.98],WHITE),part('basin_back_rim',[.1,.72,.92],[.9,.82,1],WHITE),part('tap',[.47,.82,.94],[.53,1,.99],METAL,False)]}
ROLES={'Checkout':'counter','Reception':'counter','Bags display':'display','Styling station A':'styling','Styling station B':'styling','Nail desk':'nail-desk','Wash station':'wash'}
def run(archive,plan,out):
    z=checked(archive,'b6448da8477fe2250ab800fcbc0f6b3a9587a783cb4db14a94909d725093dd67'); p=checked(plan,'4e86ef936058ff28369e7ccf3218fa110befa1d36173b19060fc4f6c1c5b648f')
    raw=z.read('collision-review/shopping-mall-collision.glb'); d,b=glb(raw); ts={n['name']:triangles(d,b,n) for n in d['nodes']}
    assert sum(len(t) for t in ts.values())==439553 and len(ts)==759
    s=p.read('Avensky-Mall-Plan-Inspector.html').decode(); data=json.loads(re.search(r'<script[^>]+id="plan-data"[^>]*>(.*?)</script>',s,re.S).group(1)); out=Path(out); out.mkdir(exist_ok=False)
    receipt={'evidenceClass':'inactive original fixture assets and exact source floor envelope preflight','sourceCollisionSha256':sha(raw),'programPlanSha256':sha(Path(plan).read_bytes()),'placements':[],'resources':{},'nativeAccepted':False,'active':False,'deployedRevision':None}
    for unit,y in [('GW03',0),('UW03',5.5)]:
        floor=y+.012; polys=[]
        for t in ts.values():
            q=t[np.all(abs(t[:,:,1]-floor)<1e-5,axis=1)&np.all(t.max(1)>=[-20,floor-1e-4,32],axis=1)&np.all(t.min(1)<=[-7.4,floor+1e-4,40],axis=1)]
            polys.extend(poly for r in q if (poly:=Polygon(r[:,[0,2]])).area>1e-10)
        support=unary_union(polys)
        scene=next(s for s in data['scenes'] if s['id']=='fitout-'+unit)
        for item in scene['items']:
            f=item.get('detail',{}); r=f.get('resource',{}); kind=r.get('kind')
            if kind not in ['original-authored-fixture-target','registered-private-resource']: continue
            x0,z0,x1,z1=f['rect']; w,h,l=x1-x0,f['height'],z1-z0
            uncovered=box(x0,z0,x1,z1).difference(support).area
            # Inclusive SAT starts 1mm above the verified floor finish to avoid contact classification.
            q={n:len(i) for n,t in ts.items() if len(i:=hits(t,[x0,floor+.001,z0],[x1,floor+h,z1]))}
            if uncovered>1e-7 or q: raise ValueError(f"source support/clearance changed: {f['id']} {uncovered} {q}")
            placement={'id':f['id'],'label':f['label'],'unit':unit,'floorY':floor,'sourceLocalMin':[x0,floor,z0],'size':[w,h,l],'uncoveredFloorM2':round(uncovered,9),'sourceObstructionHits':q,'kind':kind}
            if kind=='registered-private-resource':
                placement['resource']=r; placement['runtimeTransform']='pending catalog pivot/forward axis verification'; receipt['placements'].append(placement); continue
            role=ROLES[f['label']]; dims=np.round([w,h,l],8); key=role+'-'+sha(dims.astype('<f8').tobytes())[:12]
            if key not in receipt['resources']:
                sc=trimesh.Scene(); collisions=[]
                for name,lo,hi,color,solid in KIT[role]:
                    lo=np.asarray(lo)*dims;hi=np.asarray(hi)*dims
                    mesh=trimesh.creation.box(extents=hi-lo);mesh.apply_translation((lo+hi)/2);mesh.visual.face_colors=color;sc.add_geometry(mesh,node_name=name,geom_name=name)
                    if solid: collisions.append({'id':name,'min':lo.tolist(),'max':hi.tolist()})
                if not np.allclose(sc.bounds,np.array([[0,0,0],dims]),atol=1e-6):
                    # Original furniture may intentionally leave margin in a reserved envelope.
                    if np.any(sc.bounds[0]<-1e-8) or np.any(sc.bounds[1]>dims+1e-8): raise ValueError('fixture outside plan')
                bb=sc.export(file_type='glb'); path=out/(key+'.glb');path.write_bytes(bb)
                test=trimesh.load(path,force='scene');assert len(test.geometry)==len(KIT[role]) and np.allclose(test.bounds,sc.bounds,atol=1e-6)
                receipt['resources'][key]={'sha256':sha(bb),'bytes':len(bb),'components':len(KIT[role]),'solidBoxes':collisions,'bounds':sc.bounds.tolist(),'role':role,'material':'original simple colored prototype; no licensed mesh or image copied'}
            placement['resourceId']=key; placement['runtimeTransform']='inactive local-source translation only; independent placement state required';receipt['placements'].append(placement)
    assert len(receipt['placements'])==11 and len({x['id'] for x in receipt['placements']})==11
    (out/'receipt.json').write_text(json.dumps(receipt,indent=2,sort_keys=True)+'\n')
if __name__=='__main__':run(*sys.argv[1:])

#!/usr/bin/env python3
"""Offline continuous GE02 furnished route preflight. Never activates a mall.
Requires numpy and shapely. Use the exact extracted private source archive.
The expected assembly receipt is regenerated from the public original-fixture
recipe's collision proposals and bound by SHA-256, not by guessed furniture.
"""
import argparse
import hashlib
import json
import math
from pathlib import Path
import numpy as np
from shapely.geometry import Polygon, box
from shapely.ops import unary_union

UNIT = 'sd-plaza-bonita/GE02'
PARENT = {
    'GE02-Door-Manifest.json': '69b3b15167e5f97b249ec2d8fd949a4716ee71ec7675eb3f672b71d2017d6a29',
    'Mall-Static-Without-GE02-Leaf.bin': '0d6efc874aa8b04611b8b62f86b7761c8b37fdc19fdafe17c8d2faf6128e98c6',
    'GE02-Hinged-Leaf-Collision.json': '5239498b02b00d46431ec0015a31bd804d7712ade3879ee8e0c35f9efc4318d2',
}
ASSEMBLY = '4495ec23257cbc329e6e41a2845e7df4293f8067d40f9b918ddc7e5a3155c17a'
RUNTIME = '8cd6e9728bba706b3d39a7a99c26b0e477eec1e1b4de5183113a29e479ac4395'
HUB_BLOB = 'd7dbe683425846e57036903f4d13ea5098a2aa06'
RADIUS, HALF_SEGMENT, FEET, PAD = .29, .52, .025, .02
WIDTH, BOTTOM, TOP = RADIUS+PAD, FEET-.01, FEET+2*(RADIUS+HALF_SEGMENT)+PAD

def require(ok, msg):
    if not ok:
        raise ValueError(msg)

def sha(raw):
    return hashlib.sha256(raw).hexdigest()

def checked(path, expected):
    raw = path.read_bytes()
    require(sha(raw) == expected, 'digest mismatch: '+path.name)
    return json.loads(raw)

def triangles(mesh):
    v, i = np.asarray(mesh['vertices'], float), np.asarray(mesh['indices'])
    require(v.ndim == 2 and v.shape[1] == 3 and np.isfinite(v).all() and i.ndim == 2 and i.shape[1] == 3 and i.dtype.kind in 'iu' and i.min() >= 0 and i.max() < len(v), 'invalid triangle mesh')
    return v[i]

def proxy_receipt():
    rects = ((10.8,40.5,13,41.25,1.05),(10.8,42.1,14.5391,42.64183,2.683768),(10.8,43.5,12.6,44.4,.75),(13.4,43.5,15.92,43.96,1.01))
    solid_parts = {1:[('plinth',(0,.07,0),(2.15,.14,.70)),('case',(0,.46,0),(2.08,.78,.65)),('worktop',(0,.89,0),(2.2,.08,.75))],3:[('pedestal',(0,.065,0),(1.6,.13,.76)),('base',(0,.35,0),(1.64,.44,.78)),('display-top',(0,.61,0),(1.8,.08,.9))]}
    proxies = []
    for i,(x0,z0,x1,z1,h) in enumerate(rects,1):
        w,d=x1-x0,z1-z0; origin=np.array([(x0+x1)/2,.012,(z0+z1)/2]); ident=f'{UNIT}/fixture-{i:02}'
        if i in solid_parts:
            for name,c,s in solid_parts[i]:
                proxies.append({'id':ident+'/'+name+'/proxy','center':(origin+np.array(c,float)).tolist(),'size':np.array(s,float).tolist()})
        else:
            proxies.append({'id':ident+'/proxy','center':(origin+[0,h/2,0]).tolist(),'size':[w,h,d]})
    receipt={'candidateId':'shopping-mall-ge02-original-furnished-review-v1','unitId':UNIT,'floorId':'G','doorId':UNIT+'/entry-01','planBlob':'6547e1274defe6990f1e300e8dd26156b2a34063','parentDigests':PARENT,'signedStorefrontRequired':{'GE02-Static.v1.glb':'a3ee28d8f350a37638ca6be6696f7adeb78b021250fcfb78f29e2d2f3ed43efc','GE02-Hinged-Leaf.v1.glb':'bf23c760e6cf6242c7baf1a70c5e4a8f84a0abe9463ad9979fbc1f92e9bcd02f'},'signedStorefrontVerifiedThisRun':True,'interior':{'file':'GE02-Original-Furnishings.glb','sha256':'6abc8291ef7d726c440767c24fc2e067ce0b76db6e20e61ccc1e0b76a5be1a48','bytes':18804},'fixtureResources':['original-checkout','original-stock-shelf','original-art-display','original-stock-cabinet'],'lightResource':'retail-pendant-linear-v1','collisionProposals':proxies,'metrics':{'renderInstances':91,'uniqueColorMeshes':19,'sharedCubeGeometry':1,'renderTriangles':1092,'stockShelfCabinetInstances':44,'fixtureProxyBoxes':8,'lights':4,'nativeBodies':None,'nativeColliders':None,'nativeTickMs':None},'checks':{'fixtureEnvelopeSupportAndClearance':4,'doorFullCircleClearance':4,'routeSupport':3,'lightMountAndClearance':4,'deterministic':True},'activation':False,'nativeAccepted':False,'deployedRevision':None,'limitations':['Original alternatives replace, never duplicate, the private shelf and cabinet references.','Separate GLB and manifest, not engine scene or a live shop. Decorative stock and light meshes only; no sales, real illumination or native route acceptance.','Signed storefront bytes must be separately verified before full assembly review.']}
    require(sha((json.dumps(receipt,indent=2)+'\n').encode())==ASSEMBLY,'fixture receipt reconstruction differs')
    return proxies

def hit_count(ts,lo,hi):
    # Inclusive triangle / oriented-corridor-box SAT in source-local axes.
    c,h=(lo+hi)/2,(hi-lo)/2
    mask=np.all(ts.max(1)>=lo-1e-9,axis=1)&np.all(ts.min(1)<=hi+1e-9,axis=1)
    hits=0
    for t in ts[mask]-c:
        e=np.roll(t,-1,axis=0)-t
        axes=np.vstack([np.eye(3),np.cross(e[0],e[1]),np.cross(e[:,None,:],np.eye(3)[None,:,:]).reshape(-1,3)])
        axes=axes[np.linalg.norm(axes,axis=1)>1e-12]
        p,r=t@axes.T,np.abs(axes)@h
        hits+=int(not np.any((p.min(0)>r+1e-9)|(p.max(0)<-r-1e-9)))
    return hits

def rotate_y(t,a):
    c,s=math.cos(a),math.sin(a)
    return t@np.array([[c,0,-s],[0,1,0],[s,0,c]])

def corridor(a,b,width=WIDTH,bottom=BOTTOM):
    require(a[0]==b[0] or a[1]==b[1],'axis-aligned leg required')
    lo=np.array([min(a[0],b[0])-width,bottom,min(a[1],b[1])-width]); hi=np.array([max(a[0],b[0])+width,TOP,max(a[1],b[1])+width])
    return lo,hi

def evaluate(parts,leaf,proxies,points,strict=False,width=WIDTH):
    # Entire planar footprint, not sparse samples. Only upward-facing floor
    # triangles at the source ground datum qualify as support.
    floor=parts['floor']; n=np.cross(floor[:,1]-floor[:,0],floor[:,2]-floor[:,0]); length=np.linalg.norm(n,axis=1)
    supported=floor[(length>1e-12)&(n[:,1]>=.68*length)&(np.max(np.abs(floor[:,:,1]),axis=1)<1e-5)]
    results=[]
    for a,b in zip(points,points[1:]):
        lo,hi=corridor(a,b,width,FEET-PAD if strict else BOTTOM)
        require(np.all(lo>=[5,-.2,39]) and np.all(hi<=[20,2,49]),'route outside verified source crop')
        rect=box(lo[0],lo[2],hi[0],hi[2]); hits={role:hit_count(t,lo,hi) for role,t in parts.items()}
        polys=[]
        for t in supported:
            if np.any(t.max(0)[[0,2]]<lo[[0,2]]) or np.any(t.min(0)[[0,2]]>hi[[0,2]]): continue
            p=Polygon(t[:,[0,2]])
            if p.is_valid and p.area>0 and p.intersects(rect): polys.append(p.intersection(rect))
        gap=rect.difference(unary_union(polys)).area
        blocked=[]
        for p in proxies:
            center,size=np.asarray(p['center']),np.asarray(p['size']); p0,p1=center-size/2,center+size/2
            if np.all(p1>=lo-1e-9) and np.all(p0<=hi+1e-9): blocked.append(p['id'])
        leaf_hits=hit_count(leaf,lo,hi)
        results.append({'from':a,'to':b,'staticHits':hits,'leafHits':leaf_hits,'fixtureHits':blocked,'uncoveredSupportM2':float(gap),'pass':not any(hits.values()) and not leaf_hits and not blocked and gap<=1e-9})
    return {'pass':all(r['pass'] for r in results),'legs':results}

def run(root):
    m,packed,rawleaf=[checked(root/'output'/name,digest) for name,digest in PARENT.items()]
    require(m['doorId']==UNIT+'/entry-01' and not m['active'] and not m['registered'],'wrong inactive source')
    a=next(x for x in packed['assets'] if x['id']=='shopping-mall-galleria'); full={c['role']:triangles(c) for c in a['colliders']}
    require(set(full)=={'floor','walls','roof'},'unexpected roles')
    # Crop only outside the entire declared route working envelope. No source
    # modifications. The bounding region includes every tested leg/control.
    parts={r:t[np.all(t.max(1)>=[5,-.2,39],axis=1)&np.all(t.min(1)<=[20,2,49],axis=1)] for r,t in full.items()}
    hinge=np.array(m['frame']['hinge']); leaf=triangles(rawleaf); closed=leaf+hinge; opened=rotate_y(leaf,m['frame']['openAngleRadians'])+hinge
    z=(m['frame']['clearFrameOpeningYZ']['zMin']+m['frame']['clearFrameOpeningYZ']['zMax'])/2
    entry=(float(hinge[0]-1.35),z); inside=(float(hinge[0]+1.35),z)
    proxies=proxy_receipt()
    # Approach the customer-facing sides of all four proposed fixtures.
    # Checkout front +Z, stock shelf +Z, display +Z, cabinet +Z.
    routes={
        'checkout':[entry,inside,(9.8,z),(9.8,41.67),(11.9,41.67)],
        'stock-shelf':[entry,inside,(9.8,z),(9.8,43.07),(12.5,43.07)],
        'art-display':[entry,inside,(9.8,z),(9.8,44.85),(11.7,44.85)],
        'stock-cabinet':[entry,inside,(14.66,z),(14.66,44.45)],
        'rear-aisle':[entry,inside,(19.0,z),(19.0,40.85)],
    }
    results={k:evaluate(parts,opened,proxies,p) for k,p in routes.items()}
    # Negative controls exercise both source door and introduced obstacle.
    shut=evaluate(parts,closed,proxies,[entry,inside]); require(not shut['pass'] and shut['legs'][0]['leafHits']>0,'closed door not detected')
    blocker={'id':'synthetic-regression-blocker','center':[9.8,.8,45.5],'size':[.6,1.6,.6]}
    blocked=evaluate(parts,opened,proxies+[blocker],routes['checkout']); require(not blocked['pass'] and any(blocker['id'] in l['fixtureHits'] for l in blocked['legs']),'introduced obstacle not detected')
    no_floor=evaluate({**parts,'floor':parts['floor'][:0]},opened,proxies,[entry,inside]); require(not no_floor['pass'] and no_floor['legs'][0]['uncoveredSupportM2']>0,'missing floor not detected')
    strict=evaluate(parts,opened,proxies,[entry,inside],strict=True)
    return {'format':'ge02-furnished-route-preflight-v1','sourceDigests':PARENT,'assemblyReceiptSha256':ASSEMBLY,'expectedRuntimeManifestSha256':RUNTIME,'runtimeManifestReadThisRun':False,'hubBlob':HUB_BLOB,'sourceCoordinateFrame':'unscaled Y-up metres','radius':RADIUS,'halfSegment':HALF_SEGMENT,'feet':FEET,'sideAndTopPadding':PAD,'lowerPadding':.01,'fullSourceTriangles':{r:len(t) for r,t in full.items()},'localSourceTriangles':{r:len(t) for r,t in parts.items()},'proxyCount':len(proxies),'routes':results,'controls':{'closedDoorRejected':True,'introducedObstacleRejected':True,'missingFloorRejected':True,'strict20mmLowerMargin':strict},'routesPassed':sum(r['pass'] for r in results.values()),'routeCount':len(results),'nativeAccepted':False,'worldRevision':None,'roomRevision':None,'deployedRevision':None,'limitations':['Conservative source-local swept rectangular envelopes, not native capsule casts or motion. Fixture proximity is not commerce or reach acceptance.','Assembly receipt reconstruction binds eight proxy definitions only; no new visual or runtime resource verification.','Full floor support only at source ground datum; no rotated/translated effective room or scale acceptance.']}

def main():
    p=argparse.ArgumentParser();p.add_argument('root',type=Path);p.add_argument('report',type=Path);a=p.parse_args();r=run(a.root)
    with a.report.open('x') as f: f.write(json.dumps(r,indent=2)+'\n')
    print(json.dumps({'routesPassed':r['routesPassed'],'routeCount':r['routeCount'],'failed':{k:[l for l in v['legs'] if not l['pass']] for k,v in r['routes'].items() if not v['pass']},'strict20mm':r['controls']['strict20mmLowerMargin']},indent=2))
    return 0 if r['routesPassed']==r['routeCount'] else 1
if __name__=='__main__': raise SystemExit(main())

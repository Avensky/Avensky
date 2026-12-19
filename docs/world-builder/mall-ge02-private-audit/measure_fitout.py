#!/usr/bin/env python3
"""Offline fit-out envelope vs exact private GE02 collision; no native acceptance.
CLI takes extracted private candidate and the exact frozen PR630 retail plan.
"""
import argparse, hashlib, json, math
from pathlib import Path
import numpy as np
from shapely.geometry import Polygon, box
from shapely.ops import unary_union

PLAN_BLOB='6547e1274defe6990f1e300e8dd26156b2a34063'
MANIFEST='69b3b15167e5f97b249ec2d8fd949a4716ee71ec7675eb3f672b71d2017d6a29'
STATIC='0d6efc874aa8b04611b8b62f86b7761c8b37fdc19fdafe17c8d2faf6128e98c6'
LEAF='5239498b02b00d46431ec0015a31bd804d7712ade3879ee8e0c35f9efc4318d2'

def checked(path,digest,git=False):
    raw=path.read_bytes()
    actual=hashlib.sha1(b'blob '+str(len(raw)).encode()+b'\0'+raw).hexdigest() if git else hashlib.sha256(raw).hexdigest()
    if actual!=digest: raise ValueError('revision mismatch: '+path.name)
    return json.loads(raw)

def triangles(mesh):
    v=np.asarray(mesh['vertices'],float); i=np.asarray(mesh['indices'])
    if v.ndim!=2 or v.shape[1]!=3 or not np.isfinite(v).all() or i.ndim!=2 or i.shape[1]!=3 or i.dtype.kind not in 'iu' or i.min()<0 or i.max()>=len(v): raise ValueError('invalid mesh')
    return v[i]

def hits(ts,lo,hi):
    lo,hi=np.array(lo),np.array(hi); c=(lo+hi)/2; h=(hi-lo)/2
    mask=np.all(ts.max(1)>=lo-1e-9,axis=1)&np.all(ts.min(1)<=hi+1e-9,axis=1)
    count=0
    for t in ts[mask]-c:
        e=np.roll(t,-1,axis=0)-t
        axes=np.vstack([np.eye(3),np.cross(e[0],e[1]),np.cross(e[:,None,:],np.eye(3)[None,:,:]).reshape(-1,3)])
        axes=axes[np.linalg.norm(axes,axis=1)>1e-12]; p=t@axes.T; r=np.abs(axes)@h
        if not np.any((p.min(0)>r+1e-9)|(p.max(0)<-r-1e-9)): count+=1
    return count

def support(floor,rect,y):
    n=np.cross(floor[:,1]-floor[:,0],floor[:,2]-floor[:,0]); length=np.linalg.norm(n,axis=1)
    mask=(length>1e-12)&(n[:,1]>=.68*length)&(np.max(np.abs(floor[:,:,1]-y),axis=1)<1e-5)
    polys=[]
    for t in floor[mask]:
        p=Polygon(t[:,[0,2]])
        if p.is_valid and p.area>0 and p.intersects(rect): polys.append(p.intersection(rect))
    return float(rect.difference(unary_union(polys)).area)

def audit(unit, parts, hinge, leaf):
    if unit['id']!='sd-plaza-bonita/GE02' or unit['entry']['pilot']['manifestSha256']!=MANIFEST or unit['rotating'] or unit['preserveExisting'] or unit['y']!=0: raise ValueError('incorrect tenant or door')
    fixtures=unit['fixtures']; expected=[unit['id']+'/fixture-0'+str(i) for i in range(1,5)]
    if [f['id'] for f in fixtures]!=expected: raise ValueError('fixture identities')
    radial=float(np.linalg.norm(leaf[:,:,[0,2]],axis=2).max()); ly0,ly1=leaf[:,:,1].min()+hinge[1],leaf[:,:,1].max()+hinge[1]
    results=[]; fixture_rects=[]
    for f in fixtures:
        x0,z0,x1,z1=f['rect']; y=f['baseY']; height=f['height']
        if not np.isfinite([x0,z0,x1,z1,y,height]).all() or x1<=x0 or z1<=z0 or height<=0 or y!=unit['y']: raise ValueError('invalid envelope')
        rect=box(x0,z0,x1,z1); fixture_rects.append(rect)
        if not box(*unit['outline']).covers(rect): raise ValueError('fixture outside shop')
        # Exclude only coplanar base contact from the solid intersection probe;
        # all elevated floor, wall and roof faces remain checked. 1mm tolerance.
        roles={k:hits(t,[x0,y+.001,z0],[x1,y+height,z1]) for k,t in parts.items()}
        dx=max(x0-hinge[0],hinge[0]-x1,0); dz=max(z0-hinge[2],hinge[2]-z1,0)
        gap=float(math.hypot(dx,dz)-radial)
        # Disjoint from the enclosing full-circle cylinder proves clearance for
        # every angular pose, not merely sampled open/closed poses.
        sweep_clear=gap>0 or y+height<ly0 or y>ly1
        unsupported=support(parts['floor'],rect,y)
        # Test a proposed 12 mm finish-supported base without removing any face.
        raised_y=y+.012
        raised_support=support(np.concatenate(list(parts.values())),rect,raised_y)
        raised_hits={k:hits(t,[x0,raised_y+.001,z0],[x1,raised_y+height,z1]) for k,t in parts.items()}
        results.append({'id':f['id'],'unsupportedM2':unsupported,'structureHits':roles,'fullSweepRadialGapM':gap,'sweepClear':bool(sweep_clear),'passed':unsupported<=1e-9 and not any(roles.values()) and sweep_clear,'raisedBaseProposal':{'offsetM':.012,'unsupportedM2':raised_support,'structureHits':raised_hits,'passed':raised_support<=1e-9 and not any(raised_hits.values()) and sweep_clear}})
    routes=[box(*r) for r in unit['reservedCustomerRoutes']]
    pair_overlaps=sum(a.intersection(b).area>1e-9 for i,a in enumerate(fixture_rects) for b in fixture_rects[:i])
    route_overlaps=sum(a.intersection(b).area>1e-9 for a in fixture_rects for b in routes)
    # The reserved route rectangles are layout targets; support only is tested
    # here (door traversal and wall clearance require separate controller tests).
    route_uncovered=[support(parts['floor'],r,unit['y']) for r in routes]
    passed=all(r['passed'] for r in results) and pair_overlaps==0 and route_overlaps==0 and max(route_uncovered,default=0)<=1e-9
    return {'fixtures':results,'pairOverlaps':pair_overlaps,'reservedRouteOverlaps':route_overlaps,'reservedRouteUnsupportedM2':route_uncovered,'passed':passed,'raisedBaseProposalPassed':all(r['raisedBaseProposal']['passed'] for r in results) and pair_overlaps==0 and route_overlaps==0 and max(route_uncovered,default=0)<=1e-9}

def load(root):
    out=root/'output'; m=checked(out/'GE02-Door-Manifest.json',MANIFEST); p=checked(out/'Mall-Static-Without-GE02-Leaf.bin',STATIC); leaf=triangles(checked(out/'GE02-Hinged-Leaf-Collision.json',LEAF)); a=next(x for x in p['assets'] if x['id']=='shopping-mall-galleria'); parts={c['role']:triangles(c) for c in a['colliders']}
    if set(parts)!={'floor','walls','roof'}: raise ValueError('missing collision role')
    return parts,np.array(m['frame']['hinge']),leaf

def main():
    p=argparse.ArgumentParser();p.add_argument('root',type=Path);p.add_argument('retail_plan',type=Path);a=p.parse_args();plan=checked(a.retail_plan,PLAN_BLOB,git=True);unit=next(x for x in plan['units'] if x['unit']=='GE02');r=audit(unit,*load(a.root));print(json.dumps({'kind':'offline source geometry; no native acceptance','planBlob':PLAN_BLOB,'manifestSha256':MANIFEST,'staticSha256':STATIC,'leafSha256':LEAF,**r},indent=2));return 0 if r['passed'] else 1
if __name__=='__main__':raise SystemExit(main())

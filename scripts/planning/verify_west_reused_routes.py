"""Offline two-floor swept-envelope routes; no engine or interaction acceptance."""
import hashlib, json, sys
from pathlib import Path
import numpy as np
from shapely.geometry import Polygon, box
from shapely.ops import unary_union
from prepare_west_pilots import glb, triangles, hits
from reconcile_west_reuse import bound

# Paths approach fixture envelopes, not a verified customer-facing interaction axis.
ROUTES = {
    'GW03': [[(-10.3,33.7),(-11.9,33.7)], [(-10.3,35.1),(-12.6,35.1)],
             [(-10.3,36.65),(-12.06,36.65)], [(-10.3,37.9),(-11.7,37.9)]],
    'UW03': [[(-10.3,36.65),(-11.9,36.65)], [(-14.5,36),(-14.5,36.65)],
             [(-14.75,36),(-14.75,34.35)], [(-11.95,36),(-11.95,34.75)],
             [(-12.8,36),(-12.8,34.2)], [(-11.08,36),(-11.08,34.2)],
             [(-16.85,36),(-16.85,36.65)]]}
WIDTH, BOTTOM, TOP = .31, .015, 1.665  # prior GE02 Hub capsule + padding


def evaluate(t, support, reservations, y, points):
    result=[]
    for a,b in zip(points, points[1:]):
        if a[0]!=b[0] and a[1]!=b[1]: raise ValueError('axis-aligned legs only')
        lo=np.array([min(a[0],b[0])-WIDTH,y+BOTTOM,min(a[1],b[1])-WIDTH])
        hi=np.array([max(a[0],b[0])+WIDTH,y+TOP,max(a[1],b[1])+WIDTH])
        if np.any(lo<[-20,y-.03,32]) or np.any(hi>[-6,y+2,40]): raise ValueError('outside source crop')
        rect=box(lo[0],lo[2],hi[0],hi[2])
        obs=[p['id'] for p in reservations if np.all(np.array(p['sourceLocalMin'])+p['size']>=lo) and np.all(np.array(p['sourceLocalMin'])<=hi)]
        gap=rect.difference(support).area
        n=len(hits(t,lo,hi))
        result.append({'from':a,'to':b,'staticHits':n,'fixtureHits':obs,'uncoveredProjectedFloorM2':gap,'pass':n==0 and not obs and gap<=1e-8})
    return result


def run(kit,shell,out):
    r=json.loads(bound(kit,'5f0308f4486f3c59fb2afb98fde95475f6646886b7a52fc40011a05c893505b0'))
    d,b=glb(bound(shell,'adb84fea63d282f18ab936c17eb25c03858c960778f93664816bd0224c72c4ad'))
    t=np.concatenate([triangles(d,b,n) for n in d['nodes']])
    if len(d['nodes'])!=759 or len(t)!=439169: raise ValueError('unexpected shell inventory')
    result={}; controls={}
    for u,y in [('GW03',0),('UW03',5.5)]:
        q=t[np.all(t.max(1)>=[-20,y-.03,32],axis=1)&np.all(t.min(1)<=[-6,y+2,40],axis=1)]
        f=q[(np.max(np.abs(q[:,:,1]-y),axis=1)<1e-5)|(np.max(np.abs(q[:,:,1]-y-.012),axis=1)<1e-5)]
        n=np.cross(f[:,1]-f[:,0],f[:,2]-f[:,0]); f=f[n[:,1]>0]
        support=unary_union([p for tri in f if (p:=Polygon(tri[:,[0,2]])).area>1e-10])
        fixtures=[p for p in r['placements'] if p['unit']==u]
        if len(fixtures)!=len(ROUTES[u]): raise ValueError('route/fixture scope mismatch')
        for p,tail in zip(fixtures,ROUTES[u]):
            # Endpoint must actually be within 1m of its target footprint.
            target=np.array(p['sourceLocalMin'])[[0,2]]; end=target+np.array(p['size'])[[0,2]]; x=np.array(tail[-1])
            dist=float(np.linalg.norm(np.maximum(np.maximum(target-x,x-end),0)))
            if dist>1: raise ValueError('route does not approach reserved fixture')
            legs=evaluate(q,support,fixtures,y,[(-7.3,36),(-10.3,36)]+tail)
            result[p['id']]={'unit':u,'targetDistanceM':dist,'legs':legs,'pass':all(l['pass'] for l in legs)}
        entry=[(-7.3,36),(-10.3,36)]
        block={'id':'synthetic-block','sourceLocalMin':[-8.6,y,35.7],'size':[.6,1.7,.6]}
        obs=evaluate(q,support,fixtures+[block],y,entry)[0]
        gap=evaluate(q,Polygon(),fixtures,y,entry)[0]
        controls[u]={'introducedFixtureRejected':not obs['pass'] and block['id'] in obs['fixtureHits'],'missingFloorRejected':not gap['pass'] and gap['uncoveredProjectedFloorM2']>0}
        if not all(controls[u].values()): raise ValueError('negative control failed')
    receipt={'evidenceClass':'offline continuous source-local rectangular swept envelope; projected two-level floor support','routes':result,'controls':controls,'routesPassed':sum(r['pass'] for r in result.values()),'nativeAccepted':False,'active':False,'deployedRevision':None}
    Path(out).write_text(json.dumps(receipt,sort_keys=True,indent=2)+'\n')
    if receipt['routesPassed']!=len(result): raise ValueError('route failed')

if __name__=='__main__': run(*sys.argv[1:])

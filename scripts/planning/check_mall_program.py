#!/usr/bin/env python3
"""Independent cross-file identities, site connectivity and immutable-source checks."""
from pathlib import Path
import argparse
import collections
import hashlib
import json
import math

ROOT=Path(__file__).resolve().parents[2]
P=ROOT/'docs/world-builder/mall-main-plan'


def read(name):return json.loads((P/name).read_text())


def distance(p,a,b):
    v=[b[i]-a[i]for i in range(3)];d=sum(x*x for x in v)
    t=max(0,min(1,sum((p[i]-a[i])*v[i]for i in range(3))/d))if d else 0
    return math.dist(p,[a[i]+t*v[i]for i in range(3)])


def touching(a,b):
    # Ground routes in this issue are orthogonal; width is not used to bridge an empty gap.
    for p in a['points']:
        if any(distance(p,x,y)<.02 for x,y in zip(b['points'],b['points'][1:])):return True
    for p in b['points']:
        if any(distance(p,x,y)<.02 for x,y in zip(a['points'],a['points'][1:])):return True
    for p,q in zip(a['points'],a['points'][1:]):
        for r,s in zip(b['points'],b['points'][1:]):
            if max(abs(p[1]-r[1]),abs(q[1]-s[1]))>.02:continue
            if abs(p[0]-q[0])<1e-6 and abs(r[2]-s[2])<1e-6:
                if min(r[0],s[0])<=p[0]<=max(r[0],s[0])and min(p[2],q[2])<=r[2]<=max(p[2],q[2]):return True
            if abs(p[2]-q[2])<1e-6 and abs(r[0]-s[0])<1e-6:
                if min(p[0],q[0])<=r[0]<=max(p[0],q[0])and min(r[2],s[2])<=p[2]<=max(r[2],s[2]):return True
    return False


def validate():
    source=read('source-audit.json');base=read('retail-baseline.json');retail=read('retail-layouts.json');pk=read('parking.json');b=read('buildings.json');s=read('site.json');p=read('program.json')
    checks=[]
    def check(name,ok,details=None):
        checks.append({'name':name,'pass':bool(ok),'details':details})
    actual=hashlib.sha256((ROOT/source['binding']['mapFile']).read_bytes()).hexdigest()
    check('Pinned installed world is byte-identical',actual==source['binding']['mapSha256'],actual)
    check('All frozen component digests match',all(hashlib.sha256((P/n).read_bytes()).hexdigest()==h for n,h in p['files'].items()))
    check('Original46 identities preserved',len(base['units'])==46 and {x['unit']for x in base['units']}=={x['unit']for x in retail['units']}==set(p['requiredBaselineUnitIds']))
    check('One rotating operating shop; service floors preserved',[x['unit']for x in retail['units']if x['rotating']]==['GW07'] and next(x for x in retail['units']if x['unit']=='GW10')['floorId']=='G'and next(x for x in retail['units']if x['unit']=='UW04')['floorId']=='U')
    check('Six fixed expansion leases',len(b['retailUnits'])==6 and all(x['tenantMode']=='fixed'for x in b['retailUnits'])and {x['unitId']for x in b['retailUnits']}==set(p['requiredExpansionUnitIds']))
    expected={'ground','upper'}|{x['id']for x in pk['floors']}|{x['id']for x in b['floors']}
    check('Nine exact public floors; original floor identities retained',len(expected)==9 and set(p['requiredPublicFloorIds'])==expected and {f for x in s['buildings']for f in x['floors']}==expected)
    check('B2/tower excluded from required public program',not any('B2'in x or'tower'in x for x in p['requiredPublicFloorIds']))
    for key in ['requiredBaselineUnitIds','requiredExpansionUnitIds','requiredPublicFloorIds','requiredPublicDoorOrOpeningIds','requiredConnectionIds','requiredEntertainmentIds']:
        check(key+' has no empty or repeated IDs',bool(p[key])and all(p[key])and len(p[key])==len(set(p[key])))
    all_doors={x['entry']['id']for x in base['units']}|{x['id']for x in source['commonPorts']}|{x['id']for x in b['doors']}
    all_doors|={f['opening']['id']for u in retail['units']for f in u['fixtures']if f.get('opening')}
    check('Every baseline/common/building/fitting entry remains required',all_doors<=set(p['requiredPublicDoorOrOpeningIds']))
    check('Vehicle thresholds, admission gates and both parking ramps are frozen',
          {x['id']for x in pk['ports']if x['role']=='two-way-vehicle-threshold'}<=set(p['requiredPublicDoorOrOpeningIds'])
          and {x['id']for x in p['requiredVehicleGates']}<=set(p['requiredPublicDoorOrOpeningIds'])
          and len(p['requiredVehicleGates'])==1 and set(p['requiredParkingRampIds'])=={x['id']for x in pk['ramps']})
    check('Capacity derived from enumerated records',len(pk['stalls'])==234 and len(s['surfaceStalls'])==8 and len(s['dropoffBays'])==2 and sum(x['kind']=='accessible'for x in pk['stalls'])==12)
    # Cross-building path graph starts at the garage ground lobby. Intersections must actually coincide.
    paths=[x for x in s['paths']if x['role'].startswith('pedestrian')]
    graph={x['id']:set()for x in paths}
    for i,a in enumerate(paths):
        for other in paths[i+1:]:
            if touching(a,other):graph[a['id']].add(other['id']);graph[other['id']].add(a['id'])
    start='sd-plaza-bonita/site/parking-main-entry';seen={start};q=collections.deque([start])
    while q:
        for n in graph[q.popleft()]-seen:seen.add(n);q.append(n)
    check('Every exterior public walking route joins garage-to-mall network',seen==set(graph),sorted(set(graph)-seen))
    missing=[]
    for port in b['ports']:
        if port['role']!='public-arrival':continue
        if not any(any(distance(port['point'],x,y)<.02 for x,y in zip(a['points'],a['points'][1:]))for a in paths if a['id']in seen):missing.append(port['id'])
    check('All9 added-building public arrival ports meet exterior routes',not missing,missing)
    bridge=next(x for x in s['paths']if x['role']=='upper-pedestrian')
    check('Upper bridge joins exact garage level/port',math.dist(bridge['points'][0],[64,5.5,0])<1e-6 and math.dist(bridge['points'][-1],[6,5.5,62.5])<1e-6 and bridge['throat']['width']==2.4)
    # Rectangular floor footprints cannot overlap one another. Bridges are separate declared links.
    overlaps=[]
    for i,a in enumerate(s['buildings']):
        for z in s['buildings'][i+1:]:
            x=a['rect'];y=z['rect']
            if min(x[2],y[2])>max(x[0],y[0])and min(x[3],y[3])>max(x[1],y[1]):overlaps.append([a['id'],z['id']])
    check('Five building footprints are separate',not overlaps,overlaps)
    check('West pedestrian entrance uses measured road height',abs(next(x for x in paths if x['id'].endswith('west-road-footway'))['points'][0][1]+.8281723780770625)<1e-5)
    check('Source origin/world identity retained',source['placement']['object']['id']=='south-bay-plaza-bonita-mall'and source['placement']['sourceOriginIsPlacementOrigin']and not source['placement']['boundsCenteringOffsetApplied'])
    check('No authored plan grants native/staging acceptance',p['deliveryConditions']['nativePass']is False and p['deliveryConditions']['stagingPass']is False and p['deliveryConditions']['centerAccepted']is False)
    return {'evidenceType':'offline coordinated authoring-plan contract','nativeAccepted':False,'sourceRevision':source['binding'],'checks':checks,'passed':sum(x['pass']for x in checks),'failed':sum(not x['pass']for x in checks),'allPass':all(x['pass']for x in checks)}


def main():
    ap=argparse.ArgumentParser();ap.add_argument('--output',type=Path);a=ap.parse_args();r=validate()
    if a.output:a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(r,indent=2)+'\n')
    print(json.dumps({'passed':r['passed'],'failed':r['failed'],'failures':[x for x in r['checks']if not x['pass']]}))
    raise SystemExit(0 if r['allPass']else 1)


if __name__=='__main__':main()

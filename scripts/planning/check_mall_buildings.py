#!/usr/bin/env python3
"""Validate the checked-in main-mall building plan without regenerating it.

Uses only the Python standard library and public metadata. Exact rectangular
route coverage, door aperture fit, room/fixture geometry, frozen program counts
and source catalog hashes are checked. This is not native gameplay acceptance.
Use --self-test to run small negative controls against copies of the plan.
"""
from __future__ import annotations

import argparse
import collections
import copy
import hashlib
import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_PLAN = ROOT / 'docs/world-builder/mall-main-plan/buildings.json'


def rnd(value):
    if isinstance(value, (list, tuple)):
        return [rnd(item) for item in value]
    return round(value, 6) if isinstance(value, float) else value


def validate(plan, verify_inputs=True):
    def overlaps(a,b,eps=1e-8):
        return min(a[2],b[2])-max(a[0],b[0])>eps and min(a[3],b[3])-max(a[1],b[1])>eps

    def contained(a,b,tol=1e-6):
        return a[0]>=b[0]-tol and a[1]>=b[1]-tol and a[2]<=b[2]+tol and a[3]<=b[3]+tol

    checks=[];errors=[]
    def check(name,okay,detail):
        checks.append(dict(name=name,result='pass' if okay else 'fail',detail=detail))
        if not okay: errors.append((name,detail))

    all_ids=[o['id'] for typ in ['buildings','floors','spaces','doors','paths','fixtures','ports','connections','activities','retailUnits'] for o in plan[typ]]
    duplicates=[i for i,n in collections.Counter(all_ids).items() if n>1]
    check('stable-id-uniqueness',not duplicates,dict(records=len(all_ids),duplicates=duplicates))

    bad=[]; peer_pairs=0
    for i,s in enumerate(plan['spaces']):
        floor_info=next(f for f in plan['floors'] if f['id']==s['floorId'])
        poly=floor_info['outline'];bound=[min(p[0] for p in poly),min(p[1] for p in poly),max(p[0] for p in poly),max(p[1] for p in poly)]
        if not contained(s['rect'],bound): bad.append([s['id'],'outside-floor'])
        for other in plan['spaces'][i+1:]:
            if other['floorId']==s['floorId']:
                peer_pairs+=1
                if overlaps(s['rect'],other['rect']):bad.append([s['id'],other['id']])
    check('peer-room-nonoverlap-and-floor-containment',not bad,dict(peerPairs=peer_pairs,failures=bad))

    bad=[]
    for fixture_item in plan['fixtures']:
        s=next(s for s in plan['spaces'] if s['id']==fixture_item['spaceId'])
        if not contained(fixture_item['rect'],s['rect']):bad.append(fixture_item['id'])
    check('fixture-containment',not bad,dict(fixtures=len(plan['fixtures']),outside=bad))

    bad=[]
    for i,f in enumerate(plan['fixtures']):
        if f.get('overhead') or f.get('routeSupporting'):continue
        for g in plan['fixtures'][i+1:]:
            if f['spaceId']!=g['spaceId'] or g.get('overhead') or g.get('routeSupporting'):continue
            if overlaps(f['rect'],g['rect']):bad.append([f['id'],g['id']])
    check('floor-fixture-nonoverlap',not bad,dict(failures=bad))

    # Square-ended axis-aligned route envelopes. Junction regions may overlap one another.
    bad=[];segments=0
    for p in plan['paths']:
        for a,b in zip(p['points'],p['points'][1:]):
            if abs(a[0]-b[0])>1e-6 and abs(a[2]-b[2])>1e-6:
                bad.append([p['id'],'non-axis-aligned']);continue
            half=p['width']/2
            if abs(a[0]-b[0])<1e-6: pr=[a[0]-half,min(a[2],b[2]),a[0]+half,max(a[2],b[2])]
            else: pr=[min(a[0],b[0]),a[2]-half,max(a[0],b[0]),a[2]+half]
            segments+=1
            for f in plan['fixtures']:
                if f['floorId']!=p['floorId'] or f.get('overhead') or f.get('routeSupporting'):continue
                if overlaps(pr,f['rect']):bad.append([p['id'],f['id']])
    check('reserved-route-envelope-fixture-clearance',not bad,dict(routeSegments=segments,failures=bad))

    # Prove each complete rectangular route segment is covered by authored clear
    # space or a declared door aperture. This checks every cell of an exact planar
    # rectangle arrangement, rather than inferring geometry from the room graph.
    coverage=collections.defaultdict(list)
    for s in plan['spaces']:coverage[s['floorId']].append(s['rect'])
    for d in plan['doors']:
        x,_,z=d['point'];h=d['width']/2
        coverage[d['floorId']].append([x-.401,z-h,x+.401,z+h] if d['wallNormalAxis']=='x' else [x-h,z-.401,x+h,z+.401])
    bad=[];cells=0
    for p in plan['paths']:
        for a,b in zip(p['points'],p['points'][1:]):
            h=p['width']/2
            pr=[a[0]-h,min(a[2],b[2]),a[0]+h,max(a[2],b[2])] if abs(a[0]-b[0])<1e-6 else [min(a[0],b[0]),a[2]-h,max(a[0],b[0]),a[2]+h]
            relevant=[r for r in coverage[p['floorId']] if overlaps(pr,r)]
            xs=sorted(set([pr[0],pr[2]]+[v for r in relevant for v in [r[0],r[2]] if pr[0]<v<pr[2]]))
            zs=sorted(set([pr[1],pr[3]]+[v for r in relevant for v in [r[1],r[3]] if pr[1]<v<pr[3]]))
            for x0,x1 in zip(xs,xs[1:]):
                for z0,z1 in zip(zs,zs[1:]):
                    if x1-x0<1e-7 or z1-z0<1e-7:continue
                    cells+=1;xx=(x0+x1)/2;zz=(z0+z1)/2
                    if not any(r[0]-1e-8<=xx<=r[2]+1e-8 and r[1]-1e-8<=zz<=r[3]+1e-8 for r in relevant):
                        bad.append([p['id'],rnd([x0,z0,x1,z1])])
    check('reserved-route-floor-and-opening-continuity',not bad,dict(exactArrangementCells=cells,failures=bad,
          qualification='Planar route ribbons fit declared open apertures and clear floor zones. Moving door leaves, stairs/lifts and native capsules remain untested.'))

    space_by_id={s['id']:s for s in plan['spaces']};port_by_id={p['id']:p for p in plan['ports']}
    bad=[]
    for d in plan['doors']:
        for sid in d['connects']:
            if sid in port_by_id:continue
            if sid not in space_by_id:bad.append([d['id'],'unknown-space',sid]);continue
            s=space_by_id[sid];r=s['rect'];x,_,z=d['point'];half=d['width']/2
            if d['wallNormalAxis']=='x':
                aligned=min(abs(x-r[0]),abs(x-r[2]))<=.401
                fits=z-half>=r[1]-1e-6 and z+half<=r[3]+1e-6
            else:
                aligned=min(abs(z-r[1]),abs(z-r[3]))<=.401
                fits=x-half>=r[0]-1e-6 and x+half<=r[2]+1e-6
            if not aligned or not fits:bad.append([d['id'],sid,dict(aligned=aligned,fitsWidth=fits)])
    check('door-shared-boundary-and-clear-width',not bad,dict(doors=len(plan['doors']),failures=bad))

    graph=collections.defaultdict(set)
    for d in plan['doors']:
        a,b=d['connects'];graph[a].add(b);graph[b].add(a)
    for c in plan['connections']:
        a,b=c['fromSpace'],c['toSpace'];graph[a].add(b);graph[b].add(a)
    seen=set();queue=collections.deque(p['id'] for p in plan['ports'] if p['role']=='public-arrival')
    while queue:
        node=queue.popleft()
        if node in seen:continue
        seen.add(node);queue.extend(graph[node]-seen)
    required=[s['id'] for s in plan['spaces'] if s['occupancy']=='public']
    missing=[n for n in required if n not in seen]
    check('public-space-door-and-vertical-connection-graph',not missing,dict(publicSpaces=len(required),unreachable=missing,
        qualification='Graph plus clear reserved route envelopes, not native navigation mesh/capsule or building-code proof. Site-to-port links are supplied by the coordinated site plan.'))

    counts=collections.Counter(f['kind'] for f in plan['fixtures'])
    seat_total=sum(f.get('seatCount',0) for f in plan['fixtures'] if f['kind']=='cinema-seat-bank')
    check('frozen-program-counts',counts['bowling-lane']==8 and counts['arcade-upright']==12 and counts['arcade-racer']==4 and counts['arcade-cooperative']==4 and counts['cinema-screen']==4 and seat_total==544 and counts['mobility-place']==8 and len(plan['retailUnits'])==6,
          dict(bowling=counts['bowling-lane'],arcade=counts['arcade-upright']+counts['arcade-racer']+counts['arcade-cooperative'],screens=counts['cinema-screen'],cinemaFixedSeats=seat_total,mobilityPlaces=counts['mobility-place'],retailUnits=len(plan['retailUnits'])))
    lanes=[f for f in plan['fixtures'] if f['kind']=='bowling-lane']
    hall=space_by_id[lanes[0]['spaceId']]['rect']
    lane_bounds=[min(f['rect'][0] for f in lanes),min(f['rect'][1] for f in lanes),max(f['rect'][2] for f in lanes),max(f['rect'][3] for f in lanes)]
    equipment_width=lane_bounds[2]-lane_bounds[0]
    equipment_length=lane_bounds[3]-lane_bounds[1]
    side_clear=min(lane_bounds[0]-hall[0],hall[2]-lane_bounds[2])
    fits=abs(equipment_width-13.621)<2e-6 and abs(equipment_length-25.530)<2e-6 and side_clear>=2.4
    fits=fits and all(abs((f['rect'][3]-f['rect'][1])-25.530)<2e-6 for f in lanes)
    check('bowling-manufacturer-bounding-fit',fits,
          dict(laneEnvelopeM=[round(equipment_width,6),round(equipment_length,6)],hallClearM=[hall[2]-hall[0],hall[3]-hall[1]],
               laneEquipmentSideClearM=round(side_clear,4),dedicatedSideAisleM=2.4,
               rearServiceClearM=round(lane_bounds[1]-hall[1],6),spectatorAndReturnZoneM=round(hall[3]-lane_bounds[3],6),source='qubicaamf-facility-guide'))

    outlines=[]
    for b in plan['buildings']:
        pp=b['outline'];outlines.append((b['id'],[min(p[0] for p in pp),min(p[1] for p in pp),max(p[0] for p in pp),max(p[1] for p in pp)]))
    bad=[]
    for i,(bid,rrr) in enumerate(outlines):
        if not contained(rrr,[-140,-170,140,190]):bad.append([bid,'outside-original-site'])
        for label,obs in [('retained-main-core',[-24,-72,24,72]),('reserved-garage',[64,-48,128,48])]+outlines[i+1:]:
            if overlaps(rrr,obs):bad.append([bid,label])
    check('coordinated-footprint-clearance',not bad,dict(siteRect=[-140,-170,140,190],coreRect=[-24,-72,24,72],garageRect=[64,-48,128,48],failures=bad,
        qualification='Source site props and exact current world connections require separate relocation/collision audit; this compares frozen design envelopes.'))


    bad=[]
    def finite(value, path='plan'):
        if isinstance(value,float) and not math.isfinite(value):bad.append(path)
        elif isinstance(value,dict):
            for key,item in value.items():finite(item,path+'.'+str(key))
        elif isinstance(value,list):
            for index,item in enumerate(value):finite(item,path+f'[{index}]')
    finite(plan)
    check('finite-coordinates-and-dimensions',not bad,dict(failures=bad))

    bad=[]
    by_floor={f['id']:f for f in plan['floors']}
    for d in plan['doors']:
        if abs(d['point'][1]-by_floor[d['floorId']]['y'])>1e-6:bad.append([d['id'],'wrong-floor-Y'])
        for sid in d['connects']:
            if sid in space_by_id and space_by_id[sid]['floorId']!=d['floorId']:bad.append([d['id'],'cross-floor-door'])
    check('door-floor-binding',not bad,dict(failures=bad))

    bad=[]
    cinemas=[s for s in plan['spaces'] if s['role']=='cinema-auditorium']
    for cinema in cinemas:
        groups=[f for f in plan['fixtures'] if f['spaceId']==cinema['id'] and f['kind']=='cinema-seat-bank']
        mobility=[f for f in plan['fixtures'] if f['spaceId']==cinema['id'] and f['kind']=='mobility-place']
        if len(groups)!=20 or sum(f.get('seatCount',0) for f in groups)!=136 or len(mobility)!=2:
            bad.append([cinema['id'],'seat-bank-program'])
        for f in groups:
            centers=f.get('instanceCenters',[])
            if len(centers)!=f.get('seatCount') or f.get('instanceCount')!=f.get('seatCount'):
                bad.append([f['id'],'instance-count'])
            for x,y,z in centers:
                if not contained([x,z,x,z],f['rect']) or abs(y-f['baseY'])>1e-6:bad.append([f['id'],'seat-center-outside-envelope-or-tier'])
    if len(cinemas)!=4:bad.append(['cinema-count'])
    check('per-cinema-seat-instance-and-tier-binding',not bad,dict(cinemas=len(cinemas),failures=bad))

    bad=[]
    for kind in ['stair','lift']:
        physical=collections.defaultdict(list)
        for f in plan['fixtures']:
            if f['kind']==kind:physical[f.get('sharedPhysicalInstanceId')].append(f)
        if len(physical)!=2 or None in physical:bad.append([kind,'physical-instance-count'])
        for pid,overlays in physical.items():
            if len(overlays)!=2 or len({o['floorId'] for o in overlays})!=2:bad.append([pid,'floor-overlays'])
            elif overlays[0]['rect']!=overlays[1]['rect'] or overlays[0]['baseY']!=overlays[1]['baseY']:bad.append([pid,'misaligned-overlays'])
    check('shared-core-physical-instance-binding',not bad,dict(failures=bad))

    bad=[]
    for fixture in plan['fixtures']:
        r=fixture['rect']
        if fixture['kind']=='stair':
            rise=fixture['flights']*fixture['risersPerFlight']*fixture['riserM']
            needed_length=fixture['treadsPerFlight']*fixture['treadM']+fixture['midLandingDepthM']
            needed_width=2*fixture['clearFlightWidthM']+.2
            if abs(rise-5.5)>1e-6 or r[3]-r[1]<needed_length-1e-6 or r[2]-r[0]<needed_width-1e-6:
                bad.append([fixture['id'],'stair-rise-or-footprint'])
        elif fixture['kind']=='lift':
            if fixture['levelStops']!=[0,5.5] or fixture['cabClearM'][0]>r[2]-r[0] or fixture['cabClearM'][1]>r[3]-r[1]:
                bad.append([fixture['id'],'lift-stop-or-cab-envelope'])
    for connection in plan['connections']:
        if abs(connection['toPoint'][1]-connection['fromPoint'][1]-connection['verticalRise'])>1e-6:
            bad.append([connection['id'],'vertical-rise-binding'])
    check('core-rise-flight-and-cab-dimensions',not bad,dict(failures=bad))

    expected_units={'NC01','NC02','NC03','SC01','SC02','SC03'}
    units=plan['retailUnits']
    okay={u['unitId'] for u in units}==expected_units and all(u.get('tenantMode')=='fixed' and u.get('required') is True for u in units)
    check('fixed-expansion-unit-identities',okay,dict(unitIds=[u['unitId'] for u in units]))

    if verify_inputs:
        bad=[];catalogs={}
        for candidate in plan['assetCandidates']:
            path=ROOT/candidate['catalog']
            if path not in catalogs:
                raw=path.read_bytes();catalogs[path]=(hashlib.sha256(raw).hexdigest(),{a['id']:a for a in json.loads(raw)['assets']})
            actual_hash,assets=catalogs[path]
            if candidate['catalogSha256']!=actual_hash:bad.append([candidate['id'],'catalog-digest-changed'])
            asset=assets.get(candidate['id'])
            if asset is None:bad.append([candidate['id'],'missing-catalog-asset']);continue
            for field,source_field in [('measuredSize','size'),('bounds','bounds'),('lods','lods')]:
                if candidate[field]!=asset[source_field]:bad.append([candidate['id'],field+'-changed'])
        check('catalog-provenance-binding',not bad,dict(catalogs=len(catalogs),failures=bad))

    return dict(passed=not errors,failureCount=len(errors),failures=[dict(check=name,detail=detail) for name,detail in errors],
                checks=checks,metrics=dict(recordCounts={key:len(plan[key]) for key in ['buildings','floors','spaces','doors','paths','fixtures','ports','connections','activities','retailUnits']},
                                          publicSpaces=len(required),reservedRouteSegments=segments,exactRouteCoverageCells=cells))


def negative_controls(plan):
    mutations={}
    candidate=copy.deepcopy(plan)
    next(f for f in candidate['fixtures'] if f['id'].endswith('/ENT/G/check-in'))['rect']=[-85,20,-83,22]
    mutations['fixture-blocks-arrival-route']=candidate
    candidate=copy.deepcopy(plan)
    next(d for d in candidate['doors'] if d['id'].endswith('/ENT/G/karaoke-01/entry'))['width']=.6
    mutations['door-narrower-than-reserved-route']=candidate
    candidate=copy.deepcopy(plan);candidate['connections']=[]
    mutations['upper-floor-disconnected']=candidate
    candidate=copy.deepcopy(plan);candidate['spaces'][1]['rect']=candidate['spaces'][0]['rect']
    mutations['overlapping-peer-rooms']=candidate
    candidate=copy.deepcopy(plan)
    next(f for f in candidate['fixtures'] if f['kind']=='cinema-seat-bank')['instanceCenters'].pop()
    mutations['missing-seat-instance']=candidate
    return {name:not validate(candidate,False)['passed'] for name,candidate in mutations.items()}


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--plan',type=Path,default=DEFAULT_PLAN)
    parser.add_argument('--output',type=Path)
    parser.add_argument('--self-test',action='store_true')
    args=parser.parse_args();raw=args.plan.read_bytes();plan=json.loads(raw)
    result=validate(plan)
    receipt=dict(schemaVersion=1,label='offline authored-plan geometry and route-graph test',
                 planSha256=hashlib.sha256(raw).hexdigest(),sourceRevision=plan.get('basedOnMain'),
                 validatorSha256=hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
                 nativeAcceptance=False,stagingAcceptance=False,buildingCodeComplianceClaim=False,**result)
    if args.self_test:
        receipt['negativeControls']=negative_controls(plan)
        receipt['passed']=receipt['passed'] and all(receipt['negativeControls'].values())
    if args.output:
        args.output.parent.mkdir(parents=True,exist_ok=True)
        args.output.write_text(json.dumps(receipt,indent=2)+'\n')
    print(json.dumps(receipt,indent=2))
    return 0 if receipt['passed'] else 1


if __name__=='__main__':
    sys.exit(main())

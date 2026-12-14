#!/usr/bin/env python3
"""Check the main-mall parking authoring plan, without claiming engine acceptance.

No mesh payload or third-party Python dependency is required. The deliberately
separate checks cover authored dimensions, occupied footprints, turn-pad swept
envelopes, continuous ramp profiles and stacked-ramp roof/belly clearances.
Use --self-test for four negative controls against changed authored geometry.
"""
from __future__ import annotations

import argparse
import copy
import hashlib
import json
import math
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_PLAN = ROOT / 'docs/world-builder/mall-main-plan/parking.json'
EPS = 1e-6


def overlap(a, b):
    return a[0] < b[2]-EPS and a[2] > b[0]+EPS and a[1] < b[3]-EPS and a[3] > b[1]+EPS


def contains(r, p, margin=0):
    return r[0]+margin-EPS <= p[0] <= r[2]-margin+EPS and r[1]+margin-EPS <= p[1] <= r[3]-margin+EPS


def height(ramp, z):
    """Exact continuous authored profile, extended flat across end landings."""
    s=z-ramp['rect'][1]
    run=ramp['run']; transition=ramp['transitionRun']; rise=ramp['rise']
    g=rise/(run-transition)
    if s<=0: h=0
    elif s>=run: h=rise
    elif s<transition: h=g*s*s/(2*transition)
    elif s<=run-transition: h=g*(s-transition/2)
    else: h=rise-g*(run-s)**2/(2*transition)
    return ramp['fromPoint'][1]+h


def slope(ramp, z):
    s=z-ramp['rect'][1]; run=ramp['run']; t=ramp['transitionRun']
    g=ramp['rise']/(run-t)
    return max(0,min(1,s/t,(run-s)/t))*g


def car_polygon(sample, length, width, wheelbase, rear_overhang=None):
    x,_,z,dx,dz=sample
    back=rear_overhang if rear_overhang is not None else (length-wheelbase)/2
    front=length-back
    return [(x+dx*s+dz*t,z+dz*s-dx*t)
            for s,t in [(-back,-width/2),(front,-width/2),(front,width/2),(-back,width/2)]]


def polygon_points(poly, step=.15):
    """Sample all swept-rectangle edges, not only its centre or four corners."""
    for a,b in zip(poly,poly[1:]+poly[:1]):
        n=max(1,math.ceil(math.dist(a,b)/step))
        for i in range(n+1):
            yield (a[0]+(b[0]-a[0])*i/n,a[1]+(b[1]-a[1])*i/n)


def polygon_hits_rect(poly, rect):
    other=[(rect[0],rect[1]),(rect[2],rect[1]),(rect[2],rect[3]),(rect[0],rect[3])]
    for shape in [poly,other]:
        for a,b in zip(shape,shape[1:]+shape[:1]):
            axis=(-(b[1]-a[1]),b[0]-a[0])
            p=[q[0]*axis[0]+q[1]*axis[1] for q in poly]
            r=[q[0]*axis[0]+q[1]*axis[1] for q in other]
            if max(p)<=min(r)+EPS or max(r)<=min(p)+EPS:
                return False
    return True


def all_ids(value):
    if isinstance(value,dict):
        if 'id' in value: yield value['id']
        for v in value.values(): yield from all_ids(v)
    elif isinstance(value,list):
        for v in value: yield from all_ids(v)


def validate(plan, verify_inputs=True, detailed=True):
    failures=[]; metrics={}; counts=Counter()
    def check(ok, message):
        counts['assertions']+=1
        if not ok: failures.append(message)
    def finite(value):
        if isinstance(value,float): check(math.isfinite(value),'Nonfinite coordinate or dimension')
        elif isinstance(value,dict):
            for v in value.values(): finite(v)
        elif isinstance(value,list):
            for v in value: finite(v)
    finite(plan)
    ids=list(all_ids(plan)); check(len(ids)==len(set(ids)),'Stable IDs must be globally unique')
    check(plan['requiredFloorIds']==['PK-B1','PK-G','PK-U1'],'Required floor program changed')
    floors={f['id']:f for f in plan['floors']}
    for fid,y in [('PK-B1',-3.2),('PK-G',0),('PK-U1',5.5)]:
        check(fid in floors and abs(floors[fid]['y']-y)<EPS,f'{fid} must preserve required elevation {y}')
    check(not any(f['required'] for f in plan['optionalFloors']),'B2 must stay optional')
    if verify_inputs:
        for source in plan['inputs']:
            actual=hashlib.sha256((ROOT/source['path']).read_bytes()).hexdigest()
            check(actual==source['sha256'],'Source changed: '+source['path'])
    footprint=plan['footprint']; stalls=plan['stalls']; cols=plan['columns']; cores=plan['cores']
    for f in floors.values():
        fs=[s for s in stalls if s['floorId']==f['id']]
        check(len(fs)==f['parkingCapacity'],f"{f['id']} declared stall count differs")
        check(sum(s['kind']=='accessible' for s in fs)==f['accessibleCapacity'],f"{f['id']} accessible count differs")
        for i,s in enumerate(fs):
            r=s['rect']
            check(contains(footprint,r[:2]) and contains(footprint,r[2:]),s['id']+' outside footprint')
            check(abs(r[2]-r[0]-s['depth'])<EPS and abs(r[3]-r[1]-s['width'])<EPS,s['id']+' dimension mismatch')
            check(s['depth']>=plan['vehicleAdmission']['maximumLength']+.299999,s['id']+' insufficient longitudinal stall allowance')
            check(s['width']>=plan['vehicleAdmission']['maximumWidth']+.499999,s['id']+' insufficient lateral stall allowance')
            for other in fs[i+1:]: check(not overlap(r,other['rect']),s['id']+' overlaps '+other['id'])
            for obstacle in [c for c in cols if c['floorId']==f['id']]+cores:
                check(not overlap(r,obstacle['rect']),s['id']+' overlaps '+obstacle['id'])
            for o in f['openings']: check(not overlap(r,o['rect']),s['id']+' intrudes into '+o['id'])
            if s['kind']=='accessible':
                ar=s['accessAisleRect']
                check(abs(ar[3]-ar[1]-1.8)<EPS,s['id']+' access aisle width')
                check(not overlap(r,ar),s['id']+' access aisle overlaps its bay')
                for other in fs: check(not overlap(ar,other['rect']),s['id']+' access aisle occupied by '+other['id'])
        check(any(o['rect']==[112,-32,124,32] for o in f['openings']),f['id']+' lacks entire ramp slab opening')
    check(plan['capacity']['total']==len(stalls)==234,'Required capacity must derive from234 explicit bays')
    metrics['capacity']={f:sum(s['floorId']==f for s in stalls) for f in floors}
    metrics['accessibleStalls']=sum(s['kind']=='accessible' for s in stalls)

    # Every protected/public walk is checked against fixed bay and column envelopes.
    # Door endpoints intentionally enter their own lobby/cabin landings.
    for path in plan['paths']:
        if not path['role'].startswith('pedestrian'): continue
        half=path['width']/2
        for a,b in zip(path['points'],path['points'][1:]):
            n=max(1,math.ceil(math.hypot(b[0]-a[0],b[2]-a[2])/.2))
            for i in range(n+1):
                x=a[0]+(b[0]-a[0])*i/n;z=a[2]+(b[2]-a[2])*i/n
                pr=[x-half,z-half,x+half,z+half]
                for ob in [s for s in stalls if s['floorId']==path['floorId']]+[c for c in cols if c['floorId']==path['floorId']]:
                    if overlap(pr,ob['rect']):
                        check(False,path['id']+' pedestrian clear width obstructed by '+ob['id']);break
    metrics['pedestrianRouteCount']=len(plan['paths'])

    # Landings, turning pads and aisles are tested with the full authored body
    # envelope. Collision rectangles are not conflated with visual dimensions.
    vehicle=plan['vehicleAdmission']; pose_count=0; min_radius=999
    for route in plan['vehicleRoutes']:
        floor=floors[route['floorId']]
        drive=list(floor['drivableRects'])
        if route.get('rampLandingEnd'): drive.append([112.5,-32.4,123.5,32.4])
        if route.get('externalApronPort'): drive.append([110,47.5,128,60])
        obstacles=[c for c in cols if c['floorId']==route['floorId']]+cores+[s for s in stalls if s['floorId']==route['floorId']]
        check(route['minimumRadius']>=vehicle['minimumRearAxleTurnRadius'],route['id']+' turn radius too tight')
        min_radius=min(min_radius,route['minimumRadius'])
        for sample in route['samples']:
            pose_count+=1
            check(abs(sample[3]**2+sample[4]**2-1)<1e-5,route['id']+' invalid heading')
            poly=car_polygon(sample,vehicle['maximumLength'],vehicle['maximumWidth'],vehicle['maximumWheelbase'],vehicle['rearOverhang'])
            outside=next((p for p in polygon_points(poly) if not any(contains(r,p) for r in drive)),None)
            if outside:
                check(False,route['id']+f' swept body leaves drivable surfaces at {tuple(round(v,3) for v in outside)}');break
            hit=next((ob for ob in obstacles if polygon_hits_rect(poly,ob['rect'])),None)
            if hit:
                check(False,route['id']+' swept body intersects '+hit['id']);break
    metrics['vehicleSweptRouteCount']=len(plan['vehicleRoutes'])
    metrics['vehicleSweptPoses']=pose_count
    metrics['minimumAuthoredTurnRadius']=min_radius
    metrics['sweptVehicleEnvelope']={'length':vehicle['maximumLength'],'width':vehicle['maximumWidth'],'wheelbase':vehicle['maximumWheelbase'],'rearOverhang':vehicle['rearOverhang']}

    ramps={r['id']:r for r in plan['ramps']}
    lower=ramps['PK-RAMP-B1-G'];upper=ramps['PK-RAMP-G-U1']
    for r in ramps.values():
        check(abs(r['fromPoint'][1]-floors[r['fromFloorId']]['y'])<EPS,r['id']+' starts at wrong floor')
        check(abs(r['toPoint'][1]-floors[r['toFloorId']]['y'])<EPS,r['id']+' ends at wrong floor')
        check(abs(r['rise']-(r['toPoint'][1]-r['fromPoint'][1]))<EPS,r['id']+' rise differs from endpoints')
        check(abs(r['run']-(r['rect'][3]-r['rect'][1]))<EPS,r['id']+' run differs from footprint')
        check(r['run']>2*r['transitionRun'],r['id']+' transitions consume constant grade')
        check(abs(r['maximumGrade']-r['rise']/(r['run']-r['transitionRun']))<EPS,r['id']+' grade integral differs from rise')
        check(r['maximumGrade']<=.12,r['id']+' exceeds authored12% grade ceiling')
        check(abs(slope(r,-32))<EPS and abs(slope(r,32))<EPS,r['id']+' nonflat endpoint')
        check(r['endLandingLength']>=10,r['id']+' end landing too short')
        for x,y,z in r['points']: check(abs(y-height(r,z))<1e-5,r['id']+' displayed section differs from exact profile')
    gap=min(height(upper,-32+i*.1)-height(lower,-32+i*.1)-upper['structuralThickness']-upper['serviceReserve'] for i in range(641))
    check(gap>=plan['designRules']['minimumRequiredHeadroom']-EPS,'Stacked ramps have insufficient clear headroom')
    check(abs(gap-plan['section']['minimumVerticalClearGap'])<EPS,'Section minimum headroom differs from ramp calculation')
    check(any(b['id']=='PK-U1-SOUTH-VOID-CAP' for b in plan['barriers']),'Upper south wrong-level end cap missing')
    check(any(b['id']=='PK-B1-NORTH-VOID-CAP' for b in plan['barriers']),'Basement north wrong-level end cap missing')

    # Quasi-static axle-supported body through both directions of each profile.
    # This catches crest high-centering, sag overhang contact and roof strikes.
    # Suspension dynamics, tyre compression and mesh/collider fidelity stay native gates.
    w=vehicle['maximumWheelbase'];rear=vehicle['rearOverhang']
    belly=vehicle['minimumStaticBellyClearance'];roof=vehicle['maximumHeight']
    min_belly=999;min_roof=999;profile_poses=0
    for r in ramps.values():
        for direction in [-1,1]:
            for k in range(801):
                z=-40+k*.1;rear_y=height(r,z);front_y=height(r,z+direction*w)
                pitch=math.atan2(front_y-rear_y,w);c=math.cos(pitch);s=math.sin(pitch)
                profile_poses+=1
                for j in range(52):
                    along=-rear+vehicle['maximumLength']*j/51
                    for vertical in [belly,roof]:
                        zz=z+direction*(along*c-vertical*s)
                        yy=rear_y+along*s+vertical*c
                        if vertical==belly: min_belly=min(min_belly,yy-height(r,zz))
                        elif r['id']==lower['id']:
                            underside=height(upper,zz)-upper['structuralThickness']-upper['serviceReserve']
                            min_roof=min(min_roof,underside-yy)
    check(min_belly>=.02,'Quasi-static body has less than20mm geometric belly reserve')
    check(min_roof>=.25,'Quasi-static body has less than250mm roof reserve')
    metrics['rampMaximumGradePercent']={k:round(100*r['maximumGrade'],6) for k,r in ramps.items()}
    metrics['minimumStackedClearHeadroom']=round(gap,6)
    metrics['minimumQuasistaticBellyGap']=round(min_belly,6)
    metrics['minimumQuasistaticRoofGap']=round(min_roof,6)
    metrics['rampProfilePoses']=profile_poses
    metrics['geometrySampling']={'sweptPolygonEdgeStepMaximum':.15,'rampStationStep':.1,'bodyLongitudinalSamples':52,'turnArcSamplesPerArc':91}
    for core in cores:
        stairs=[core[k] for k in ('mainStair','stair') if k in core]
        for stair in stairs:
            r=stair['rect'];needed=max(f['horizontalRunPerFlight'] for f in stair['flights'])+2*stair['landingDepth']
            check(r[3]-r[1]>=needed-EPS,stair['id']+' insufficient flight and landing length')
            check(r[2]-r[0]>=2*stair['clearFlightWidth']+.2,stair['id']+' insufficient two-flight width')
            for flight in stair['flights']:
                rise=floors[flight['to']]['y']-floors[flight['from']]['y']
                check(abs(flight['risers']*flight['riserHeight']-rise)<EPS,flight['id']+' riser total differs from floor rise')
    return {'passed':not failures,'failureCount':len(failures),'failures':failures[:60],'checks':dict(counts),'metrics':metrics}


def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--plan',type=Path,default=DEFAULT_PLAN)
    ap.add_argument('--output',type=Path)
    ap.add_argument('--self-test',action='store_true')
    args=ap.parse_args();raw=args.plan.read_bytes();plan=json.loads(raw)
    result=validate(plan)
    receipt={'schemaVersion':1,'label':'offline authored-plan geometry check','planSha256':hashlib.sha256(raw).hexdigest(),'sourceBinding':plan['sourceBinding'],'nativeAcceptance':False,'stagingAcceptance':False,**result}
    if args.self_test:
        mutations={}
        p=copy.deepcopy(plan);p['columns'][0]['rect']=[78,-1,80,1];mutations['column-in-pedestrian-crossing']=p
        p=copy.deepcopy(plan);p['stalls'][1]['rect']=p['stalls'][0]['rect'];mutations['overlapping-stalls']=p
        p=copy.deepcopy(plan);p['ramps'][1]['toPoint'][1]=4;mutations['legacy-four-metre-upper-end']=p
        p=copy.deepcopy(plan);p['floors'][0]['openings']=p['floors'][0]['openings'][1:];mutations['missing-basement-ramp-opening']=p
        receipt['negativeControls']={name:not validate(p,False,False)['passed'] for name,p in mutations.items()}
        receipt['passed']=receipt['passed'] and all(receipt['negativeControls'].values())
    if args.output:
        args.output.parent.mkdir(parents=True,exist_ok=True);args.output.write_text(json.dumps(receipt,indent=2)+'\n')
    print(json.dumps(receipt,indent=2))
    return 0 if receipt['passed'] else 1


if __name__=='__main__': sys.exit(main())

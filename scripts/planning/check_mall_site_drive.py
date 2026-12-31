#!/usr/bin/env python3
"""Validate explicit mall-site fillets and body sweeps; never native acceptance."""
from __future__ import annotations

import argparse
import copy
import hashlib
import json
import math
import sys
from pathlib import Path

from check_mall_parking import car_polygon, polygon_hits_rect, polygon_points, contains

ROOT=Path(__file__).resolve().parents[2]
BASE=ROOT/'docs/world-builder/mall-main-plan'


def box(poly):
    return [min(p[0] for p in poly),min(p[1] for p in poly),max(p[0] for p in poly),max(p[1] for p in poly)]


def inside(poly,p):
    x,z=p;odd=False
    for a,b in zip(poly,poly[1:]+poly[:1]):
        dx=b[0]-a[0];dz=b[1]-a[1];den=dx*dx+dz*dz
        if den:
            t=max(0,min(1,((x-a[0])*dx+(z-a[1])*dz)/den))
            if math.hypot(x-a[0]-t*dx,z-a[1]-t*dz)<2e-5:return True
        if (a[1]>z)!=(b[1]>z):
            xx=a[0]+(z-a[1])*(b[0]-a[0])/(b[1]-a[1])
            if x<xx:odd=not odd
    return odd


def walk_rects(path):
    width=path['width']/2
    for a,b in zip(path['points'],path['points'][1:]):
        if min(a[1],b[1])>3:continue
        # Current ground pedestrian primitives are orthogonal.
        if abs(a[0]-b[0])<1e-5:
            yield [a[0]-width,min(a[2],b[2])-width,a[0]+width,max(a[2],b[2])+width]
        elif abs(a[2]-b[2])<1e-5:
            yield [min(a[0],b[0])-width,a[2]-width,max(a[0],b[0])+width,a[2]+width]
        else:raise ValueError('Unvalidated diagonal pedestrian segment '+path['id'])


def on_segment(p,seg):
    x,_,z,dx,dz=p
    if seg['kind']=='line':
        a,b=seg['from'],seg['to'];L=math.dist(a,b);hx=(b[0]-a[0])/L;hz=(b[1]-a[1])/L
        t=(x-a[0])*hx+(z-a[1])*hz
        return -2e-5<=t<=L+2e-5 and abs((x-a[0])*hz-(z-a[1])*hx)<2e-5 and dx*hx+dz*hz>.999999
    cx,cz=seg['center'];a,b=seg['startRadians'],seg['endRadians'];sg=1 if b>a else -1
    if abs(math.hypot(x-cx,z-cz)-seg['radius'])>2e-5:return False
    theta=math.atan2(z-cz,x-cx);travel=(sg*(theta-a))%(2*math.pi)
    if min(travel,2*math.pi-travel)<2e-5:travel=0
    return travel<=abs(b-a)+2e-5 and dx*(-sg*math.sin(theta))+dz*(sg*math.cos(theta))>.999999


def validate(d,verify_sources=True):
    failures=[];metrics={};assertions=0
    def check(ok,text):
        nonlocal assertions
        assertions+=1
        if not ok:failures.append(text)
    if verify_sources:
        for inp in d['sourceInputs']:
            check(hashlib.sha256((ROOT/inp['path']).read_bytes()).hexdigest()==inp['sha256'],'Source revision changed: '+inp['path'])
    paths={p['id']:p for p in d['paths']}
    routes={r['pathId']:r for r in d['vehicleRoutes'] if r.get('segments')}
    surfaces=[(s['outline'],box(s['outline']),s['id']) for s in d['surfaces']]
    # Exact approved interior threshold strip from the separately checked garage.
    surfaces.append(([[114,32.4],[126,32.4],[126,48],[114,48]],[114,32.4,126,48],'parking-portal-support'))
    # At either external tie the current regional street continues beyond the
    # rear-axle handoff. Final tyre/support and crossfall proof remains native.
    external_support=[[-183,-4,-175,4],[185,-4,193,4]]
    walks=[(p['id'],r) for p in d['pedestrianPaths'] for r in walk_rects(p)]
    crossings={c['pedestrianPathId']:c['rect'] for c in d['crossings']}
    parked={p['id']:p['clearStoppingEnvelope'] for p in d['dropoffBays']}
    allposes=0;minimum_turn=999;crossing_routes=set();body_failures=[];east_clearance=999
    for route in d['vehicleRoutes']:
        if route['modelId']=='centreline-reference-only':continue
        model=d['garageEnvelope'] if route['modelId']=='garage' else d['vehicleEnvelope']
        width=model.get('maximumWidth',model.get('width'));length=model.get('maximumLength',model.get('length'));wheelbase=model.get('maximumWheelbase',model.get('wheelbase'));rear=model['rearOverhang']
        minimum=model.get('minimumRearAxleTurnRadius',model.get('minimumPathRadius'))
        minimum_turn=min(minimum_turn,route['minimumRadius'])
        check(route['minimumRadius']>=minimum,route['id']+' inadequate turning radius')
        segments=route.get('segments',[])
        if segments:
            check(paths[route['pathId']]['points']==[p[:3] for p in route['samples']],route['id']+' visible route differs from swept route')
        last=None;last_heading=None
        for seg in segments:
            if seg['kind']=='line':
                a,b=seg['from'],seg['to'];L=math.dist(a,b);heading=[(b[0]-a[0])/L,(b[1]-a[1])/L];first=a;end=b;end_heading=heading
            else:
                r=seg['radius'];a,b=seg['startRadians'],seg['endRadians'];cx,cz=seg['center'];sign=1 if b>a else -1
                first=[cx+r*math.cos(a),cz+r*math.sin(a)];end=[cx+r*math.cos(b),cz+r*math.sin(b)]
                heading=[-sign*math.sin(a),sign*math.cos(a)];end_heading=[-sign*math.sin(b),sign*math.cos(b)]
                check(r>=minimum,route['id']+' analytic radius below vehicle requirement')
            if last is not None:
                check(math.dist(first,last)<2e-5,route['id']+' disconnected analytic segments')
                check(sum(x*y for x,y in zip(heading,last_heading))>.999999,route['id']+' unfilleted heading discontinuity')
            last=end;last_heading=end_heading
        for pose in route['samples']:
            allposes+=1
            check(abs(pose[3]**2+pose[4]**2-1)<3e-6,route['id']+' nonunit heading')
            if segments:check(any(on_segment(pose,seg) for seg in segments),route['id']+' sample differs from analytic fillet')
            poly=car_polygon(pose,length,width,wheelbase,rear)
            if 'east-enter-minus-z' in route['id']:
                east_clearance=min(east_clearance,min(p[0]-128 for p in poly))
            pb=box(poly)
            candidate=[s for s in surfaces if not (s[1][2]<pb[0] or s[1][0]>pb[2] or s[1][3]<pb[1] or s[1][1]>pb[3])]
            outside=None
            for p in polygon_points(poly,.25):
                if any(contains(r,p) for r in external_support):continue
                if not any(contains(bb,p) and inside(pl,p) for pl,bb,_ in candidate):outside=p;break
            if outside:
                check(False,route['id']+f' body leaves pavement at {[round(v,4) for v in outside]}');body_failures.append(route['id']);break
            hit=None
            for ob in d['buildingObstacles']:
                if not polygon_hits_rect(poly,ob['rect']):continue
                if ob['id']=='PK':
                    # Only the physical portal may enter the garage rectangle.
                    bad=next((p for p in polygon_points(poly,.2) if contains(ob['rect'],p) and not contains([114,32.4,126,48],p)),None)
                    if bad:hit=ob['id']
                else:hit=ob['id']
                if hit:break
            if hit:
                check(False,route['id']+' body strikes building '+hit);break
            for ob in d['landscapeObstacles']:
                if polygon_hits_rect(poly,ob['rect']):check(False,route['id']+' body enters landscape '+ob['id']);break
            for stall in d['surfaceStalls']:
                if polygon_hits_rect(poly,stall['rect']):check(False,route['id']+' circulation body enters occupied surface bay '+stall['id']);break
            other=route.get('stationaryOtherBayId')
            if other and polygon_hits_rect(poly,parked[other]):
                check(False,route['id']+' conflicts with independently occupied '+other);break
            for wid,wr in walks:
                if not polygon_hits_rect(poly,wr):continue
                crossing=crossings.get(wid)
                overlap=[max(wr[0],pb[0]),max(wr[1],pb[1]),min(wr[2],pb[2]),min(wr[3],pb[3])]
                if crossing and contains(crossing,overlap[:2]) and contains(crossing,overlap[2:]):
                    crossing_routes.add(route['id']);continue
                check(False,route['id']+' unprotected pedestrian conflict '+wid);break
    check(len(d['surfaceStalls'])==8,'Surface bay count must stay eight')
    for i,stall in enumerate(d['surfaceStalls']):
        check(stall['rect']==[70+4*i,80,74+4*i,88],stall['id']+' moved from frozen4x8m program')
        check(stall['depth']>=d['vehicleEnvelope']['length'] and stall['width']>=d['vehicleEnvelope']['width'],stall['id']+' vehicle does not fit')
        x=72+4*i
        route=routes['sd-plaza-bonita/site/surface-bays-drive']
        distance=min(math.hypot(p[0]-x,p[2]-76) for p in route['samples'])
        check(distance<=.4,stall['id']+' no continuous aisle approach')
    park=json.loads((BASE/'parking.json').read_text())
    park_routes={r['id']:r for r in park['vehicleRoutes']}
    pin=routes['sd-plaza-bonita/site/garage-arrival']['samples'][-1]
    gin=park_routes['PK-G-ENTRY-TO-AISLE-B']['samples'][0]
    pout=routes['sd-plaza-bonita/site/garage-exit']['samples'][0]
    gout=park_routes['PK-G-AISLE-B-TO-EXIT']['samples'][-1]
    check(max(abs(a-b) for a,b in zip(pin,gin))<1e-5,'Garage entry does not match approved parking tangent')
    check(max(abs(a-b) for a,b in zip(pout,gout))<1e-5,'Garage exit does not match approved parking tangent')
    bypass=routes['sd-plaza-bonita/site/arrival-to-surface']['samples']
    surface=routes['sd-plaza-bonita/site/surface-bays-drive']['samples']
    check(max(abs(a-b) for a,b in zip(bypass[-1],surface[0]))<1e-5,'Forward rejection bypass is disconnected')
    check(abs(surface[-1][0]-134)<EPS and surface[-1][4]>.999,'Surface return fails to rejoin correct perimeter lane')
    road_belly={}
    for tie in d['roadTieInOverrides']:
        check(tie['maximumGrade']<=.08,tie['id']+' exceeds authored8% road grade ceiling')
        pts=tie['points'];flat=tie['flatJunctionFromX']
        check(all(abs(p[1])<1e-5 for p in pts if (p[0]>=flat if flat<0 else p[0]<=flat)),tie['id']+' junction is not flat')
        ax,ay=pts[0][0],pts[0][1];direction=1 if flat>ax else -1;run=abs(flat-ax)
        def road_height(x):
            t=max(0,min(1,(x-ax)*direction/run));return ay*(1-(6*t**5-15*t**4+10*t**3))
        check(abs(tie['maximumGrade']-1.875*abs(ay)/run)<2e-7,tie['id']+' declared grade differs from profile')
        for p in pts:check(abs(p[1]-road_height(p[0]))<2e-6,tie['id']+' sampled height differs from eased profile')
        minimum_belly=999
        for model in [d['vehicleEnvelope'],d['garageEnvelope']]:
            length=model.get('maximumLength',model.get('length'));wheelbase=model.get('maximumWheelbase',model.get('wheelbase'));rear=model['rearOverhang']
            for travel in [-1,1]:
                for i in range(math.ceil((run+20)*10)+1):
                    x=min(ax,flat)-10+i*.1;h=road_height(x);pitch=math.atan2(road_height(x+travel*wheelbase)-h,wheelbase);c=math.cos(pitch);s=math.sin(pitch)
                    for j in range(52):
                        longitudinal=-rear+length*j/51
                        xx=x+travel*(longitudinal*c-.05*s);yy=h+longitudinal*s+.05*c
                        minimum_belly=min(minimum_belly,yy-road_height(xx))
        check(minimum_belly>=.02,tie['id']+' eased road retains less than20mm quasi-static belly clearance')
        road_belly[tie['id']]=round(minimum_belly,6)
    for survey in d['regionalNeighborSurvey']:
        check(not survey['unrelatedBlockingObjectIds'],'New intersection envelope contains unrelated world object')
    foot=next(p for p in d['pedestrianPathOverrides'] if p['id'].endswith('/west-road-footway'))
    audit=json.loads((BASE/'source-audit.json').read_text())['roads']['westRoadFootwayTieIn']
    check(abs(foot['points'][0][1]-audit['sourceLocalY'])<1e-8,'West footway must start on separately measured Z7 road support')
    check(foot['sourceTieWorld']==[audit['worldXZ'][0],audit['worldY'],audit['worldXZ'][1]],'West footway source evidence differs')
    check(all(abs(p[1])<1e-5 for p in foot['points'] if p[0]>=foot['flatJunctionFromX']),'West footway raised crossing must be flat')
    metrics.update({'sweptRoutes':sum(r['modelId']!='centreline-reference-only' for r in d['vehicleRoutes']),'sweptPoses':allposes,'explicitSurfacePatches':len(d['surfaces']),'minimumRouteRadius':minimum_turn,'surfaceBays':len(d['surfaceStalls']),'dropoffBays':len(d['dropoffBays']),'declaredWalkCrossings':len(d['crossings']),'routesUsingDeclaredCrossing':len(crossing_routes),'eastIncomingLeftTurnGarageWallClearance':round(east_clearance,6),'regionalIntersectionEnvelopesSurveyed':len(d['regionalNeighborSurvey']),'streetMaximumGradePercent':{t['id']:round(t['maximumGrade']*100,6) for t in d['roadTieInOverrides']},'streetMinimumQuasistaticBellyReserve':road_belly,'westFootwayStartLocalY':foot['points'][0][1],'westFootwayMaximumGradePercent':round(foot['maximumGrade']*100,6)})
    return {'passed':not failures,'assertions':assertions,'failureCount':len(failures),'failures':failures[:60],'metrics':metrics}


EPS=1e-5
def main():
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--plan',type=Path,default=BASE/'site-drive.json');ap.add_argument('--output',type=Path);ap.add_argument('--self-test',action='store_true');args=ap.parse_args()
    raw=args.plan.read_bytes();d=json.loads(raw);receipt={'schemaVersion':1,'label':'offline authored site-drive geometry check','planSha256':hashlib.sha256(raw).hexdigest(),'binding':d['binding'],'nativeAcceptance':False,'stagingAcceptance':False,**validate(d)}
    if args.self_test:
        controls={}
        p=copy.deepcopy(d);r=next(r for r in p['vehicleRoutes'] if r.get('segments') and 'garage-arrival' in r['id']);r['segments'][1]['radius']=1;controls['sharp-garage-bend']=p
        p=copy.deepcopy(d);p['pedestrianPaths'].append({'id':'test-bad-footway','points':[[124,0,100],[124,0,145]],'width':3,'role':'pedestrian'});controls['walk-in-dropoff-lane']=p
        p=copy.deepcopy(d);p['surfaceStalls'][0]['rect']=[70,74,74,82];controls['bay-in-through-aisle']=p
        receipt['negativeControls']={name:not validate(p,False)['passed'] for name,p in controls.items()};receipt['passed']=receipt['passed'] and all(receipt['negativeControls'].values())
    if args.output:args.output.parent.mkdir(parents=True,exist_ok=True);args.output.write_text(json.dumps(receipt,indent=2)+'\n')
    print(json.dumps(receipt,indent=2));return 0 if receipt['passed'] else 1


if __name__=='__main__':sys.exit(main())

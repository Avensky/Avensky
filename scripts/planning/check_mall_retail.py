#!/usr/bin/env python3
"""Validate the current 46-unit main-mall fit-out plan without regenerating it.

Checks preservation of the 20 equipped source units, all 26 proposed fit-outs,
exact registered-resource envelopes, connected customer route rectangles, GE02
pilot clearance, composite seating and hollow fitting-room access. Only public
metadata and Python's standard library are required. Native acceptance stays open.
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

ROOT=Path(__file__).resolve().parents[2]
PLAN_DIR=ROOT/'docs/world-builder/mall-main-plan'
DEFAULT_PLAN=PLAN_DIR/'retail-layouts.json'
EPS=2e-6


def overlap(a,b,margin=0):
    return min(a[2],b[2])-max(a[0],b[0])>EPS-margin and min(a[3],b[3])-max(a[1],b[1])>EPS-margin


def contains(rect,point,margin=0):
    return rect[0]+margin-EPS<=point[0]<=rect[2]-margin+EPS and rect[1]+margin-EPS<=point[1]<=rect[3]-margin+EPS


def contains_rect(outer,inner):
    return contains(outer,inner[:2]) and contains(outer,inner[2:])


def route_rect(a,b,width):
    """Square-ended rectangular ribbon; endpoint pads are checked separately."""
    h=width/2
    if abs(a[0]-b[0])<=EPS:
        return [a[0]-h,min(a[2],b[2]),a[0]+h,max(a[2],b[2])]
    if abs(a[2]-b[2])<=EPS:
        return [min(a[0],b[0]),a[2]-h,max(a[0],b[0]),a[2]+h]
    return None


def validate(plan,baseline=None,source=None,verify_inputs=True):
    baseline=baseline if baseline is not None else json.loads((PLAN_DIR/'retail-baseline.json').read_text())
    source=source if source is not None else json.loads((PLAN_DIR/'source-audit.json').read_text())
    failures=[];counts=collections.Counter();metrics={};seen_ids=[]
    def check(ok,message):
        counts['assertions']+=1
        if not ok:failures.append(message)
    def finite(value):
        if isinstance(value,float):check(math.isfinite(value),'Nonfinite coordinate or dimension')
        elif isinstance(value,dict):
            for item in value.values():finite(item)
        elif isinstance(value,list):
            for item in value:finite(item)
    finite(plan)
    check(plan['centerId']=='sd-plaza-bonita','Wrong stable center identity')
    check(plan['binding']==baseline['binding']==source['binding'],'Source/map/native binding differs from current baseline')
    check(plan['binding']['nativeRevision'] is None and plan['binding']['deployedRevision'] is None,'Planning data must not silently assert native/deployed acceptance')
    units=plan['units'];base_units={u['unit']:u for u in baseline['units']}
    unit_ids=[u['unit'] for u in units]
    check(len(units)==46 and len(set(unit_ids))==46,'Expected 46 unique retained-program unit IDs')
    check(set(unit_ids)==set(baseline['rules']['requiredUnitIdsFrozen'])==set(base_units),'Required 46-unit identities changed')
    retained=[u for u in units if u['preserveExisting']];infill=[u for u in units if not u['preserveExisting']]
    check(len(retained)==20 and len(infill)==26,'Preserve 20 equipped units and complete exactly 26 infills')
    retained_base=[u for u in baseline['units'] if u['preserveExisting']]
    check(collections.Counter(u['currentStatus'] for u in retained_base)=={'furnished-shop':16,'equipped-food-unit':4},'Baseline must preserve 16 furnished shops and 4 equipped food units')
    check({u['unit'] for u in retained}=={u['unit'] for u in retained_base},'Retained occupied unit set changed')
    row_counts=dict(collections.Counter(u['floorId'] for u in units));infill_rows=dict(collections.Counter(u['floorId'] for u in infill))
    check(row_counts=={'G':21,'U':25} and infill_rows=={'G':9,'U':17},'Ground/upper row counts differ from frozen source program')
    check([u['unit'] for u in units if u['rotating']]==['GW07'],'GW07 must remain the sole rotating operating shop')
    by_name={u['unit']:u for u in units}
    check(by_name['GW10']['floorId']=='G' and 'bicycle' in by_name['GW10']['label'].lower(),'GW10 ground bicycle service changed')
    check(by_name['UW04']['floorId']=='U' and 'alterations' in by_name['UW04']['label'].lower(),'UW04 upper alterations changed')

    descriptor_path=ROOT/'avenlab-server/src/assets/models/shopping-mall.json'
    descriptor_raw=descriptor_path.read_bytes();descriptor=json.loads(descriptor_raw)
    mall=next(a for a in descriptor['assets'] if a['id']=='shopping-mall-galleria')
    chunks={c['id']:c for c in mall['chunks']}
    fixture_refs={f['id']:f for f in source['fixtures']}
    catalogs={};registered=0;authored=0;composites=0;route_segments=0;interaction_routes=0;seat_count=0;fitting_count=0
    if verify_inputs:
        check(hashlib.sha256(descriptor_raw).hexdigest()==plan['binding']['descriptorSha256'],'Current mall descriptor digest changed')
        map_path=ROOT/plan['binding']['mapFile']
        check(hashlib.sha256(map_path.read_bytes()).hexdigest()==plan['binding']['mapSha256'],'Current world map digest changed')
        check(descriptor['collision']['sha256']==plan['binding']['collisionSha256'],'Packed source collision digest changed')
        check(chunks['shell']['sha256']==plan['binding']['sourceShellSha256'],'Source shell digest changed')

    def resource_envelope(item):
        nonlocal registered,authored,composites
        resource=item.get('resource')
        if not resource:return
        kind=resource['kind'];scale=resource.get('scale',[1,1,1]);yaw=resource.get('orientationDegrees',0)
        check(len(scale)==3 and all(abs(v-1)<EPS for v in scale),item['id']+' unexpected resource scaling')
        check(any(abs((yaw-target)%360)<EPS for target in [0,90,180,270]),item['id']+' non-cardinal envelope rotation')
        if kind=='registered-private-resource':
            registered+=1;asset_id=resource['assetId'];reference=fixture_refs.get(asset_id)
            check(reference is not None,item['id']+' unknown measured fixture asset')
            if reference is None:return
            size=resource['sourceSizeMetres']
            check(all(abs(a-b)<EPS for a,b in zip(size,reference['sizeMetres'])),item['id']+' differs from source-audit dimensions')
            check(resource['sourceSha256']==reference['lod0']['sha256'],item['id']+' differs from audited private resource digest')
            check(resource['catalogSha256']==reference['catalogSha256'],item['id']+' differs from audited catalog digest')
            if verify_inputs:
                path=ROOT/reference['catalogPath']
                if path not in catalogs:
                    raw=path.read_bytes();catalogs[path]=(hashlib.sha256(raw).hexdigest(),{a['id']:a for a in json.loads(raw)['assets']})
                digest,assets=catalogs[path];actual=assets.get(asset_id)
                check(digest==resource['catalogSha256'],item['id']+' current catalog digest changed')
                check(actual is not None,item['id']+' missing current registered fixture')
                if actual:
                    check(all(abs(a-b)<EPS for a,b in zip(size,actual['size'])),item['id']+' current registered dimensions changed')
                    lod0=next(lod for lod in actual['lods'] if lod.get('lod')==0)
                    check(resource['sourceSha256']==lod0['sha256'],item['id']+' current registered private resource digest changed')
        elif kind in ['original-authored-fixture-target','composite-fixture-plan']:
            size=resource['targetSizeMetres']
            if kind=='composite-fixture-plan':composites+=1
            else:authored+=1
        else:
            check(False,item['id']+' unknown resource kind '+kind);return
        angle=math.radians(yaw)
        dx=abs(size[0]*scale[0]*math.cos(angle))+abs(size[2]*scale[2]*math.sin(angle))
        dz=abs(size[0]*scale[0]*math.sin(angle))+abs(size[2]*scale[2]*math.cos(angle))
        r=item['rect']
        check(abs(r[2]-r[0]-dx)<EPS and abs(r[3]-r[1]-dz)<EPS and abs(item['height']-size[1]*scale[1])<EPS,
              item['id']+' rectangle/height does not match exact resource rotation and scale')

    frame=baseline['coordinateFrame'];position=frame['worldPosition'];scale=frame['sourceToWorldScale'];angle=math.radians(frame['yawDegrees'])
    expected_groups={('GE14','Creative table A'):4,('GE14','Creative table B'):4,('UW07','Learning table A'):4,('UW07','Learning table B'):4,
        ('UW08','Game table A'):4,('UW08','Game table B'):4,('UE11','Trading table'):4,('UW13','Consultation table'):2,('UW03','Nail desk'):2}
    found_groups={};found_fitting=set()
    for u in units:
        uid=u['unit'];base=base_units[uid];seen_ids.extend([u['id'],u['entry']['id']]);entry=u['entry']
        check(u['id']=='sd-plaza-bonita/'+uid and entry['id']==u['id']+'/entry-01',uid+' stable unit/entry ID changed')
        check(u['sourceSha256']==base['sourceSha256']==chunks[base['sourceChunk']]['sha256'],uid+' source chunk digest changed')
        check(u['preserveExisting']==base['preserveExisting'],uid+' retained-state flag changed')
        check(u['entry']==base['entry'],uid+' entry moved away from current source-audited baseline')
        check(u['y']==base['walkingDatumY'] and u['floorId']==('G' if u['y']==0 else 'U'),uid+' floor datum differs')
        check(u['nativeAccepted'] is False and entry['nativeAccepted'] is False,uid+' plan incorrectly claims native acceptance')
        bay=base['conceptualBayXZ'];check(u['outline']==bay['min']+bay['max'],uid+' conceptual bay changed')
        spaces={s['id']:s for s in u['spaces']};seen_ids.extend(s['id'] for s in u['spaces'])
        expected_customer=u['id']+'/customer-floor'
        check(u['customerFloorId']==expected_customer and expected_customer in spaces,uid+' missing canonical customer-floor record')
        check(len(spaces)==len(u['spaces']),uid+' duplicate logical space IDs')
        for sid,space in spaces.items():
            check(sid.startswith(u['id']+'/') and space['unitId']==uid and space['floorId']==u['floorId'] and abs(space['y']-u['y'])<EPS,
                  sid+' wrong unit/floor identity')
            check(space['occupancy']=='public' and space['nativeAccepted'] is False,sid+' public scope or native status changed')
            check(contains_rect(u['outline'],space['rect']),sid+' logical space outside unit envelope')
        if expected_customer in spaces:
            for child in spaces[expected_customer]['childSpaceIds']:
                check(child in spaces and spaces[child].get('parentSpaceId')==expected_customer,uid+' unresolved child interior')
        x,y,z=entry['localPosition'];expected=[position[0]+scale[0]*x*math.cos(angle)+scale[2]*z*math.sin(angle),position[1]+scale[1]*y,position[2]-scale[0]*x*math.sin(angle)+scale[2]*z*math.cos(angle)]
        check(all(abs(a-b)<EPS for a,b in zip(expected,entry['worldPosition'])),uid+' source/world entry transform differs')
        check(abs(entry['floorY']-u['y'])<EPS and abs(y-u['y'])<EPS,uid+' entry not on its floor datum')
        if u['preserveExisting']:
            check(not u['fixtures'] and not u['reservedCustomerRoutes'] and u['status']=='retain-equipped-source',uid+' occupied source fit-out overwritten')
            continue
        fixtures=u['fixtures'];routes=u['reservedCustomerRoutes'];inner=base['planningInteriorXZ'];interior=inner['min']+inner['max']
        check(len(fixtures)>=4 and all(f['required'] for f in fixtures),uid+' lacks its required occupied fit-out')
        check(len(routes)==3,uid+' lacks frontage, crossing or rear customer route')
        for r in routes:
            check(r[0]<r[2] and r[1]<r[3] and contains_rect(u['outline'],r),uid+' invalid/outside customer route')
        adjacent={i:{j for j in range(len(routes)) if i!=j and overlap(routes[i],routes[j])} for i in range(len(routes))}
        seeds={i for i,r in enumerate(routes) if contains(r,[x,z])};seen=set(seeds);queue=list(seeds)
        while queue:
            at=queue.pop()
            for nxt in adjacent[at]-seen:seen.add(nxt);queue.append(nxt)
        check(bool(seeds) and len(seen)==len(routes),uid+' customer routes are not connected to its entry')
        width=entry['measuredOrProposedWidthMetres']
        check(any(contains(r,[x,z-width/2]) and contains(r,[x,z+width/2]) for r in routes),uid+' declared entry aperture is not covered by the frontage route')
        if uid!='GE02':check(width>=1.8-EPS,uid+' proposed retail entry narrower than frozen 1.8 m target')

        obstacles=[]
        for i,f in enumerate(fixtures):
            seen_ids.append(f['id']);r=f['rect'];resource_envelope(f)
            check(contains_rect(interior,r),f['id']+' outside inset planning interior')
            check(abs(f['baseY']-u['y'])<EPS,f['id']+' on wrong floor')
            check(not any(overlap(r,route) for route in routes),f['id']+' blocks a reserved customer route')
            for g in fixtures[i+1:]:
                check(not overlap(r,g['rect'],.7),f['id']+' violates 0.7 m fixture separation from '+g['id'])
            children=f.get('components',[])
            if children:
                for j,child in enumerate(children):
                    seen_ids.append(child['id']);resource_envelope(child)
                    check(contains_rect(r,child['rect']),child['id']+' outside composite envelope')
                    check(child['baseY']>=u['y']-EPS and child['baseY']+child['height']<=u['y']+f['height']+EPS,child['id']+' outside composite height')
                    if child.get('floorCollision',True):
                        obstacles.append(child)
                        for other in children[j+1:]:
                            if other.get('floorCollision',True):check(not overlap(child['rect'],other['rect']),child['id']+' overlaps component '+other['id'])
            else:obstacles.append(f)
            if 'seatCount' in f:
                seats=[c for c in children if c.get('role')=='seat'];tables=[c for c in children if c.get('role')=='table'];seat_count+=len(seats)
                found_groups[(uid,f['label'])]=len(seats)
                check(len(tables)==1 and len(seats)==f['seatCount'],f['id']+' incomplete table/chair group')
                check(len(f.get('seatApproaches',[]))==len(seats),f['id']+' missing seat interaction approaches')
                check(len(f.get('clearApproachReserves',[]))==2 and abs(f.get('reservedBehindSeatDepth',0)-.8)<EPS,f['id']+' lacks two 0.8 m behind-seat reserves')
                check('not solid' in f['collisionPolicy'],f['id']+' lacks hollow composite collision policy')
                for reserve in f.get('clearApproachReserves',[]):
                    check(contains_rect(interior,reserve),f['id']+' behind-seat reserve outside interior')
                    check(abs(min(reserve[2]-reserve[0],reserve[3]-reserve[1])-.8)<EPS,f['id']+' behind-seat reserve not 0.8 m deep')
                for a in f['seatApproaches']:
                    check(a['seatId'] in {s['id'] for s in seats},a['id']+' missing target chair')
                    check(any(contains(r,[a['point'][0],a['point'][2]]) for r in f['clearApproachReserves']),a['id']+' outside behind-seat clear reserve')
            if 'opening' in f:
                fitting_count+=1;found_fitting.add(uid);op=f['opening'];seen_ids.append(op['id'])
                interior_id=f['interiorSpaceId']
                check(op['connects']==[expected_customer,interior_id] and all(target in spaces for target in op['connects']),f['id']+' unresolved or unqualified fitting opening target')
                check(interior_id in spaces and spaces[interior_id]['rect']==f['clearInteriorRect'] and spaces[interior_id]['entryId']==op['id'],f['id']+' mismatched fitting interior record')
                check(abs(op['width']-1)<EPS and op['height']>=2.1-EPS,f['id']+' fitting-room aperture changed')
                check('never a solid' in f['collisionPolicy'],f['id']+' fitting room described as a solid box')
                check(len([c for c in children if c['role']=='partition'])==5,f['id']+' missing hollow wall segments')
                check(any(c['role']=='bench' for c in children) and any(c['role']=='wall-finish' for c in children),f['id']+' lacks bench/mirror')
                xx,yy,zz=op['point'];check(abs(yy-u['y'])<EPS and (abs(zz-r[1])<EPS or abs(zz-r[3])<EPS),f['id']+' fitting opening off boundary')
                check(r[0]+.08<=xx-.5+EPS and xx+.5<=r[2]-.08+EPS,f['id']+' fitting opening does not fit its front wall')

        # Clear strips may share the reserved circulation, but never furniture.
        for f in fixtures:
            for reserve in f.get('clearApproachReserves',[]):
                for obstacle in obstacles:
                    check(not overlap(reserve,obstacle['rect']),f['id']+' seat approach blocked by '+obstacle['id'])
            approaches=f.get('seatApproaches',[])+([f['interiorApproach']] if 'interiorApproach' in f else [])
            for approach in approaches:
                seen_ids.append(approach['id']);interaction_routes+=1;points=approach['points'];w=approach['clearWidth'];h=w/2
                check(len(points)>=2 and w>=.7-EPS,approach['id']+' missing 0.70 m interaction route')
                check(any(contains(r,[points[0][0],points[0][2]]) for r in routes),approach['id']+' does not start on customer circulation')
                check(all(abs(a-b)<EPS for a,b in zip(points[-1],approach['point'])),approach['id']+' misses its target')
                for p in points:
                    pad=[p[0]-h,p[2]-h,p[0]+h,p[2]+h]
                    check(contains_rect(interior,pad),approach['id']+' capsule-clear endpoint outside interior')
                    check(abs(p[1]-u['y'])<EPS,approach['id']+' wrong floor')
                    for obstacle in obstacles:check(not overlap(pad,obstacle['rect']),approach['id']+' endpoint blocked by '+obstacle['id'])
                for a,b in zip(points,points[1:]):
                    route_segments+=1;ribbon=route_rect(a,b,w)
                    check(ribbon is not None,approach['id']+' nonorthogonal unsupported route segment')
                    if ribbon is None:continue
                    check(contains_rect(interior,ribbon),approach['id']+' route ribbon outside interior')
                    for obstacle in obstacles:check(not overlap(ribbon,obstacle['rect']),approach['id']+' route blocked by '+obstacle['id'])

    check(found_groups==expected_groups,'Nine required seated-table groups or their 32 chairs changed')
    check(found_fitting=={'GE05','GW14','UW04','UW11'} and fitting_count==4,'Four required hollow fitting rooms changed')
    check(len(seen_ids)==len(set(seen_ids)),'Stable IDs collide across units, entries, fixtures, components or approaches')
    declared=plan['counts'];actual=dict(total=len(units),retained=len(retained),infill=len(infill),proposedFixtureEnvelopes=sum(len(u['fixtures']) for u in units),
        declaredRetailSpaces=sum(len(u['spaces']) for u in units),
        explicitComponentRecords=sum(len(f.get('components',[])) for u in units for f in u['fixtures']),
        leafFixtureRecords=sum(len(f.get('components',[])) or 1 for u in units for f in u['fixtures']),
        seatedTableGroups=len(found_groups),explicitDiningChairs=seat_count,hollowFittingRooms=fitting_count)
    check(declared==actual,'Declared plan counts do not match its actual records')

    pilot=by_name['GE02'];entry=pilot['entry'];p=entry['pilot'];frame_open=p['clearFrameOpeningYZ'];hinge=p['hinge']
    check(p==base_units['GE02']['entry']['pilot'],'GE02 source-derived pilot identity or geometry changed')
    check(p['doorId']=='sd-plaza-bonita/GE02/entry-01' and p['integrated'] is False and p['nativeAccepted'] is False,'GE02 pilot state was silently promoted')
    check(abs((frame_open['zMax']-frame_open['zMin'])-entry['measuredOrProposedWidthMetres'])<EPS,'GE02 width differs from measured frame opening')
    check(abs(p['openAngleRadians']+math.pi/2)<EPS,'GE02 pilot opening angle changed')
    leaf=frame_open['zMax']-frame_open['zMin']
    sweep=[hinge[0]-.06,hinge[2]-leaf-.06,hinge[0]+leaf+.06,hinge[2]+.06]
    for fixture in pilot['fixtures']:
        check(not overlap(sweep,fixture['rect']),'GE02 new fixture intrudes into conservative source door sweep')
    metrics.update(actual,rowCounts=row_counts,infillRows=infill_rows,registeredResourceEnvelopes=registered,
        authoredResourceEnvelopes=authored,compositeResourceEnvelopes=composites,
        interactionRoutes=interaction_routes,interactionRouteSegments=route_segments,
        checkedCatalogs=len(catalogs),ge02ConservativeDoorSweepXZ=sweep,
        sourcePilotApertureMetres=entry['measuredOrProposedWidthMetres'],
        scope='Authored fit-out geometry and source metadata. Retained source floors/walls/fixtures, animated door leaves, native capsule movement and staging are independent open gates.')
    return dict(passed=not failures,failureCount=len(failures),failures=failures[:80],checks=dict(counts),metrics=metrics)


def negative_controls(plan,baseline,source):
    mutations={}
    p=copy.deepcopy(plan);unit=next(u for u in p['units'] if u['unit']=='GE02');unit['fixtures'][0]['rect']=unit['reservedCustomerRoutes'][1]
    mutations['fixture-blocks-customer-route']=p
    p=copy.deepcopy(plan);unit=next(u for u in p['units'] if u['unit']=='GW03');unit['reservedCustomerRoutes'][1]=[-17,32.5,-16,33.5]
    mutations['customer-route-disconnected']=p
    p=copy.deepcopy(plan);unit=next(u for u in p['units'] if u['preserveExisting']);unit['preserveExisting']=False
    mutations['retained-occupied-source-overwritten']=p
    p=copy.deepcopy(plan);unit=next(u for u in p['units'] if u['unit']=='GE02');unit['fixtures'][1]['resource']['scale']=[.8,1,1]
    mutations['registered-resource-shrunk-to-fit']=p
    p=copy.deepcopy(plan);unit=next(u for u in p['units'] if u['unit']=='UW07');group=next(f for f in unit['fixtures'] if f.get('seatCount'));group['components'].pop()
    mutations['chair-removed-from-learning-table']=p
    p=copy.deepcopy(plan);unit=next(u for u in p['units'] if u['unit']=='UW04');room=next(f for f in unit['fixtures'] if 'opening' in f)
    room['components'].append(dict(id=room['id']+'/blocked-opening',role='partition',label='Negative control closed wall',rect=room['rect'],baseY=unit['y'],height=2.5))
    mutations['fitting-room-solid-box']=p
    return {name:not validate(candidate,baseline,source,False)['passed'] for name,candidate in mutations.items()}


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--plan',type=Path,default=DEFAULT_PLAN)
    parser.add_argument('--baseline',type=Path,default=PLAN_DIR/'retail-baseline.json')
    parser.add_argument('--source',type=Path,default=PLAN_DIR/'source-audit.json')
    parser.add_argument('--output',type=Path)
    parser.add_argument('--self-test',action='store_true')
    args=parser.parse_args();raw=args.plan.read_bytes();plan=json.loads(raw)
    baseline_raw=args.baseline.read_bytes();baseline=json.loads(baseline_raw)
    source_raw=args.source.read_bytes();source=json.loads(source_raw)
    result=validate(plan,baseline,source)
    receipt=dict(schemaVersion=1,label='offline source-bound retail fit-out and interaction-route check',
        planSha256=hashlib.sha256(raw).hexdigest(),baselineSha256=hashlib.sha256(baseline_raw).hexdigest(),sourceAuditSha256=hashlib.sha256(source_raw).hexdigest(),
        validatorSha256=hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),sourceBinding=plan['binding'],
        nativeAcceptance=False,stagingAcceptance=False,**result)
    if args.self_test:
        receipt['negativeControls']=negative_controls(plan,baseline,source)
        receipt['passed']=receipt['passed'] and all(receipt['negativeControls'].values())
    if args.output:
        args.output.parent.mkdir(parents=True,exist_ok=True);args.output.write_text(json.dumps(receipt,indent=2)+'\n')
    print(json.dumps(receipt,indent=2))
    return 0 if receipt['passed'] else 1


if __name__=='__main__':
    sys.exit(main())

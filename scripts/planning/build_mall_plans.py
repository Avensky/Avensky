#!/usr/bin/env python3
"""Build deterministic, source-bound main-mall authoring plans. No runtime mutation."""
from pathlib import Path
import hashlib
import json
import math

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'docs/world-builder/mall-main-plan'
PREFIX = 'sd-plaza-bonita/'


def read(name):
    return json.loads((OUT / name).read_text())


def write(name, value):
    (OUT / name).write_text(json.dumps(value, indent=2, ensure_ascii=False) + '\n')


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def overlap(a, b, margin=0):
    return min(a[2], b[2]) > max(a[0], b[0])-margin and min(a[3], b[3]) > max(a[1], b[1])-margin


def retail_layouts(source, retail):
    import heapq

    catalog = {x['id']: x for x in source['fixtures']}
    seated_tables = {
        ('GE14', 'Creative table A'): 4, ('GE14', 'Creative table B'): 4,
        ('UW07', 'Learning table A'): 4, ('UW07', 'Learning table B'): 4,
        ('UW08', 'Game table A'): 4, ('UW08', 'Game table B'): 4,
        ('UE11', 'Trading table'): 4, ('UW13', 'Consultation table'): 2,
        ('UW03', 'Nail desk'): 2,
    }

    def clear_access(start, goal, bounds, obstacles, radius=.35):
        """Exact orthogonal visibility path for a 0.70 m authored clear ribbon.

        Rectangular obstacle edges form the search coordinates; no raster grid
        can miss a narrow gap. This does not replace native capsule traversal.
        """
        eps=1e-7
        box=[bounds[0]+radius,bounds[1]+radius,bounds[2]-radius,bounds[3]-radius]
        expanded=[[r[0]-radius,r[1]-radius,r[2]+radius,r[3]+radius] for r in obstacles]
        xs=sorted(set([box[0],box[2],start[0],goal[0]]+[q for r in expanded for q in (r[0],r[2]) if box[0]<=q<=box[2]]))
        zs=sorted(set([box[1],box[3],start[1],goal[1]]+[q for r in expanded for q in (r[1],r[3]) if box[1]<=q<=box[3]]))
        def free(x,z):
            return box[0]-eps<=x<=box[2]+eps and box[1]-eps<=z<=box[3]+eps and not any(r[0]+eps<x<r[2]-eps and r[1]+eps<z<r[3]-eps for r in expanded)
        def edge(a,b):
            if abs(a[0]-b[0])<eps:
                return not any(r[0]+eps<a[0]<r[2]-eps and min(max(a[1],b[1]),r[3])-max(min(a[1],b[1]),r[1])>eps for r in expanded)
            return not any(r[1]+eps<a[1]<r[3]-eps and min(max(a[0],b[0]),r[2])-max(min(a[0],b[0]),r[0])>eps for r in expanded)
        source_node=(xs.index(start[0]),zs.index(start[1]));target=(xs.index(goal[0]),zs.index(goal[1]))
        queue=[(0,source_node)];dist={source_node:0};parent={};visited=set()
        while queue:
            cost,node=heapq.heappop(queue)
            if node in visited:continue
            visited.add(node)
            if node==target:break
            ix,iz=node;a=(xs[ix],zs[iz])
            for nx,nz in [(ix-1,iz),(ix+1,iz),(ix,iz-1),(ix,iz+1)]:
                if not (0<=nx<len(xs) and 0<=nz<len(zs)):continue
                b=(xs[nx],zs[nz]);nn=(nx,nz)
                if not free(*b) or not edge(a,b):continue
                score=cost+abs(b[0]-a[0])+abs(b[1]-a[1])
                if score<dist.get(nn,float('inf')):
                    dist[nn]=score;parent[nn]=node;heapq.heappush(queue,(score,nn))
        if target not in visited or not free(*start):raise ValueError(f'No 0.70 m fixture interaction route: {start} to {goal}')
        nodes=[target]
        while nodes[-1]!=source_node:nodes.append(parent[nodes[-1]])
        points=[(xs[ix],zs[iz]) for ix,iz in reversed(nodes)]
        simple=[]
        for p in points:
            if len(simple)>=2 and ((abs(simple[-2][0]-simple[-1][0])<eps and abs(simple[-1][0]-p[0])<eps) or (abs(simple[-2][1]-simple[-1][1])<eps and abs(simple[-1][1]-p[1])<eps)):
                simple[-1]=p
            else:simple.append(p)
        return simple
    # Each list is the complete small-shop fixture brief. Registered resources retain 1:1 dimensions.
    # New counters/racks/activity props are original authored envelopes; resource production is explicit.
    briefs = {
        'GE02': [('Checkout', 'counter'), ('Stock shelves', 'loft13-bookshelf'), ('Art display', 'table'), ('Pens and paper', 'loft13-cabinet')],
        'GE04': [('Service counter', 'counter'), ('Repair bench', 'workbench'), ('Parts cabinet', 'loft13-cabinet'), ('Waiting seats', 'loft13-sofa')],
        'GE05': [('Checkout', 'counter'), ('Everyday clothing', 'rack'), ('Basics clothing', 'rack'), ('Fitting room', 'fitting'), ('Folded stock', 'loft13-cabinet'), ('Try-on bench', 'bench')],
        'GE10': [('Tea counter', 'counter'), ('Pantry shelves', 'loft13-bookshelf'), ('Gift display', 'table'), ('Tasting point', 'loft13-cabinet')],
        'GE14': [('Checkout', 'counter'), ('Craft supplies', 'loft13-bookshelf'), ('Creative table A', 'loft13-dining-table'), ('Creative table B', 'loft13-dining-table'), ('Materials', 'loft13-cabinet'), ('Workshop seats', 'bench')],
        'GW03': [('Checkout', 'counter'), ('Convenience stock', 'loft13-bookshelf'), ('Travel essentials', 'loft13-cabinet'), ('Bags display', 'table')],
        'GW07': [('Fixed operating counter', 'counter'), ('Maker display A', 'table'), ('Maker display B', 'table'), ('Back stock', 'loft13-cabinet')],
        'GW10': [('Service desk', 'counter'), ('Bicycle service stand', 'bike'), ('Tools bench', 'workbench'), ('Commuter parts', 'loft13-cabinet')],
        'GW14': [('Checkout', 'counter'), ('Outdoor gear A', 'rack'), ('Outdoor gear B', 'rack'), ('Commuter bags', 'table'), ('Fitting room', 'fitting'), ('Try-on bench', 'bench')],
        'UE00': [('Design desk', 'counter'), ('Lighting display', 'table'), ('Decor shelves', 'loft13-bookshelf'), ('Sofa vignette', 'loft13-sofa'), ('Sideboard', 'loft13-cabinet'), ('Reading chair', 'loft13-armchair')],
        'UE04': [('Camera counter', 'counter'), ('Camera display', 'table'), ('Accessories', 'loft13-cabinet'), ('Demonstration bench', 'workbench')],
        'UE05': [('Refill counter', 'counter'), ('Household shelves', 'loft13-bookshelf'), ('Refill dispensers', 'refill'), ('Self-care display', 'table')],
        'UE06': [('Print counter', 'counter'), ('Framing bench', 'workbench'), ('Print stock', 'loft13-cabinet'), ('Frame display', 'rack')],
        'UE09': [('Listening counter', 'counter'), ('Listening seats', 'loft13-sofa'), ('Music shelves', 'loft13-bookshelf'), ('Audio display', 'table')],
        'UE11': [('Trading counter', 'counter'), ('Collectibles', 'loft13-cabinet'), ('Card display', 'table'), ('Trading table', 'table')],
        'UE12': [('Checkout', 'counter'), ('Pet supplies', 'loft13-bookshelf'), ('Accessory display', 'table'), ('Stock cabinet', 'loft13-cabinet')],
        'UE13': [('Confectionery counter', 'counter'), ('Gift shelves', 'loft13-bookshelf'), ('Chocolate display', 'table'), ('Wrapped stock', 'loft13-cabinet')],
        'UW00': [('Watch counter', 'counter'), ('Repair bench', 'workbench'), ('Watch display', 'table'), ('Parts cabinet', 'loft13-cabinet')],
        'UW03': [('Reception', 'counter'), ('Styling station A', 'styling'), ('Styling station B', 'styling'), ('Nail desk', 'table'), ('Wash station', 'wash')],
        'UW04': [('Alterations desk', 'counter'), ('Sewing bench', 'workbench'), ('Garment rail', 'rack'), ('Fitting room', 'fitting')],
        'UW05': [('Design desk', 'counter'), ('Sofa vignette', 'loft13-sofa'), ('Armchair', 'loft13-armchair'), ('Dining table', 'loft13-dining-table'), ('Bookcase', 'loft13-bookshelf'), ('Materials cabinet', 'loft13-cabinet')],
        'UW07': [('Reception', 'counter'), ('Learning table A', 'table'), ('Learning table B', 'table'), ('Books', 'loft13-bookshelf'), ('Seats', 'bench')],
        'UW08': [('Cafe counter', 'counter'), ('Game table A', 'table'), ('Game table B', 'table'), ('Game shelves', 'loft13-cabinet'), ('Seats', 'bench')],
        'UW10': [('Order counter', 'counter'), ('Printing bench', 'workbench'), ('Gift display', 'table'), ('Print stock', 'loft13-cabinet')],
        'UW11': [('Reception', 'counter'), ('Movement mat A', 'mat'), ('Movement mat B', 'mat'), ('Equipment storage', 'loft13-cabinet'), ('Changing room', 'fitting'), ('Bench', 'bench')],
        'UW13': [('Travel desk', 'counter'), ('Waiting seats', 'loft13-sofa'), ('Information display', 'loft13-cabinet'), ('Consultation table', 'table')],
    }
    authored = {'counter': (2.2, .75, 1.05), 'table': (1.8, .9, .75), 'workbench': (2.2, .8, .9),
                'rack': (2, .65, 1.8), 'fitting': (2, 2, 2.5), 'bench': (1.8, .5, .45),
                'bike': (2.4, 1.0, 1.7), 'refill': (1.8, .65, 1.6), 'styling': (1.5, 1.4, 2),
                'wash': (1.7, 1.1, 1.2), 'mat': (2.2, 1.0, .04)}
    units = []
    for u in retail['units']:
        bay = u['conceptualBayXZ']; z0 = bay['min'][1]; width = bay['max'][1]-z0
        east = u['side']=='east'; y=u['walkingDatumY']; entry=u['entry']['localPosition']
        vc=max(1.5, min(width-1.5, entry[2]-z0))
        # Keep a clear frontage, a continuous 1.8 m customer aisle and a rear circulation strip.
        routes = [[.05, .3, 2.4, width-.3], [1.4, vc-.9, 11.5, vc+.9], [10.5,.4,11.5,width-.4]]
        def worldrect(r):
            xs=[8+r[0],8+r[2]] if east else [-8-r[2],-8-r[0]]
            return [round(xs[0],6),round(z0+r[1],6),round(xs[1],6),round(z0+r[3],6)]
        rec={'id':PREFIX+u['unit'], 'unit':u['unit'], 'floorId':'G' if y==0 else 'U', 'y':y,
             'label':u['plan']['category'] if not u['preserveExisting'] else u['existingCategory'],
             'rotating':u['plan']['rotating'], 'preserveExisting':u['preserveExisting'],
             'sourceSha256':u['sourceSha256'], 'outline':[bay['min'][0],z0,bay['max'][0],bay['max'][1]],
             'entry':u['entry'], 'status':'retain-equipped-source' if u['preserveExisting'] else 'dimensioned-fixed-fitout-plan',
             'fixtures':[], 'reservedCustomerRoutes':[] if u['preserveExisting'] else [worldrect(r) for r in routes],
             'nativeAccepted':False}
        customer_floor_id=rec['id']+'/customer-floor'
        rec['customerFloorId']=customer_floor_id
        rec['spaces']=[{'id':customer_floor_id,'unitId':u['unit'],'floorId':rec['floorId'],'y':y,
            'label':rec['label']+' customer floor','role':'public-retail','occupancy':'public',
            'rect':u['planningInteriorXZ']['min']+u['planningInteriorXZ']['max'],
            'childSpaceIds':[],
            'geometrySemantics':'Logical parent-space envelope; child fitting interiors are declared separately. This is not an unobstructed-floor claim.',
            'sourcePolicy':'Preserve the equipped source interior and original geometry.' if u['preserveExisting'] else 'Authored fit-out envelope; source wall/art/collision preparation remains required.',
            'nativeAccepted':False}]
        if u['preserveExisting']:
            rec['instruction']='Preserve existing furnished shop/equipped food unit and source identity. Verify existing floor, furniture and customer entrance natively; do not replace its furnished source with this plan rectangle.'
        else:
            packed=[];reserved_clear=[];specs=[]
            for i,(label,asset) in enumerate(briefs[u['unit']]):
                if asset in catalog:
                    c=catalog[asset]; sx,hh,sz=c['sizeMetres']
                    # Long face aligned along the bay depth. Rotation preserves measured size.
                    du,dv=(max(sx,sz),min(sx,sz)); rotation=0 if sx>=sz else 90
                    prov={'kind':'registered-private-resource','assetId':asset,'sourceSha256':c['lod0']['sha256'],
                          'catalogSha256':c['catalogSha256'],'sourceSizeMetres':c['sizeMetres'],'scale':[1,1,1],
                          'orientationDegrees':rotation, 'placement':'Measured bounding envelope. Derive mesh pivot from catalog bounds when instancing; this rectangle is not a runtime transform.'}
                else:
                    du,dv,hh=authored[asset]
                    prov={'kind':'original-authored-fixture-target','assetId':None,'targetSizeMetres':[du,hh,dv],
                          'requiredPreparation':'Build shared fixture or extract a measured source donor while preserving private material/collision provenance. No replacement resource has been published.'}
                seats=seated_tables.get((u['unit'],label),0)
                components=[];seat_targets=[]
                if seats:
                    chair=catalog['loft13-dining-chair'];cw,ch,cd=chair['sizeMetres']
                    table_v=cd+.12;group_depth=dv+2*table_v
                    components=[dict(suffix='table',label=label,role='table',rect=[0,table_v,du,table_v+dv],height=hh,resource=dict(prov))]
                    chair_us=[du/4,du*3/4] if seats==4 else [du/2]
                    for side,chair_v,approach_v in [('A',0,-.4),('B',table_v+dv+.12,group_depth+.4)]:
                        for index,chair_u in enumerate(chair_us,1):
                            suffix=f'chair-{side}{index}'
                            resource={'kind':'registered-private-resource','assetId':chair['id'],'sourceSha256':chair['lod0']['sha256'],
                                'catalogSha256':chair['catalogSha256'],'sourceSizeMetres':chair['sizeMetres'],'scale':[1,1,1],
                                'orientationDegrees':0 if side=='A' else 180,
                                'placement':'Exact measured envelope. Derive mesh pivot from catalog bounds; inspect mesh forward axis before native placement.'}
                            components.append(dict(suffix=suffix,label='Measured dining chair',role='seat',
                                rect=[chair_u-cw/2,chair_v,chair_u+cw/2,chair_v+cd],height=ch,resource=resource))
                            seat_targets.append((suffix,[chair_u,approach_v]))
                    dv=group_depth;hh=max(hh,ch)
                    prov={'kind':'composite-fixture-plan','targetSizeMetres':[du,hh,dv],
                        'requiredPreparation':'Use the explicit table/chair components and their measured resources. The group box reserves space and is never a solid collider.'}
                specs.append(dict(index=i,label=label,asset=asset,du=du,dv=dv,height=hh,resource=prov,seats=seats,
                    components=components,seatTargets=seat_targets))
            # Pack larger seated groups first; preserve existing stable fixture IDs.
            for spec in sorted(specs,key=lambda s:(not bool(s['seats']),s['index'])):
                i=spec['index'];label=spec['label'];asset=spec['asset'];du=spec['du'];dv=spec['dv'];hh=spec['height'];prov=spec['resource']
                options=[]
                for rotate in (False,True):
                    a,b=(dv,du) if rotate else (du,dv)
                    for vi in range(3,int((width-b-.4)*10)+1,2):
                        for ui in range(28,int((10.3-a)*10)+1,2):
                            rr=[ui/10,vi/10,ui/10+a,vi/10+b]
                            if rr[1]<.4 or rr[3]>width-.4:continue
                            if any(overlap(rr,r,.12) for r in routes):continue
                            if any(overlap(rr,r,.7) for r in packed):continue
                            if any(overlap(rr,r) for r in reserved_clear):continue
                            aprons=[]
                            if spec['seats']:
                                for raw in [[0,-.8,du,0],[0,dv,du,dv+.8]]:
                                    aa=[dv-raw[1],raw[0]] if rotate else raw[:2]
                                    bb=[dv-raw[3],raw[2]] if rotate else raw[2:]
                                    apron=[rr[0]+min(aa[0],bb[0]),rr[1]+min(aa[1],bb[1]),rr[0]+max(aa[0],bb[0]),rr[1]+max(aa[1],bb[1])]
                                    aprons.append(apron)
                                if any(q[0]<.4 or q[1]<.4 or q[2]>11.6 or q[3]>width-.4 for q in aprons):continue
                                if any(overlap(q,r) for q in aprons for r in packed):continue
                            options.append((ui+vi*.01+rotate*.1,rr,rotate,aprons))
                if not options:raise ValueError(f'No clear fixture placement: {u["unit"]} {label}')
                _,r,rot,aprons=min(options,key=lambda x:x[0]);packed.append(r);reserved_clear.extend(aprons)
                if rot:prov['orientationDegrees']=(prov.get('orientationDegrees',0)+90)%180
                fixture_id=PREFIX+u['unit']+f'/fixture-{i+1:02}'
                fixture={'id':fixture_id, 'label':label,'rect':worldrect(r),'height':hh,'baseY':y,'resource':prov,'required':True}
                if spec['seats']:
                    def component_point(pt):
                        cu,cv=(dv-pt[1],pt[0]) if rot else pt
                        return [r[0]+cu,r[1]+cv]
                    def component_rect(rr):
                        aa=component_point(rr[:2]);bb=component_point(rr[2:])
                        return worldrect([min(aa[0],bb[0]),min(aa[1],bb[1]),max(aa[0],bb[0]),max(aa[1],bb[1])])
                    fixture['components']=[]
                    for component in spec['components']:
                        child={'id':fixture_id+'/'+component['suffix'],'label':component['label'],'role':component['role'],
                            'rect':component_rect(component['rect']),'baseY':y,'height':component['height'],'resource':dict(component['resource'])}
                        child['resource']['orientationDegrees']=(child['resource'].get('orientationDegrees',0)+(90 if rot else 0))%360
                        fixture['components'].append(child)
                    table=fixture['components'][0]['rect']
                    fixture['seatApproaches']=[]
                    for suffix,uv in spec['seatTargets']:
                        cu,cv=component_point(uv);world=worldrect([cu,cv,cu,cv])[:2]
                        child=next(c for c in fixture['components'] if c['id']==fixture_id+'/'+suffix)
                        cr=child['rect'];cx=(cr[0]+cr[2])/2;cz=(cr[1]+cr[3])/2
                        target=[max(table[0],min(table[2],cx)),max(table[1],min(table[3],cz))]
                        facing=[target[0]-cx,target[1]-cz]
                        child['facingTarget']=[target[0],y,target[1]]
                        child['resource']['orientationDegrees']=round(math.degrees(math.atan2(facing[0],facing[1])))%360
                        fixture['seatApproaches'].append({'id':child['id']+'/approach','seatId':child['id'],'point':[world[0],y,world[1]],'clearWidth':.7})
                    fixture['seatCount']=spec['seats'];fixture['reservedBehindSeatDepth']=.8
                    fixture['clearApproachReserves']=[worldrect(q) for q in aprons]
                    fixture['collisionPolicy']='Only explicit table/chair components collide; the group and behind-seat approach reserves are not solid boxes.'
                    fixture['interactionTarget']='Approach the assigned chair, sit and stand using stable seat occupancy; two-player contention and reconnect remain native gates.'
                if asset=='fitting':
                    fr=fixture['rect'];cx=(fr[0]+fr[2])/2
                    aisle_z=z0+vc;front_low=abs(fr[1]-aisle_z)<abs(fr[3]-aisle_z);front=fr[1] if front_low else fr[3]
                    back=fr[3] if front_low else fr[1];wall=.08;clear=1
                    wall_rects=[['wall-left',[fr[0],fr[1],fr[0]+wall,fr[3]]],['wall-right',[fr[2]-wall,fr[1],fr[2],fr[3]]],
                        ['wall-back',[fr[0]+wall,back-wall if front_low else back,fr[2]-wall,back if front_low else back+wall]],
                        ['wall-front-left',[fr[0]+wall,front if front_low else front-wall,cx-clear/2,front+wall if front_low else front]],
                        ['wall-front-right',[cx+clear/2,front if front_low else front-wall,fr[2]-wall,front+wall if front_low else front]]]
                    bench=[cx-.5,back-wall-.4 if front_low else back+wall,cx+.5,back-wall if front_low else back+wall+.4]
                    fixture['components']=[{'id':fixture_id+'/'+suffix,'label':'Fitting-room hollow wall','role':'partition','rect':rr,'baseY':y,'height':2.5} for suffix,rr in wall_rects]
                    fixture['components'].append({'id':fixture_id+'/bench','label':'Fitting bench','role':'bench','rect':bench,'baseY':y,'height':.45})
                    fixture['components'].append({'id':fixture_id+'/mirror','label':'Interior mirror','role':'wall-finish','rect':[fr[0]+wall,fr[1]+.4,fr[0]+wall+.02,fr[3]-.4], 'baseY':y+.4,'height':1.7,'floorCollision':False})
                    fixture['opening']={'id':fixture_id+'/entry-01','point':[cx,y,front],'width':clear,'height':2.1,'wallNormalAxis':'z',
                        'behavior':'Sliding privacy screen or curtain; open/close from either side; shared occupied/free indicator and reconnect release required.',
                        'connects':[customer_floor_id,fixture_id+'/interior'],'nativeAccepted':False}
                    fixture['clearInteriorRect']=[fr[0]+wall,fr[1]+wall,fr[2]-wall,fr[3]-wall]
                    fixture['interiorSpaceId']=fixture_id+'/interior'
                    rec['spaces'][0]['childSpaceIds'].append(fixture['interiorSpaceId'])
                    rec['spaces'].append({'id':fixture['interiorSpaceId'],'parentSpaceId':customer_floor_id,
                        'unitId':u['unit'],'floorId':rec['floorId'],'y':y,'label':label+' interior',
                        'role':'fitting-room','occupancy':'public','rect':fixture['clearInteriorRect'],
                        'entryId':fixture['opening']['id'],'fixtureId':fixture_id,
                        'geometrySemantics':'Interior inside hollow partitions; bench and mirror remain explicit components. The approach proves only the reserved clear route.',
                        'nativeAccepted':False})
                    fixture['interiorApproach']={'id':fixture_id+'/inside-approach','point':[cx,y,(fr[1]+fr[3])/2],'clearWidth':.7}
                    fixture['collisionPolicy']='Hollow 80 mm wall segments, separate 1 m privacy opening and bench; never a solid 2x2 m box. Door state and capsule passage require native acceptance.'
                rec['fixtures'].append(fixture)
            rec['fixtures'].sort(key=lambda f:f['id'])
            obstacles=[]
            for f in rec['fixtures']:
                if f.get('components'):
                    obstacles.extend(c['rect'] for c in f['components'] if c.get('floorCollision',True))
                else:obstacles.append(f['rect'])
            center_route=rec['reservedCustomerRoutes'][1]
            access_start=[(center_route[0]+center_route[2])/2,(center_route[1]+center_route[3])/2]
            interior=u['planningInteriorXZ'];bounds=interior['min']+interior['max']
            for f in rec['fixtures']:
                approaches=f.get('seatApproaches',[])+([f['interiorApproach']] if 'interiorApproach' in f else [])
                for approach in approaches:
                    goal=[approach['point'][0],approach['point'][2]]
                    points=clear_access(access_start,goal,bounds,obstacles)
                    approach['points']=[[round(x,6),y,round(z,6)] for x,z in points]
                    approach['evidence']='Exact orthogonal rectangle-visibility route with 0.35 m clearance radius; offline plan only, not native capsule acceptance.'
            rec['lighting']={'sharedCeilingFixtures':4 if width<=8 else 8,'mountY':y+3.1,'status':'authored placement target; source ceiling clearance and light budget gate remain'}
            rec['stockAndFinish']={'tenantProps':u['plan']['additionalPropsNeeded'], 'sourceDonorUnits':u['plan']['existingMallPropDonorUnits'],
                'wallFinish':'Reuse existing source shop material family; remove temporary hoarding only in matched art/collision revision.',
                'serviceArea':'Rear 1.0 m circulation strip remains clear; staff stock is in designated cabinets, not an empty back room.'}
            rec['requiredBehavior']='Open, occupied fixed tenant with usable entrance and connected interior; inspection must not count a sign on a sealed shell.'
            if u['unit']=='GW07':rec['requiredBehavior']='Operating makers shop: only stock, vendor and display contents rotate; shop remains occupied with one stable public identity.'
            if u['unit']=='GE02':rec['pilotRule']='Preserve sd-plaza-bonita/GE02/entry-01 and 0.899943 m pilot aperture. Wider final retail entry is a separate matched door/art/collision revision. Fixture layout keeps the pilot/frontage clear.'
            if u['unit']=='UW08':rec['activityTarget']={'id':PREFIX+'UW08/board-game-01','behavior':'Join table, take a legal turn, update shared board state, leave and reconnect; interaction acceptance remains open.'}
        units.append(rec)
    return {'schemaVersion':1,'centerId':'sd-plaza-bonita','status':'authored-game-fitout-plan',
        'binding':source['binding'],'coordinateFrame':source['placement']['formula'],
        'rules':['All source dimensions in metres.','26 proposed fit-outs; 20 equipped units retained.','Only GW07 rotates. GW10 ground bicycle service; UW04 upper alterations.',
                 'Rectangles are authoring targets, not surveyed clear floors, approved structures or native gameplay acceptance.'],
        'counts':{'total':len(units),'retained':sum(x['preserveExisting'] for x in units),'infill':sum(not x['preserveExisting'] for x in units),
                  'proposedFixtureEnvelopes':sum(len(x['fixtures']) for x in units),
                  'declaredRetailSpaces':sum(len(x['spaces']) for x in units),
                  'explicitComponentRecords':sum(len(f.get('components',[])) for x in units for f in x['fixtures']),
                  'leafFixtureRecords':sum(len(f.get('components',[])) or 1 for x in units for f in x['fixtures']),
                  'seatedTableGroups':sum('seatCount' in f for x in units for f in x['fixtures']),
                  'explicitDiningChairs':sum(f.get('seatCount',0) for x in units for f in x['fixtures']),
                  'hollowFittingRooms':sum('opening' in f for x in units for f in x['fixtures'])},'units':units}


def site_plan(source):
    buildings=[{'id':'MALL','label':'Existing main mall','rect':[-24,-64.2,24,64.2],'floors':['ground','upper'],'kind':'existing'},
               {'id':'PK','label':'Garage G / U / B1','rect':[64,-48,128,48],'floors':['PK-B1','PK-G','PK-U1'],'kind':'proposed'},
               {'id':'ENT','label':'Entertainment','rect':[-116,-28,-52,28],'floors':[PREFIX+'ENT-G',PREFIX+'ENT-U'],'kind':'proposed'},
               {'id':'GARDEN','label':'Garden Row','rect':[-16,108,16,128],'floors':[PREFIX+'GR-G'],'kind':'proposed'},
               {'id':'PARK','label':'Park Row','rect':[-16,-128,16,-108],'floors':[PREFIX+'PR-G'],'kind':'proposed'}]
    paths=[]
    def path(id,label,points,width=3,role='pedestrian',**kw):
        paths.append(dict(id=PREFIX+'site/'+id,label=label,points=points,width=width,role=role,required=True,**kw))
    path('upper-bridge','Upper parking to measured end gallery',[[64,5.5,0],[42,5.5,0],[42,5.5,70],[6,5.5,70],[6,5.5,62.5]],3,'upper-pedestrian',
         throat={'point':[6,5.5,64.06],'width':2.4},deckThickness=.35,guardHeight=1.1,
         sourceIntervention='Source node326 glazing/mullion opening x4.8..7.2,Y5.5..7.9; node499 threshold lip trim within approach x4.5..7.5 through z64.65. Preserve gallery edge, WC blocks, all other facade. See source-audit selected route.',
         supportPolicy='Independent slim supports outside protected ground routes; final support/footing design and matched art/collision required.')
    path('parking-main-entry','Garage ground to +Z public vestibule',[[64,0,0],[58,0,0],[58,0,76],[4,0,76],[4,0,64.15],[4,0,59.91]],3)
    path('entry-negative-z','Park Row to -Z public vestibule',[[4,0,-108],[4,0,-104],[4,0,-76],[4,0,-64.15],[4,0,-59.91]],3)
    path('garden-row-front','Garden Row veranda', [[-20,0,104],[20,0,104]],3)
    path('garden-main-entry','Garden Row to main arrival',[[4,0,104],[4,0,76]],3)
    path('park-row-front','Park Row veranda',[[-20,0,-104],[20,0,-104]],3)
    for x in [-8,4,12]:
        path('garden-'+str(x),f'Garden shop approach {x}',[[x,0,108],[x,0,104]],2.4)
        path('park-'+str(x),f'Park shop approach {x}',[[x,0,-108],[x,0,-104]],2.4)
    path('ent-to-mall','Entertainment to public main entrance',[[-84,0,28],[-84,0,34],[-40,0,34],[-40,0,76],[4,0,76]],3)
    path('ent-west-exit','Entertainment west core to plaza',[[-116,0,18],[-120,0,18],[-120,0,34],[-84,0,34]],2.4)
    path('ent-east-exit','Entertainment east core to plaza',[[-52,0,18],[-48,0,18],[-48,0,34],[-84,0,34]],2.4)
    path('garden-to-ent','Garden Row to entertainment plaza',[[-8,0,104],[-40,0,104],[-40,0,76]],3)
    path('park-to-ent','Park Row via garden walk',[[-8,0,-104],[-40,0,-104],[-40,0,34]],3)
    path('west-road-footway','West street to entertainment and mall',[[-175,0,7],[-122,0,7],[-122,0,34],[-84,0,34]],2.4,
         grading='Tie first node to street support + pedestrian kerb; local0 inside site. Terrain/art/collision grading required.')
    path('surface-bays-walk','Surface bays to ground lobby',[[70,0,91],[106,0,91],[106,0,96],[58,0,96],[58,0,76]],2.4)
    for i in range(8):
        x=72+4*i;path(f'surface-bay-{i+1:02}',f'Surface bay {i+1:02} to path',[[x,0,88],[x,0,91]],2)
    path('dropoff-to-garden','Drop-off to Garden Row',[[116,0,126],[116,0,104],[20,0,104]],3)
    path('east-plaza-loop','Green plaza circuit',[[28,0,-52],[58,0,-52],[58,0,0],[28,0,0],[28,0,-52]],2.4)
    path('plaza-to-main','Plaza to public arrival',[[28,0,0],[28,0,76],[4,0,76]],2.4)
    path('park-garden-loop','Park garden circuit',[[-104,0,-92],[-52,0,-92],[-52,0,-52],[-104,0,-52],[-104,0,-92]],2.4)
    path('park-garden-link','Garden circuit to Park Row',[[-52,0,-92],[-40,0,-92]],2.4)
    path('garage-arrival','Ground arrival and bypass',[[132,0,68],[120,0,68],[120,0,60],[120,0,48]],10,'vehicle',minimumCornerRadius=8,
         surfaceRect=[110,48,136,80],decisionBeforeHeightGate=True)
    path('surface-bays-drive','Oversize surface parking access',[[120,0,76],[70,0,76]],8,'vehicle',
         surfaceRect=[64,64,128,80],minimumCornerRadius=8)
    path('arrival-to-surface','Gate decision to surface aisle',[[120,0,60],[120,0,76]],10,'vehicle',minimumCornerRadius=8)
    path('dropoff-loop','Drop-off through lane',[[132,0,96],[124,0,104],[124,0,126],[132,0,134]],8,'vehicle',minimumCornerRadius=8)
    loop=[]
    # Clockwise rounded rectangular loop; coordinates stay inside the source paved site.
    for cx,cz,start in [(120,166,0),(-120,166,90),(-120,-146,180),(120,-146,270)]:
        for k in range(19):
            t=math.radians(start+90*k/18);loop.append([round(cx+12*math.cos(t),6),0,round(cz+12*math.sin(t),6)])
    loop.append(loop[0]);path('perimeter-drive','One-world site loop',loop,8,'vehicle',minimumCornerRadius=12)
    ties=[]
    for c in source['roads']['corridors']:
        a=c['tieInLocal'];b=c['designLoopPortLocal'];L=abs(b[0]-a[0]);pts=[]
        for k in range(65):
            t=k/64;s=6*t**5-15*t**4+10*t**3
            pts.append([round(a[0]+(b[0]-a[0])*t,6),round(a[1]+(b[1]-a[1])*s,6),0])
        ties.append({'id':c['id'],'points':pts,'width':8,'maximumGrade':1.875*abs(b[1]-a[1])/L,
                     'profile':'quintic smoothstep, end slope0 at the authored connection; blend street crossfall in final road revision',
                     'sourceOverlapIds':c['intersectingObjectIds'],'sourceTieSupport':c['tieInWorld'],
                     'requiredOwnership':'Coordinated road-pipeline edit: replace competing mall apron/terrain surface faces at the splice; preserve road IDs and layered routing.'})
    west=next(t for t in ties if t['id'].endswith('west-ingress'))
    walkway=next(p for p in paths if p['id'].endswith('west-road-footway'))
    foot_y=-0.8281723780770625
    walkway['points']=[[p[0],round(foot_y*(1-(6*(k/64)**5-15*(k/64)**4+10*(k/64)**3)),6),7]for k,p in enumerate(west['points'])]+[[-122,0,7],[-122,0,34],[-84,0,34]]
    walkway['sourceTieIn']={'world':[963,5.987787621922937,835],'sourceLocalY':foot_y,'supportObjectId':'south-bay-street-30-0-39','evidence':'Current terrain-triangle sample at footway Z7, independently sampled from the Z0 road center.'}
    walkway['grading']='Use the independently sampled Z7 footway elevation and eased approach to source Y0. Flush controlled crossing at source X-132,Z7; final road crossfall/kerb splice belongs to shared road authoring.'
    for p in paths:
        if p['id'].endswith('parking-main-entry') or p['id'].endswith('entry-negative-z'):
            p['entranceThroat']={'clearWidth':2.4,'withinSourceAbsZ':[59.7,65.5],'transitionFromPlazaWidth':3,'preserveFrames':True,'reason':'A 3m ribbon grazes source sliding frames; source-proved throat is2.4m.'}
    stalls=[{'id':PREFIX+f'SURF-{i+1:02}','rect':[70+i*4,80,74+i*4,88],'width':4,'depth':8,'level':'SITE',
             'admission':'Surface oversize: planned body <=2.6m wide,6.5m long,3m high; verify vehicle variant and swept entry natively.'} for i in range(8)]
    return {'schemaVersion':1,'centerId':'sd-plaza-bonita','title':'Coordinated main mall site','status':'dimensioned-game-authoring-plan',
      'binding':source['binding'],'coordinateFrame':source['placement']['formula'],
      'orientation':'Source +Z is regional south. Render +Z right, +X up; regional north points left. Legacy NC/SC/source door IDs remain unchanged.',
      'siteBounds':[-140.001999,-170,140.001999,190], 'buildings':buildings,'paths':paths,'roadTieIns':ties,'surfaceStalls':stalls,
      'dropoffBays':[{'id':PREFIX+'DROP-01','rect':[120,104,126,114]},{'id':PREFIX+'DROP-02','rect':[120,116,126,126]}],
      'landscape':[
          {'id':'green-plaza','label':'Fountain plaza','rect':[28,-52,58,0],'kind':'plaza','fountain':{'center':[40,-28],'radius':5,'guardedRim':True},'benchCount':8},
          {'id':'park-garden','label':'Shaded garden','rect':[-104,-92,-52,-52],'kind':'park','benchCount':12},
          {'id':'garden-court','label':'Garden Row arrival','rect':[-32,80,32,100],'kind':'plaza','benchCount':8},
          {'id':'park-court','label':'Park Row arrival','rect':[-32,-100,32,-80],'kind':'plaza','benchCount':8}],
      'planting':{'resources':source['greeneryReuse'],'targetTreePositions':[[x,z] for x in [-96,-78,-60] for z in [-84,-64]]+[[34,-44],[50,-44],[34,-12],[50,-12]],
                  'collisionPolicy':'Root-ground each tree; no canopy, trunk or shrub in required road/door/bridge envelopes. Source bridge conflicts must be relocated with stable identities, not duplicated.'},
      'earthworks':[{'id':PREFIX+'B1-excavation','rect':[63,-49,129,49],'topY':0.1,'baseY':-3.75,
          'scope':'Matched visible/collision opening in Plaza_South and binational-land-16-32; new B1 slab top-3.2, slab0.35 and foundation reserve0.2. Retaining walls outside public routes, drainage and ventilation as authored service zones.',
          'gate':'No invisible original site slab or terrain may remain across B1 or ramps.'}],
      'optionalReserved':[{'id':'main-tower-reserve','rect':[-114,-142,-54,-114],'required':False,'status':'unprogrammed optional reserve; not a public unfinished area'},
                          {'id':'PK-B2','required':False,'status':'not designed; excluded from required public floors and capacity'}],
      'acceptance':{'offlinePlan':False,'nativeCollisionMovement':False,'multiplayerSaveReconnect':False,'performanceMeasured':False,'stagingVerified':False}}


def program(source, retail, site, parking, buildings):
    # Stable required identities only. No source/run time acceptance is inferred from this freeze.
    public_doors=[x['entry']['id'] for x in retail['units']]+[x['id'] for x in source['commonPorts']]
    for x in parking['connections']:
        if x.get('required',True) and x.get('kind')!='lobby-datum':public_doors.append(x['id'])
    vehicle_ports=[x['id']for x in parking['ports']if x['role']in ['two-way-vehicle-threshold','surface-overflow-and-drop-off-decision']]
    public_doors.extend(x['id']for x in parking['ports']if x['role']=='two-way-vehicle-threshold')
    vehicle_gates=[{'id':x['id']+'/height-gate','point':x['heightGate'],'decisionPoint':x['heightDecision'],
        'clearance':x['requiredHeightGateClearance'],'bypassPathId':x['forwardBypassPath']}for x in site['junctions']if x.get('heightGate')]
    public_doors.extend(x['id']for x in vehicle_gates)
    public_doors += [x['id'] for x in buildings.get('doors',[]) if x.get('required',True)]
    retail_routes=[];retail_interactions=[]
    for unit in retail['units']:
        for f in unit['fixtures']:
            if f.get('opening'):public_doors.append(f['opening']['id'])
            if f.get('interiorApproach'):retail_routes.append(f['interiorApproach']['id'])
            retail_routes.extend(p['id']for p in f.get('seatApproaches',[]))
            retail_interactions.extend(c['id']for c in f.get('components',[])if c.get('role')=='seat')
    public_doors.append(PREFIX+'upper-end-gallery/entry-01')
    floorids=['ground','upper']+parking['requiredFloorIds']+[x['id'] for x in buildings['floors']]
    gallery=read('gallery-routes.json')if(OUT/'gallery-routes.json').exists()else{'routes':[]}
    drive=read('site-drive.json')
    core_ids=[x['id']for x in source['verticalCirculation']]+[x['id']for x in buildings['connections']]
    for core in parking['cores']:
        core_ids.extend(x['id']for x in core.get('lifts',[]))
        for key in['mainStair','stair']:
            if core.get(key):core_ids.append(core[key]['id'])
    files=['source-audit.json','retail-baseline.json','retail-layouts.json','site.json','parking.json','buildings.json','gallery-routes.json','site-drive.json']
    return {'schemaVersion':1,'id':'main-mall-program-v1','centerId':'sd-plaza-bonita','status':'frozen-authoring-program-native-acceptance-open',
        'identityScope':'Existing qualified IDs remain unchanged. Bare unit, floor, parking and site IDs are scoped by centerId; persistence must store the pair without renaming original identities.',
        'binding':source['binding'],'requiredBaselineUnitIds':[x['unit'] for x in retail['units']],
        'requiredExpansionUnitIds':['NC01','NC02','NC03','SC01','SC02','SC03'],
        'requiredPublicFloorIds':floorids,'drawingFloorAliases':{'G':'ground','U':'upper'},'requiredParkingLevelIds':parking['requiredFloorIds'],
        'requiredPublicDoorOrOpeningIds':list(dict.fromkeys(public_doors)),
        'requiredConnectionIds':[x['id'] for x in site['paths']]+[x['id'] for x in site['roadTieIns']]+[x['id'] for x in source['verticalCirculation']]+[x['id'] for x in buildings.get('connections',[])]+[x['id'] for x in buildings['paths']]+[x['id'] for x in parking['paths']]+[x['id']for x in gallery['routes']]+retail_routes,
        'requiredVerticalCoreIds':core_ids,
        'requiredVehiclePortIds':vehicle_ports,'requiredVehicleGates':vehicle_gates,
        'requiredParkingRampIds':[x['id']for x in parking['ramps']],
        'requiredVehicleRouteIds':[x['id']for x in parking['vehicleRoutes']]+[x['id']for x in drive['vehicleRoutes']],
        'requiredCrossingIds':[x['id']for x in site['crossings']],
        'requiredRetailSeatIds':retail_interactions,
        'requiredEntertainmentIds':[x['id'] for x in buildings.get('activities',[])]+[PREFIX+'UW08/board-game-01'],
        'retailRules':{'baseline':46,'preserveFurnishedShops':16,'preserveEquippedFoodUnits':4,'infillShells':26,'addedFixedRetail':6,
                       'allRequiredRetail':52,'soleRotatingShop':'GW07','groundBicycleService':'GW10','upperAlterations':'UW04'},
        'requiredCounts':{'parkingBays':parking['capacity']['total'],'surfaceBays':len(site['surfaceStalls']),'dropoffBays':2,
                         'bowlingLanes':8,'arcadeStations':20,'karaokeRooms':6,'cinemas':4,'cinemaFixedSeats':544,'cinemaMobilityPlaces':8},
        'optionalExcluded':['PK-B2','main-site-tower','additional-tower-floors'],
        'implementationOrder':['Refresh active source/map/collision/native/deployed bindings and budgets.',
          'GE02 native fixed-shop door and fit-out pilot on its existing branch; GW03/UW03 and all public entrances.',
          'Shared instanced fixture resources and native-accepted modular repeats/ends/corners/entrances.',
          'Coordinated street elevations and source slab replacement, landscaped public site paths and three added buildings.',
          'B1 excavation, G and upper parking, ramp/column/edge collision, lift/stair controllers and gallery bridge.',
          'Functional entertainment, cross-floor multiplayer/save/reconnect and performance.',
          'Exact-revision staging capture and delivery; regional adaptations then a fresh all23-center integrated audit.'],
        'deliveryConditions':{'oneWorld':'binational_practice; existing south-bay-plaza-bonita-mall identity retained',
             'noCapIncrease':True,'requiresSectorAndFloorResidency':True,'nativePass':False,'stagingPass':False,'centerAccepted':False},
        'files':{n:digest(OUT/n) for n in files if(OUT/n).exists()}}


def merge_site_drive(site):
    if not(OUT/'site-drive.json').exists():return site
    drive=read('site-drive.json')
    replacements={x['id']:x for x in drive['paths']+drive['pedestrianPathOverrides']}
    site['paths']=[replacements.pop(x['id'],x)for x in site['paths']if x['id']not in drive['replacePathIds']or x['id']in replacements]+list(replacements.values())
    # Road profile overrides carry their original ownership and source support evidence.
    overrides={x['id']:x for x in drive['roadTieInOverrides']}
    site['roadTieIns']=[dict(x,**{k:v for k,v in overrides.get(x['id'],{}).items()if k!='id'})for x in site['roadTieIns']]
    site['dropoffBays']=drive['dropoffBays'];site['surfaceStalls']=drive['surfaceStalls']
    site['driveSurfaceSource']={'file':'site-drive.json','sha256':digest(OUT/'site-drive.json'),'surfaceIds':[x['id']for x in drive['surfaces']]}
    site['junctions']=drive['junctions'];site['crossings']=drive['crossings'];site['vehicleRouteConnections']=drive['routeConnections']
    site['vehiclePlanStatus']='Explicit lines/arcs and paved patches from site-drive.json replace schematic bends. Native driving and all parking manoeuvres remain open.'
    return site


def main():
    source=read('source-audit.json');baseline=read('retail-baseline.json')
    retail=retail_layouts(source,baseline);site=merge_site_drive(site_plan(source))
    write('retail-layouts.json',retail);write('site.json',site)
    if (OUT/'buildings.json').exists():write('program.json',program(source,retail,site,read('parking.json'),read('buildings.json')))
    print(json.dumps({'retail':retail['counts'],'sitePaths':len(site['paths']),'program':(OUT/'program.json').exists()}))


if __name__=='__main__':main()

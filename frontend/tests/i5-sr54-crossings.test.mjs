import {withSweetwaterGirders} from '../src/worldBuilder/generation/sweetwaterGirders.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {freewaySurfaceParts} from '../src/worldBuilder/generation/freewayPaint.ts';
import {parallel,sweetwaterFreewayPlan} from '../src/worldBuilder/generation/sweetwaterFreewayPlan.mjs';
import {sweetwaterChannel} from '../src/worldBuilder/generation/southBayCoast.mjs';
import {drawSweetwaterPlan} from '../../scripts/draw-sweetwater-freeway.mjs';

const assets = new URL('../../avenlab-server/src/assets/', import.meta.url);
const installed = JSON.parse(readFileSync(process.env.AVENSKY_COLLIDER_MAP ?? new URL('blocks/binational_practice_colliders.json', assets), 'utf8'));
const graph = JSON.parse(readFileSync(process.env.AVENSKY_NAVIGATION_MAP ?? new URL('navigation/binational_practice.json', assets), 'utf8'));
const objects = withSweetwaterGirders(installed.authored_layout.objects);
const names = new Map(objects.filter(object => object.id.startsWith('south-bay-')).map(object => [object.id, object.name]));
const lanes = graph.lanes.map(lane => names.get(lane.road));
const freewayNames = ['I-5 northbound', 'I-5 southbound'];

function cross(a, b, p) {
  return (b[0] - a[0]) * (p[2] - a[2]) - (b[2] - a[2]) * (p[0] - a[0]);
}

function roadFaces(name, matches=object=>names.get(object.id)===name) {
  const faces = [];
  for (const object of objects) {
    if (!object.solid || !matches(object) || object.terrain?.surface !== 'firm') continue;
    assert.equal(object.terrain.columns, 2, object.id);
    const angle = (object.yaw ?? 0) * Math.PI / 180;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    const points = object.terrain.points.map(point => {
      const [x, y, z] = point.map((n, axis) => n * object.size[axis]);
      const [tx, ty, tz] = object.position;
      return [tx + x * cos + z * sin, ty + y, tz - x * sin + z * cos];
    });
    for (let i = 0; i + 3 < points.length; i += 2) {
      faces.push([points[i], points[i + 2], points[i + 1]], [points[i + 1], points[i + 2], points[i + 3]]);
    }
  }
  return faces.filter(face => Math.abs(cross(...face)) > 1e-9);
}

// Both heights are affine over a shared triangle footprint. The minimum gap
// is attained at a vertex of the clipped polygon, including roadway edges.
function sharedPolygon(subject, clip) {
  let polygon = subject;
  const orientation = Math.sign(cross(...clip));
  for (let edge = 0; edge < 3 && polygon.length; edge++) {
    const a = clip[edge], b = clip[(edge + 1) % 3], input = polygon;
    polygon = [];
    for (let j = 0; j < input.length; j++) {
      const p = input[j], q = input[(j + 1) % input.length];
      const dp = orientation * cross(a, b, p), dq = orientation * cross(a, b, q);
      if (dp >= 0) polygon.push(p);
      if ((dp >= 0) !== (dq >= 0)) {
        const t = dp / (dp - dq);
        polygon.push(p.map((n, k) => n + t * (q[k] - n)));
      }
    }
  }
  return polygon;
}

function heightAt([a, b, c], point) {
  return (a[1] * cross(b, c, point) + b[1] * cross(c, a, point) + c[1] * cross(a, b, point)) / cross(a, b, c);
}

function crossingClearance(upper, lower) {
  return overlapHeight(roadFaces(upper), lower);
}

function overlapHeight(upper, lower) {
  let area = 0, minimum = Infinity;
  for (const top of upper) {
    for (const bottom of lower) {
      const polygon = sharedPolygon(top, bottom);
      let sharedArea = 0;
      for (let i = 1; i + 1 < polygon.length; i++) sharedArea += Math.abs(cross(polygon[0], polygon[i], polygon[i + 1])) / 2;
      if (sharedArea < 1e-6) continue;
      area += sharedArea;
      for (const vertex of polygon) minimum = Math.min(minimum, heightAt(top, vertex) - heightAt(bottom, vertex));
    }
  }
  return { area, minimum };
}

for (const freeway of freewayNames) {
  test('H Street spans ' + freeway + ' with the local road on top', t => {
    const { area, minimum } = crossingClearance('H Street', roadFaces(freeway));
    assert.ok(area > 5, 'Missing road overlap: ' + area + ' square metres');
    assert.ok(minimum >= 5, 'Minimum H Street surface above ' + freeway + ': ' + minimum + ' m');
    t.diagnostic('Minimum pavement-to-pavement separation ' + minimum.toFixed(3) + ' m');
  });
}

test('H Street does not turn directly onto either I-5 carriageway at the bridge', () => {
  for (const road of ['H Street', ...freewayNames]) assert.ok(lanes.includes(road), 'Missing navigation lanes for ' + road);
  for (const [index, lane] of graph.lanes.entries()) {
    for (const next of lane.next) {
      const a = lanes[index], b = lanes[next];
      assert.ok(!(a === 'H Street' && freewayNames.includes(b) || b === 'H Street' && freewayNames.includes(a)),
        'False bridge turn between ' + a + ' and ' + b + ' at lane ' + index);
    }
  }
});

test('only the intended shoulders coincide at the west fork and E Street merge', () => {
  const surface=id=>roadFaces(null,o=>new RegExp('^south-bay-'+id+'-[0-9]+-[0-9]+$').test(o.id));
  const exit=surface('ramp-i5-e-street'), spur=surface('ramp-sr54-e-street');
  const landing=surface('ramp-sr54-i5-landing'), h=surface('ramp-h-i5-off-s');
  for(const deck of [exit,landing]) {
    for(const seam of [overlapHeight(deck,spur),overlapHeight(spur,deck)])
      assert.ok(seam.area>100 && seam.minimum>=-.005,'Split or merge has a step or a gap');
  }
  assert.equal(overlapHeight(landing,surface('i5-south-braid')).area,0);
  for(const early of [exit,landing,spur,surface('ramp-e-street-signal')]) {
    assert.ok(early.length && h.length);
    assert.equal(overlapHeight(h,early).area,0,'H Street must leave after the E Street crossing');
  }
  for(const id of ['i5-south-3','i5-south-taper']) {
    const crossing=overlapHeight(surface('ramp-e-street-signal'),surface(id));
    assert.ok(crossing.area>100 && crossing.minimum>7,'Shared E Street approach touches the mainline');
  }
});

const movements = [
  ['I-5 northbound', 'SR-54 eastbound'],
  ['I-5 southbound', 'SR-54 eastbound'],
  ['SR-54 westbound', 'I-5 northbound'],
  ['SR-54 westbound', 'I-5 southbound'],
];
const connectorName = ([entry, exit]) => entry + ' → ' + exit;
const interchange = new Set([...movements.flat(), ...movements.map(connectorName)]);
const permitted = new Map();
for (const movement of movements) {
  const [entry, exit] = movement, ramp = connectorName(movement);
  if (!permitted.has(entry)) permitted.set(entry, new Set());
  permitted.get(entry).add(ramp);
  permitted.set(ramp, new Set([exit]));
}

test('overlapping I-5/SR-54 carriageways and connectors keep their permitted directed turns', () => {
  for (const [index, lane] of graph.lanes.entries()) {
    const from = lanes[index];
    if (!interchange.has(from)) continue;
    for (const next of lane.next) {
      const to = lanes[next];
      if (from !== to && interchange.has(to)) {
        assert.ok(permitted.get(from)?.has(to), 'False interchange turn: ' + from + ' → ' + to + ' at lane ' + index);
      }
    }
  }
});

for (const movement of movements) {
  const [entry, exit] = movement, ramp = connectorName(movement);
  test('travel from ' + entry + ' through its connector to ' + exit, () => {
    const queue = [];
    for (const [index, lane] of graph.lanes.entries()) {
      if (lanes[index] === entry) queue.push(...lane.next.filter(next => lanes[next] === ramp));
    }
    const visited = new Set(queue);
    for (let i = 0; i < queue.length; i++) {
      for (const next of graph.lanes[queue[i]].next) {
        if (lanes[next] === exit) return;
        if (lanes[next] !== ramp || visited.has(next)) continue;
        visited.add(next);
        queue.push(next);
      }
    }
    assert.fail('No continuous directed path using ' + ramp);
  });
}

const eStreet = 'E Street';
const westToE = 'SR-54 west exit 8B to E Street';
const approach = 'E Street northbound entrance';
const northBranch = 'E Street to I-5 north';
const eastBranch = 'E Street to SR-54 east';
const exit9 = connectorName(movements[0]);
const exit8B = 'I-5 south exit 8B to E Street';
const returnToSouth = connectorName(movements[3]);

// Check the visible concrete too. The underside of each inclined box is
// an affine plane in world space. The girders have no wheel contact mesh.
function girderFaces(id) {
  const triangles = [];
  for (const o of objects) {
    if (!o.id.startsWith('south-bay-river-girder-' + id + '-')) continue;
    const angle = o.yaw * Math.PI/180, c = Math.cos(angle), s = Math.sin(angle);
    for (const p of freewaySurfaceParts(o)) {
      const [a,b,d,e] = [[-.5,-.5],[.5,-.5],[-.5,.5],[.5,.5]].map(([u,v]) => {
        const x = (p.position[0]+u*p.size[0])*o.size[0];
        const y = (p.position[1]-p.size[1]/2+u*(p.rise??0))*o.size[1];
        const z = (p.position[2]+v*p.size[2])*o.size[2];
        return [o.position[0]+x*c+z*s, o.position[1]+y, o.position[2]-x*s+z*c];
      });
      triangles.push([a,b,d],[d,b,e]);
    }
  }
  return triangles;
}

test('Exit 8B climbs under SR-54 east and then over the same return that tops Exit 9', t => {
  for (const [upper, id, lower] of [
    ['SR-54 eastbound','sr54-east-1',exit8B],
    [exit8B,'ramp-i5-e-street',returnToSouth],
    [returnToSouth,'ramp-i5-sr54-4',connectorName(movements[1])],
  ]) {
    const bottom = roadFaces(lower);
    const decks = crossingClearance(upper,bottom);
    const soffit = overlapHeight(girderFaces(id),bottom);
    assert.ok(decks.area>100 && decks.minimum>6, upper+' missing or too low over '+lower);
    assert.ok(soffit.area>100 && soffit.minimum>=5.18, id+' clearance '+soffit.minimum);
    t.diagnostic(upper+' over '+lower+' · minimum underside '+soffit.minimum.toFixed(3)+' m');
  }
  const branch = roadFaces(exit8B), through = roadFaces(null,o=>o.id.startsWith('south-bay-i5-south-braid-'));
  for (const gap of [overlapHeight(branch,through),overlapHeight(through,branch)]) {
    assert.ok(gap.minimum>=-.03, 'Diverging shoulders rise through each other');
  }
});

for (const [upper, under] of [
  [eStreet, 'I-5 northbound'], [eStreet, 'I-5 southbound'],
  [northBranch, exit9], ['SR-54 eastbound', northBranch],
  [connectorName(movements[3]), connectorName(movements[1])],
]) {
  test(upper + ' crosses above ' + under + ' on its own deck', () => {
    const { area, minimum } = crossingClearance(upper, roadFaces(under));
    assert.ok(area > 5, 'Missing road overlap: ' + area + ' square metres');
    assert.ok(minimum >= 5, 'Insufficient deck separation between ' + upper + ' and ' + under + ': ' + minimum + ' m');
  });
}

test('SR-54 west stays on the other bank from the E Street northbound entrance', () => {
  assert.equal(crossingClearance('SR-54 westbound', roadFaces(northBranch)).area,0);
});
const westApproach = 'West local approach to E Street';
const eastApproach = 'East local approach to E Street';

function followsRoads(path) {
  const queue = [], seen = new Set();
  for (const [i, name] of lanes.entries()) if (name === path[0]) queue.push([i, 0]);
  for (let i = 0; i < queue.length; i++) {
    const [lane, step] = queue[i];
    if (seen.has(lane)) continue;
    seen.add(lane);
    for (const next of graph.lanes[lane].next) {
      if (lanes[next] === path[step]) queue.push([next, step]);
      if (lanes[next] !== path[step + 1]) continue;
      if (step + 1 === path.length - 1) return true;
      queue.push([next, step + 1]);
    }
  }
  return false;
}

test('both local approaches to E Street reach each signed destination', () => {
  for (const entry of [['H Street', westApproach, eStreet], ['E Street / Bonita Road', eastApproach]]) {
    for (const exit of [[northBranch, 'I-5 northbound'], [eastBranch, exit9, 'SR-54 eastbound']]) {
      const path = [...entry, approach, ...exit];
      assert.ok(followsRoads(path), 'Missing directed movement: ' + path.join(' → '));
    }
  }
});

test('Both signed E Street turns can be reached from the southbound freeway', () => {
  assert.ok(followsRoads(['SR-54 westbound',returnToSouth,westToE,exit8B,westApproach]));
  for (const turn of [eStreet,westApproach]) assert.ok(followsRoads(['I-5 southbound',exit8B,turn]),turn);
});

test('E Street reaches southbound I-5 through the H Street entrance', () => {
  const path = [eStreet, westApproach, 'I-5 southbound entry from H Street', 'I-5 southbound'];
  assert.ok(followsRoads(path), 'Missing surface-road access to southbound I-5: ' + path.join(' → '));
});

test('E Street and its two branches have only the intended interchange connections', () => {
  const eRoads = new Set([eStreet, approach, northBranch, eastBranch, exit8B,westToE]);
  const allowed = new Map([
    [returnToSouth,new Set([westToE])],[westToE,new Set([exit8B])],
    ['I-5 southbound',new Set([exit8B])], [exit8B,new Set([eStreet])],
    [eStreet, new Set([approach])], [approach, new Set([northBranch, eastBranch])],
    [northBranch, new Set(['I-5 northbound'])], [eastBranch, new Set([exit9])],
  ]);
  for (const [idx, lane] of graph.lanes.entries()) {
    const from = lanes[idx];
    for (const next of lane.next) {
      const to = lanes[next];
      if (from === to || !(eRoads.has(from) || eRoads.has(to))) continue;
      if (!(eRoads.has(from) || interchange.has(from)) || !(eRoads.has(to) || interchange.has(to))) continue;
      assert.ok(allowed.get(from)?.has(to), 'False E Street turn: ' + from + ' → ' + to + ' at lane ' + idx);
    }
  }
});

const jStreet = 'J Street / Marina Parkway';
const jWest = 'West local approach to J Street';
const jEast = 'East local approach to J Street';
const jDecks = [...freewayNames, 'I-5 southbound entry from H Street', 'I-5 northbound exit to H Street'];

test('four supported decks clear the full J Street undercrossing', () => {
  const lower = roadFaces(jStreet);
  assert.ok(lower.length);
  for (const upper of jDecks) {
    const gap = crossingClearance(upper,lower);
    assert.ok(gap.area > 60 && gap.minimum >= 5.5, upper+' over J '+JSON.stringify(gap));
  }
  for (const [i,lane] of graph.lanes.entries()) for (const next of lane.next) {
    const a=lanes[i],b=lanes[next];
    assert.ok(!(a===jStreet && jDecks.includes(b) || b===jStreet && jDecks.includes(a)), 'False turn at J Street');
  }
  for (const path of [[jWest,jStreet,jEast,'H Street'],['H Street',jEast,jStreet,jWest]]) {
    assert.ok(followsRoads(path),'Missing J Street surface path '+path.join(' → '));
  }
});

test('the full J Street crossing meets the reserved Blue Line railhead at grade', () => {
  // Southern reservation segment, full 10 m track width. The east local
  // connection stays on the far side of the railway.
  const len=Math.hypot(55,80), nx=80/len*5, nz=-55/len*5;
  const [a,b,c,d]=[[630,1420],[575,1340]].flatMap(([x,z])=>[[x-nx,2,z-nz],[x+nx,2,z+nz]]);
  const rail=[[a,c,b],[b,c,d]];
  let area=0;
  for (const road of roadFaces(jStreet)) for(const track of rail) {
    const p=sharedPolygon(road,track);
    for(let i=1;i+1<p.length;i++) area+=Math.abs(cross(p[0],p[i],p[i+1]))/2;
    for(const vertex of p) assert.ok(Math.abs(heightAt(road,vertex)-2)<.015,'J Street lip at reserved railhead');
  }
  assert.ok(area>100);
  for(const local of [jWest,jEast]) assert.equal(crossingClearance(local,rail).area,0);
});

function solidFootprint(object) {
  const [x,y,z]=object.position,[w,h,d]=object.size, angle=object.yaw*Math.PI/180;
  const cos=Math.cos(angle),sin=Math.sin(angle),rise=(object.parts[0].rise??0)*h;
  const corners=[[-1,-1],[-1,1],[1,-1],[1,1]].map(([u,v])=>[
    x+u*w*cos/2+v*d*sin/2,y+h+u*rise/2,z-u*w*sin/2+v*d*cos/2]);
  return [[corners[0],corners[1],corners[2]],[corners[2],corners[1],corners[3]]];
}

test('J Street earth fill stays dry and below the driving surface; piers leave the lower roadway open', () => {
  const fills=objects.filter(o=>o.id.startsWith('south-bay-j-fill-'));
  const piers=objects.filter(o=>o.id.startsWith('south-bay-pier-j-'));
  assert.equal(fills.length,20);
  assert.equal(piers.length,8);
  for(const fill of fills) {
    const roof=solidFootprint(fill);
    assert.ok(fill.solid && roof.flat().every(p=>p[1]>.4),fill.id+' is submerged');
    const owner=fill.id.includes('-j-street-east-')?jEast:fill.id.includes('-j-street-west-')?jWest:jStreet;
    const gap=crossingClearance(owner,roof);
    assert.ok(gap.area>.1 && gap.minimum >= .12,fill.id+' protrudes into '+owner);
  }
  for(const pier of piers) assert.equal(crossingClearance(jStreet,solidFootprint(pier)).area,0,pier.id);
});

test('J pavement and its fill stay clear of all retained Silver Strand sections', () => {
  const strand=roadFaces(null, object=>object.id.startsWith('bay-strand-'));
  assert.ok(strand.length,'Silver Strand must be present in the installed world');
  for(const name of [jWest,jStreet,jEast]) assert.equal(crossingClearance(name,strand).area,0,name);
  const fills=objects.filter(object=>object.id.startsWith('south-bay-j-fill-'));
  for(const fill of fills) for(const roof of solidFootprint(fill)) for(const face of strand) {
    const p=sharedPolygon(roof,face);
    let area=0;
    for(let i=1;i+1<p.length;i++) area+=Math.abs(cross(p[0],p[i],p[i+1]))/2;
    assert.ok(area < 1e-6,fill.id+' intrudes into the retained Silver Strand');
  }
});

test('both J surface approaches physically meet H without a step at the legal turn', () => {
  for(const name of [jWest,jEast]) {
    const above=crossingClearance(name,roadFaces('H Street'));
    const below=crossingClearance('H Street',roadFaces(name));
    assert.ok(above.area>12 && below.area>12,name+' misses H Street');
    assert.ok(above.minimum>=-.03 && below.minimum>=-.03,name+' has a lip at H Street');
  }
});

// This describes the replacement geometry. Keep installed navigation tests
// above independent until the roads, pier locations and routing ship together.
test('SR-54 plan reserves four travel lanes and both shoulders on each dry riverbank',()=>{
  const {east,west,main,approach}=sweetwaterFreewayPlan();
  assert.equal(main.laneCenters.length,4);
  assert.equal(approach.through,4);
  assert.equal(approach.auxiliary,2);
  assert.equal(approach.laneCenters.length,6);
  for(const section of [main,approach]){
    assert.ok(section.inside>0 && section.outside>0);
    assert.ok(Math.abs(section.width-section.inside-section.outside-
      section.laneCenters.length*section.laneWidth)<1e-6);
  }
  // Check both pavement edges against the original survey, independently
  // of the smoothed reference curve and its normal calculation.
  for(const [sign,road] of [[1,east],[-1,west]]){
    assert.ok(sign*(road.at(-1)[0]-road[0][0])>1000);
    for(const side of [-1,1])for(const [x,,z] of parallel(road,side*main.width/2)){
      let distance=Infinity,bank=0;
      for(let i=1;i<sweetwaterChannel.length;i++){
        const [a,b]=sweetwaterChannel[i-1],dx=sweetwaterChannel[i][0]-a,dz=sweetwaterChannel[i][1]-b;
        const t=Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz)));
        const d=Math.hypot(x-a-t*dx,z-b-t*dz);
        if(d<distance){distance=d;bank=Math.sign(dx*(z-b)-dz*(x-a));}
      }
      assert.ok(distance>38 && bank===sign,'Road or shoulder in channel at '+[x,z]);
    }
  }
});

test('SR-54 west divides into a two-lane high bridge and a separate hill climb and descent',t=>{
  const {routes,branch,west,east,main}=sweetwaterFreewayPlan();
  const byId=Object.fromEntries(routes.map(r=>[r.id,r]));
  const high=byId['54W-5S'],hill=byId['54W-5N'],low=byId['5S-54E'];
  assert.deepEqual(routes.map(r=>[r.from,r.to]).sort(),[
    ['54W','5N'],['54W','5S'],['5N','54E'],['5S','54E']]);
  assert.equal(high.level,3);
  assert.equal(low.level,2);
  assert.equal(hill.form,'hill');
  assert.equal(branch.laneCenters.length,2);
  assert.deepEqual([...high.pair,...hill.pair],[1,2,3,4]);
  const top=r=>Math.max(...r.points.map(p=>p[1]));
  assert.ok(top(high)>top(low)&&top(high)>top(hill));
  const crest=hill.points.findIndex(p=>p[1]===top(hill));
  assert.ok(crest>0 && crest<hill.points.length-1);
  assert.ok(top(hill)>hill.points[0][1]+3 && top(hill)>hill.points.at(-1)[1]+5);
  for(const r of routes){
    const inbound=r.from==='54W',mainRoad=inbound?west:east;
    const offset=main.laneCenters[r.pair[0]-1]+branch.laneWidth/2;
    const socket=parallel(mainRoad,offset).at(inbound?-1:0);
    assert.deepEqual(r.points.at(inbound?0:-1),socket);
    for(let i=1;i<r.points.length;i++){
      const [x,y,z]=r.points[i], [a,b,c]=r.points[i-1], d=Math.hypot(x-a,z-c);
      assert.ok(d>0 && Math.abs(y-b)<=.08*d+1e-6,r.id+' grade');
      if(r===hill)assert.ok(i<=crest?y>=b:y<=b,'Secondary hill or dip');
    }
  }
  const faces=r=>{
    const left=parallel(r.points,-branch.width/2),right=parallel(r.points,branch.width/2);
    return left.slice(1).flatMap((p,i)=>[[left[i],p,right[i]],[right[i],p,right[i+1]]]);
  };
  const lower=faces(low);
  let gap=Infinity;
  for(const a of faces(high))for(const b of lower){
    if(Math.abs(a[0][0]-b[0][0])>40||Math.abs(a[0][2]-b[0][2])>40)continue;
    for(const p of sharedPolygon(a,b))gap=Math.min(gap,heightAt(a,p)-heightAt(b,p));
  }
  assert.ok(Number.isFinite(gap)&&gap>=6,'Missing or conflicting flyover crossing');
  t.diagnostic('Proposed minimum pavement separation '+gap.toFixed(2)+' game metres');
});

test('the published SR-54 design diagram matches the plan and installed shoreline',()=>{
  const svg=new URL('../../docs/world-builder/sweetwater-freeway-plan.svg',import.meta.url);
  assert.ok(drawSweetwaterPlan(objects)===readFileSync(svg,'utf8'),'Run node scripts/draw-sweetwater-freeway.mjs');
});

test('the high westbound return eases into its turn, crest and southbound landing',t=>{
  const plan=sweetwaterFreewayPlan();
  const points=plan.routes.find(r=>r.id==='54W-5S').points;
  let minRadius=Infinity,peakChange=0,grade=0;
  for(let i=1;i<points.length;i++){
    const [x,y,z]=points[i-1],[u,h,v]=points[i];
    const a=u-x,b=v-z,length=Math.hypot(a,b);
    const nextGrade=(h-y)/length;
    peakChange=Math.max(peakChange,Math.abs(nextGrade-grade));
    grade=nextGrade;
    if(i===points.length-1)break;
    const [r,,s]=points[i+1],dx=r-u,dz=s-v;
    const twiceArea=Math.abs(a*dz-b*dx);
    if(twiceArea>1e-10)minRadius=Math.min(minRadius,
      length*Math.hypot(dx,dz)*Math.hypot(r-x,s-z)/(2*twiceArea));
  }
  const guide=plan.southGuide,index=guide.findIndex(p=>p[2]===1113);
  const end=points.at(-1),prev=points.at(-2),a=guide[index-1],b=guide[index+1];
  const dot=(end[0]-prev[0])*(b[0]-a[0])+(end[2]-prev[2])*(b[2]-a[2]);
  const angle=dot/(Math.hypot(end[0]-prev[0],end[2]-prev[2])*Math.hypot(b[0]-a[0],b[2]-a[2]));
  assert.ok(angle>Math.cos(Math.PI/180),'Do not kink at the I-5 south merge');
  assert.ok(Number.isFinite(minRadius)&&minRadius>72,'High return tightens back into the old hook');
  assert.ok(peakChange<.003 && Math.abs(grade)<.002,'Abrupt grade change or sloped terminal');
  t.diagnostic('Minimum radius '+minRadius.toFixed(2)+' m, largest grade change '+(100*peakChange).toFixed(3)+' percentage points');
});

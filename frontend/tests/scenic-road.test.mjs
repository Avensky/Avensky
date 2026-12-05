import assert from 'node:assert/strict';
import test from 'node:test';
import { emptyLayout } from '../src/worldBuilder/document/layoutDocument.ts';
import { excavationRun } from '../src/worldBuilder/generation/excavationProfile.ts';
import { carveScenicRoad, scenicPath, scenicPresets } from '../src/worldBuilder/generation/scenicRoad.ts';
import { railObjects } from '../src/worldBuilder/fences/railRuns.ts';
import { buildDrivingMap } from '../src/navigation/lanes/drivingLanes.ts';
import { autoRoad, roadSurvey } from '../src/worldBuilder/generation/autoRoad.ts';
import { terrainPatch } from '../src/worldBuilder/document/terrainGrid.ts';
import { colliderBox } from '../src/worldBuilder/generation/excavation.ts';

const blank = () => ({ ...emptyLayout('tester'), base: 'replace', repeat: false, ground: false });
const options = (points, kind = 'road') => ({
  kind, points, width: 9, shoulder: 1.5, height: 7, depth: 4, resolution: 2, rails: true, waterfall: false,
});
const close = (a, b) => assert.ok(Math.abs(a-b) < 1e-7, a + ' ≠ ' + b);
const match = (p, q) => p.forEach((v, i) => close(v, q[i]));
const direction = (a, b) => Math.atan2(b[0]-a[0], b[2]-a[2])*180/Math.PI;

test('scenic curves preserve distance, mirrored turns, level joins and average grade', () => {
  for (const [shape, { length, bend, grade }] of Object.entries(scenicPresets)) {
    const points = scenicPath(shape, length, bend, [0, 12, 0], 0, grade);
    const opposite = scenicPath(shape, length, -bend, [0, 12, 0], 0, -grade);
    close(points.at(-1)[1], 12 + length*grade/100);
    close(direction(points[0], points[1]), 0);
    close(direction(points.at(-2), points.at(-1)), shape === 'hillside' ? 0 : bend);
    close(points[0][1], points[1][1]);
    close(points.at(-1)[1], points.at(-2)[1]);
    let heading = 0;
    for (const [i, [x, y, z]] of points.entries()) {
      match(opposite[i], [-x, 24-y, z]);
      if (!i) continue;
      const [u, v, w] = points[i-1], step = Math.hypot(x-u, z-w);
      close(step, length/(points.length-1));
      assert.ok(y >= v && (y-v)/step <= .3);
      const turn = direction(points[i-1], points[i]);
      assert.ok(Math.abs(turn-heading) <= 6);
      heading = turn;
    }
  }
});

test('road, tunnel and underpass join into one two-way route with painted physical grades and fitted rails', () => {
  let doc = blank(), origin = [0, 0, 0];
  const ids = [], tips = new Map();
  for (const [shape, length, bend, yaw, grade, kind] of [
    ['sweep', 120, 60, 0, 4, 'road'],
    ['hillside', 180, -60, 60, -6, 'tunnel'],
    ['hairpin', 180, 180, 60, 4, 'underpass'],
  ]) {
    const points = scenicPath(shape, length, bend, origin, yaw, grade);
    const { doc: next, clearance, obstructions, shapes } = carveScenicRoad(doc, options(points, kind));
    assert.deepEqual(obstructions, []);
    assert.equal(shapes, railObjects(next.objects).length, "one collider per slab, wall, roof or fitted panel");
    const added = next.objects.slice(doc.objects.length);
    const count = points.length-1;
    assert.equal(clearance.length, count);
    assert.equal(added.filter(o => o.piece === 'excavated-tunnel-roof' && o.solid).length, kind === 'road' ? 0 : count);
    const floors = added.filter(o => o.piece === 'excavated-road');
    assert.equal(floors.length, count);
    floors.forEach((floor, i) => {
      ids.push(floor.id);
      const { a, b, width } = excavationRun(floor);
      match(a, points[i]); match(b, points[i+1]); close(width, 12);
      assert.equal(floor.parts.length, 5);
      assert.ok(floor.parts.slice(1).every(p => !p.solid && Math.abs((p.rise??0)/p.size[0] - (floor.parts[0].rise??0))<1e-8));
    });
    const panels = railObjects(added).filter(o => o.piece === 'highway-guardrail');
    assert.ok(panels.length >= 2*count);
    assert.equal(new Set(panels.map(o => o.id)).size, panels.length);
    assert.ok(panels.every(o => o.id.startsWith('@') && o.destruction.enabled && o.solid && o.size[0] <= 3.601));
    // Mitered runs touch in 3D on both sides of every join, including
    // transitions between independently applied road and tunnel sections.
    for (const run of added.filter(o => o.piece === 'highway-guardrail')) {
      const side = run.id.endsWith('-left') ? -1 : 1;
      const angle = run.yaw * Math.PI/180;
      const delta = [Math.cos(angle)*run.size[0], run.parts[0].rise*run.size[1], -Math.sin(angle)*run.size[0]];
      const end = sign => run.position.map((v, i) => v + sign * delta[i]/2);
      match(end(-1), tips.get(side) ?? [side*6.3, 0, 0]);
      tips.set(side, end(1));
    }
    doc = next;
    origin = points.at(-1);
  }
  const { lanes } = buildDrivingMap(doc.objects);
  assert.equal(lanes.length, 2*ids.length);
  const inbound = new Set(lanes.flatMap(l => l.next));
  const starts = lanes.filter((_, i) => !inbound.has(i));
  assert.equal(starts.length, 2);
  for (let lane of starts) {
    const order = lane.road === ids[0] ? ids : ids.toReversed();
    for (const [i, id] of order.entries()) {
      assert.equal(lane.road, id);
      assert.equal(lane.next.length, i === order.length-1 ? 0 : 1);
      lane = lanes[lane.next[0]];
    }
  }
});

test('scenic validation rejects impossible geometry and leaves structural walls intact without rails', () => {
  const origin = [0, 0, 0];
  const doc = blank();
  assert.throws(() => scenicPath('hillside', 120, 91, origin, 0, 4), /90°/);
  assert.throws(() => scenicPath('sweep', 24, 60, origin, 0, 4), /48/);
  assert.throws(() => scenicPath('sweep', 120, 60, origin, 0, -19), /grade/);
  assert.throws(() => scenicPath('sweep', 120, 60, origin, NaN, 0), /heading/);
  assert.throws(() => carveScenicRoad(doc, options([origin, origin])), /apart/);
  const sharp = scenicPath('hairpin', 48, 180, origin, 0, 0);
  assert.throws(() => carveScenicRoad(doc, options(sharp)), /too tight/);
  const points = scenicPath('sweep', 384, 60, origin, 15, 18);
  assert.throws(() => carveScenicRoad(doc, options(points, 'canal')), /driving route/);
  const result = carveScenicRoad(doc, { ...options(points, 'tunnel'), rails: false });
  assert.equal(doc.objects.length, 0);
  assert.equal(result.doc.objects.filter(o => o.piece === 'excavated-retaining-wall').length, 2*(points.length-1));
  assert.equal(result.doc.objects.some(o => o.piece === 'highway-guardrail'), false);
  close(result.length, 384);
});


test('the survey joins free pins to an open end and continues in both directions', () => {
  const doc = emptyLayout("test");
  const first = autoRoad(doc,[0,0],[0,120],2);
  assert.equal(first.style,"Direct");
  const second = autoRoad(first.doc,[2,121],[0,230],2);
  match(second.points[0],[0,2,120]);
  match(second.points.at(-1),[0,2,230]);
  const graph = buildDrivingMap(second.doc.objects);
  assert.equal(roadSurvey(graph).sockets.length,2);
  assert.equal(graph.lanes.filter(l=>!l.next.length).length,2);
  assert.equal(doc.objects.length,0);
  assert.throws(()=>autoRoad(doc,[0,0],[0,10],0),/48/);
  assert.throws(()=>autoRoad(doc,[0,0],[0,400],0),/384/);
  assert.throws(()=>autoRoad(blank(),[0,0],[0,120],0),/terrain/);
});

test('an 18% hillside gets two hairpins, eased approaches, earthen shoulders and continuous lanes', () => {
  const axis=Array.from({length:33},(_,i)=>(i-16)*10);
  const hill=terrainPatch("steep","Slope",axis.map(z=>axis.map(x=>[x,.18*z,z])),"#667744");
  const doc={...blank(),objects:[hill]};
  const before=JSON.stringify(doc);
  for (const [a,b] of [[0,90],[90,0]]) {
    const result=autoRoad(doc,[0,a],[0,b],0);
    const {points,peak,style}=result;
    assert.equal(style,"Switchbacks");
    assert.ok(peak<=12 && result.length<=384);
    match(points[0],[0,a*.18,a]);
    match(points.at(-1),[0,b*.18,b]);
    close(points[0][1],points[1][1]);
    close(points.at(-1)[1],points.at(-2)[1]);
    assert.ok(points.some(p=>p[0]>30) && points.some(p=>p[0]<-30));
    for (let i=1;i<points.length;i++) {
      const [x,y,z]=points[i], [u,v,w]=points[i-1];
      assert.ok(Math.abs(y-v)<=.120001*Math.hypot(x-u,z-w));
    }
    assert.ok(result.doc.objects.some(o=>o.terrain?.surface==="dirt"));
    assert.equal(result.changed,1);
    const {lanes}=buildDrivingMap(result.doc.objects);
    assert.equal(lanes.length,2*(points.length-1));
    assert.equal(lanes.filter(l=>!l.next.length).length,2);
  }
  assert.equal(JSON.stringify(doc),before);
  assert.throws(()=>autoRoad({...doc,objects:[{...hill,locked:true}]},[0,0],[0,90],0),/locked/);
});

test('survey goes around an obstruction, rejects flooded land and preserves the original layout', () => {
  const wall=colliderBox("house","building",[0,0,75],[12,8,12]);
  const doc={...emptyLayout("test"),objects:[wall]};
  const route=autoRoad(doc,[0,0],[0,150],0);
  assert.equal(route.style,"Contour");
  assert.deepEqual(route.obstructions,[]);
  assert.equal(doc.objects.length,1);
  const lake=colliderBox("lake","coastal-water-visual",[0,-1,75],[400,1,30],"#224466",0,false);
  assert.throws(()=>autoRoad({...doc,objects:[lake]},[0,0],[0,150],0),/land route/);
});

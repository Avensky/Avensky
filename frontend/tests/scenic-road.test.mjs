import assert from 'node:assert/strict';
import test from 'node:test';
import { emptyLayout } from '../src/worldBuilder/document/layoutDocument.ts';
import { excavationRun } from '../src/worldBuilder/generation/excavationProfile.ts';
import { carveScenicRoad, scenicPath, scenicPresets } from '../src/worldBuilder/generation/scenicRoad.ts';
import { railObjects } from '../src/worldBuilder/fences/railRuns.ts';
import { buildDrivingMap } from '../src/navigation/lanes/drivingLanes.ts';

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

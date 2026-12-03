import assert from 'node:assert/strict';
import test from 'node:test';
import { buildDrivingMap } from '../src/navigation/lanes/drivingLanes.ts';
import { partTransform } from '../src/worldBuilder/document/layoutDocument.ts';
import { excavationRun } from '../src/worldBuilder/generation/excavationProfile.ts';
import { harborLoop } from '../src/worldBuilder/generation/harborLoop.ts';

const { objects } = harborLoop();
const overlook = objects.filter(o => o.id.startsWith('overlook-'));
// Sample the actual exported solids, including the shear on an inclined box.
const solids = objects.filter(o => o.solid && o.position[0] < -400).flatMap(o =>
  o.parts.filter(p => p.shape === 'box' && p.solid !== false).map(p => {
    const { position: [x, y, z], size: [w, h, d], yaw } = partTransform(o, p);
    const c = Math.cos(yaw), s = Math.sin(yaw), slope = (p.rise ?? 0) * o.size[1] / w;
    return (px, py, pz) => {
      const u = c * (px - x) - s * (pz - z), v = s * (px - x) + c * (pz - z);
      return Math.abs(u) <= w / 2 + 1e-6 && Math.abs(v) <= d / 2 + 1e-6 &&
        Math.abs(py - y - u * slope) <= h / 2 + 1e-6;
    };
  }));
const occupied = (x, y, z) => solids.some(contains => contains(x, y, z));

test('both lookout approaches ease into a level crest with wheel support, clearance and edge protection', () => {
  for (const end of ['south', 'north']) {
    let previousHeight = 0, previousGrade = 0;
    for (const road of overlook.filter(o => o.id.startsWith(`overlook-${end}-grade-`))) {
      const { a, b } = excavationRun(road);
      const grade = (b[1] - a[1]) / Math.abs(b[2] - a[2]);
      assert.ok(Math.abs(a[1] - previousHeight) < 1e-6);
      assert.ok(grade > 0 && grade <= .15 + 1e-6);
      assert.ok(Math.abs(grade - previousGrade) < .026);
      for (const t of [0, .25, .5, .75, 1]) {
        const y = a[1] + t * (b[1] - a[1]), z = a[2] + t * (b[2] - a[2]);
        for (const x of [-616, -612.5, -607.5, -604]) {
          assert.ok(occupied(x, y - .08, z));
          assert.ok(!occupied(x, y + .02, z) && !occupied(x, y + 2, z));
        }
        for (const x of [-617.8, -602.2]) assert.ok(occupied(x, y + .55, z));
      }
      previousGrade = grade;
      previousHeight = b[1];
    }
    assert.ok(Math.abs(previousHeight - 21) < 1e-6 && previousGrade < .02);
  }
});

test('turnout is level, protected and has a clear view of the passenger liner', () => {
  for (let z = -18; z <= 18; z += 3) {
    for (let x = -633; x <= -603; x += 2) {
      assert.ok(occupied(x, 20.9, z));
      assert.ok(!occupied(x, 21.1, z) && !occupied(x, 23, z));
    }
    assert.ok(occupied(-633.8, 21.5, z));
  }
  const [shipX, , shipZ] = objects.find(o => o.id === 'headland-liner').position;
  assert.ok(occupied(shipX, 10, shipZ));
  // Stop 25 metres short of the center, before the near side of the hull.
  const steps = Math.floor(Math.hypot(shipX + 631, shipZ + 8));
  for (let step = 0; step < steps - 25; step++) {
    const t = step / steps;
    assert.ok(!occupied(-631 + (shipX + 631) * t, 23 - 13 * t, -8 + (shipZ + 8) * t));
  }
});

test('the overlook joins both western return lanes without blocking the tunnel', () => {
  const { lanes } = buildDrivingMap(objects);
  const exits = lanes.filter(l => l.road === 'overlook-crest');
  assert.equal(exits.length, 2);
  for (const exit of exits) {
    let current = exit;
    const visited = new Set();
    while (current.road.startsWith('overlook-')) {
      assert.ok(!visited.has(current));
      visited.add(current);
      assert.ok(current.next.length);
      current = lanes[current.next[0]];
    }
    const end = exit.end.z > 0 ? 'north' : 'south';
    assert.ok(current.road.startsWith(`west-${end}-`));
    assert.ok(lanes.some(l => l.road === current.road &&
      l.next.some(i => lanes[i].road === `overlook-${end}-entry`)));
  }
  for (let z = -212; z <= 212; z += 2) {
    assert.ok(occupied(-540, -.1, z));
    assert.ok(!occupied(-540, 2, z));
  }
});

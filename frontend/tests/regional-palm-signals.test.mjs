import assert from 'node:assert/strict';
import test from 'node:test';
import { bayColors } from '../src/world/bayColors.ts';
import { palmSignals } from '../src/world/palmSignals.ts';
import { palmLane } from '../src/world/palmFreeDrive.ts';

function points(layers, id) {
  const p = layers.find(item => item.layer === id).geometry.getAttribute('position');
  return Array.from({ length: p.count }, (_, i) => [p.getX(i), p.getY(i), p.getZ(i)]);
}

test('Exit 5A paint follows the upper ramp grade and spans both right turns', t => {
  const layers = palmSignals();
  t.after(() => layers.forEach(({ geometry }) => geometry.dispose()));
  const white = points(layers, 3);
  const bar = white.filter(([,,z]) => Math.abs(z-14641) < .25);
  const zebra = white.filter(([,,z]) => z >= 14642 && z <= 14645);
  const bike = points(layers, 18).filter(([,,z]) => z >= 14648 && z <= 14650);
  assert.equal(bar.length, 6);
  assert.equal(zebra.length, 10*6);
  assert.equal(bike.length, 7*6);
  for (const [x,y,z] of [...bar, ...zebra, ...bike]) {
    assert.ok(x > 6924.1 && x < 6934.9);
    const grade = z <= 14645 ? 10.66 + (z-14640)*.022 : 10.77 + (z-14645)*.024;
    assert.ok(y > grade + .02 && y < grade + .045);
  }
  for (const lane of ['inside', 'outside']) {
    const path = palmLane(lane);
    const [x] = path.find(([,,z]) => z >= 14641);
    assert.ok(Math.min(...bar.map(p => p[0])) < x-1.6 && Math.max(...bar.map(p => p[0])) > x+1.6);
    const [cx] = path.find(([,,z]) => z >= 14634);
    const arrow = white.filter(([u,,z]) => z < 14636 && Math.abs(u-cx) < 1.6);
    assert.ok(arrow.some(([u,,z]) => u < cx-1.3 && z > 14634));
    assert.ok(arrow.some(([u,,z]) => u > cx && z === 14631));
  }
});

test('The far-side signal has two heads and keeps its support south of pavement', t => {
  const layers = palmSignals();
  t.after(() => layers.forEach(({ geometry }) => geometry.dispose()));
  assert.equal(new Set(layers.map(item => item.layer)).size, layers.length);
  for (const {layer, geometry} of layers) {
    assert.ok(layer === 3 || bayColors[layer-7] !== undefined);
    assert.ok(Number.isFinite(geometry.boundingSphere.radius));
    const normal = geometry.getAttribute('normal');
    for (let i=0; i<normal.count; i++) {
      assert.ok(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) > .99);
    }
    if (layer === 3) continue;
    for (const [x,y,z] of points(layers, layer)) {
      if (layer === 18 && z <= 14650) continue;
      assert.ok(z > 14665.39);
      if (y < 16) assert.ok(Math.abs(x-6935.25) <= .3);
    }
  }
  const lenses = points(layers, 20);
  for (const center of [6927.5, 6931.15]) {
    assert.equal(lenses.filter(([x]) => Math.abs(x-center) < .2).length, 3*12*3);
  }
});

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { frontDelay, roadWetness, weatherAt, weatherPeriod } from '../src/world/weather.ts';
import { rainCover } from '../src/world/rainCover.ts';
import { swellHeight } from '../src/world/coastalWaves.ts';
import { waterSurfaceAt } from '../src/worldBuilder/generation/waterRegions.ts';

const world = name => JSON.parse(readFileSync(new URL(
  `../../avenlab-server/src/assets/blocks/${name}_colliders.json`, import.meta.url
), 'utf8'));

test('each world rotates through all four phases with precipitation at least half the time', () => {
  assert.equal(weatherPeriod, 240);
  assert.deepEqual([0, 60, 120, 180].map(t => weatherAt(t).phase), ['clear', 'rain', 'storm', 'fog']);
  let rainy = 0;
  for (let i = 0; i < weatherPeriod * 10; i++) {
    const t = i / 10, w = weatherAt(t), next = weatherAt(t + .1);
    if (w.rain > 0) rainy++;
    for (const key of ['rain', 'fog', 'cloud', 'swell']) {
      assert.ok(Math.abs(next[key] - w[key]) < .016, `${key} jumped at ${t}`);
    }
  }
  assert.ok(rainy >= weatherPeriod * 5);
  assert.equal(weatherAt(55).rain, .29);
  assert.ok(Math.abs(weatherAt(115).swell - 1.425) < 1e-6);
  assert.deepEqual(weatherAt(240 * 300 + 115), weatherAt(115));
  assert.ok(weatherAt(140).windMps > weatherAt(70).windMps);
  assert.equal(weatherAt(185).fog, 1);
});

test('storm heave follows the shared wave field without raising the launch datum or canals', () => {
  const sea = world('harbor_loop').authored_layout.objects;
  const canal = world('harbor_exchange').authored_layout.objects;
  const x = 420, z = -420;
  assert.ok(Math.abs(waterSurfaceAt(sea, x, z) + 8) < 1e-6);
  assert.ok(Math.abs(waterSurfaceAt(sea, x, z, 140) + 8 - swellHeight(x, z, 140)) < 1e-6);
  assert.equal(waterSurfaceAt(canal, 0, 60, 140), -2);
  assert.ok(Math.abs(swellHeight(x, z, 140) + .12893008) < 1e-6);
});

test('tunnel, workshop and Harbor Gate roofs block rain only below their footprint', () => {
  const loop = rainCover(world('harbor_loop'));
  assert.equal(loop(-540, 3, 0), true);
  assert.equal(loop(-380, 3, -322), true);
  assert.equal(loop(-380, 10, -322), false);
  assert.equal(loop(420, 1, -420), false);
  const gate = rainCover(world('harbor_gate'));
  assert.equal(gate(-53.07, 1.7, -284.71), true);
  assert.equal(gate(-53.07, 6, -284.71), false);
});

test('a traveling storm reaches successive road sections while retaining the local rain budget', () => {
  assert.equal(frontDelay(1152, 864), 60);
  assert.equal(weatherAt(140).phase, 'storm');
  assert.equal(weatherAt(140, 1152, 864).rain, weatherAt(80).rain);
  assert.equal(weatherAt(140, 2304, 1728).phase, 'clear');
  assert.equal(roadWetness(140, 2304, 1728), 0);
  assert.equal(roadWetness(245, 1152, 864), roadWetness(185));
  assert.ok(roadWetness(185) > .4);
  assert.equal(roadWetness(202), 0);
  for (const [x, z] of [[-540, 0], [420, -420], [2304, 1728]]) {
    let wet = 0;
    for (let t = 0; t < weatherPeriod; t++) wet += Number(weatherAt(t, x, z).rain > 0);
    assert.ok(wet >= weatherPeriod / 2);
  }
});

test('wind matches the server sample, turns between storms and stays continuous across the loop', () => {
  const gust = weatherAt(145, 420, -420);
  assert.ok(Math.abs(gust.windX + 2.23044) < .0001);
  assert.ok(Math.abs(gust.windZ - 13.56794) < .0001);
  const change = (a, b) => Math.hypot(a.windX - b.windX, a.windZ - b.windZ);
  assert.ok(change(weatherAt(240.001), weatherAt(239.999)) < .01);
  assert.ok(change(weatherAt(145), weatherAt(385)) > .5);
  assert.ok(weatherAt(120).windX * weatherAt(140).windX < 0);
  assert.ok(change(weatherAt(145), weatherAt(145 + 5 * weatherPeriod)) < .0001);
});

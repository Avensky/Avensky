import test from 'node:test';
import assert from 'node:assert/strict';
import { daytimeSun, scenicSunWorld, sunFlareStrength, worldSun } from '../src/world/sunlight.ts';
import { skySunTransmission } from '../src/world/skySunTransmission.ts';
import { riverValley, valleyMap } from '../src/worldBuilder/generation/riverValley.ts';
import { valleyDefault } from '../src/worldBuilder/document/valleyProfile.ts';
import coastal from './fixtures/regional-coastal-route.json' with { type: 'json' };

test('scenic sunlight follows authored route identity without changing ordinary world clocks', () => {
  const river = { map_id: 'coastal_district', authored_layout: { valley: { version: 1 } } };
  const editable = { ...coastal, regional_manifest: undefined };
  for (const map of [coastal, editable, river, { map_id: 'mini_san_diego' }]) {
    assert.equal(scenicSunWorld(map), true);
    assert(worldSun(map, 0).sunset > .99);
    assert(worldSun(map, 600).sunset < .001);
  }
  for (const map of [{ map_id: 'coastal_district' }, { map_id: 'road_precision' }, { map_id: 'harbor_loop' }, undefined]) {
    assert.equal(scenicSunWorld(map), false);
    assert.deepEqual(worldSun(map, 0).direction, [...daytimeSun]);
    assert.equal(worldSun(map, 0).sunset, 0);
  }
});

test('sunlight stays normalized, shared through showers, and continuous across the cycle', () => {
  const map = { map_id: 'mini_san_diego' };
  for (const time of [-1, 0, 120, 300, 599, 600, 900, 1200]) {
    const clear = worldSun(map, time), storm = worldSun(map, time, 1);
    assert(Math.abs(Math.hypot(...clear.direction) - 1) < 1e-12);
    assert.deepEqual(clear.direction, storm.direction, 'local weather never moves the sun');
    assert.equal(storm.visibility, 0);
    assert.equal(storm.warmth, 0);
  }
  const sunset = worldSun(map, 0), next = worldSun(map, 1200);
  assert.deepEqual(sunset, next);
  assert(sunset.direction[1] > .07 && sunset.direction[1] < .08);
  assert.equal(worldSun(map, 0, 0, 1).visibility, 0);
  assert.equal(worldSun(map, 0, 0, 1).sunset, 0);
});

test('admitted River Valley retains scenic sunlight after its editor recipe is stripped', () => {
  for (const recipe of [valleyDefault, { ...valleyDefault, scenery: undefined }]) {
    const source = valleyMap(riverValley(recipe));
    // Rust AuthoredLayout retains the runtime geometry, but has no valley field.
    const admitted = structuredClone(source);
    delete admitted.authored_layout.valley;
    assert.equal(scenicSunWorld(admitted), true);
    for (const seconds of [0, 600, 1200]) {
      assert.deepEqual(worldSun(admitted, seconds), worldSun(source, seconds));
    }
    const objects = admitted.authored_layout.objects;
    const removed = new Set(['vale-road-0', 'vale-water-0', 'vale-sector-0']);
    assert.equal(scenicSunWorld({ ...admitted, authored_layout: {
      ...admitted.authored_layout, objects: objects.filter(object => !removed.has(object.id)),
    } }), true, 'removing individual generated pieces does not change the route identity');
    for (const family of [/^vale-road-/, /^vale-water-/, /^vale-sector-/]) {
      const partial = { ...admitted, authored_layout: {
        ...admitted.authored_layout, objects: objects.filter(object => !family.test(object.id)),
      } };
      assert.equal(scenicSunWorld(partial), false, 'an isolated river family cannot opt in a coastal map');
    }
    const wrongKinds = { ...admitted, authored_layout: {
      ...admitted.authored_layout, objects: objects.map(object => ({ ...object, piece: 'scenic-rock' })),
    } };
    assert.equal(scenicSunWorld(wrongKinds), false, 'IDs alone do not establish river geometry');
    assert.equal(scenicSunWorld({ ...admitted, map_id: 'harbor_loop' }), false);
  }
});

test('sun flare respects saved quality, low detail, reduced motion, cloud and submersion', () => {
  const options = { quality: 'balanced', lowDetail: false, reducedMotion: false, submerged: false };
  const clear = worldSun({ map_id: 'mini_san_diego' }, 0);
  assert(sunFlareStrength(clear, options) > 0 && sunFlareStrength(clear, options) <= .24);
  for (const changed of [{ quality: 'fast' }, { lowDetail: true }, { reducedMotion: true }, { submerged: true }]) {
    assert.equal(sunFlareStrength(clear, { ...options, ...changed }), 0);
  }
  assert.equal(sunFlareStrength(worldSun(undefined, 0, 1), options), 0);
  assert.equal(sunFlareStrength(worldSun(undefined, 0, 0, 1), options), 0);
  assert(sunFlareStrength(worldSun(undefined, 0, .9), options) < .001);
});

test('cloud-only sun occlusion uses the sky tile and fades at a hazy horizon', () => {
  const eye = { x: 0, y: 10, z: 0 };
  const clear = { width: 2, height: 2, data: new Uint8Array(4) };
  const covered = { ...clear, data: new Uint8Array(4).fill(255) };
  const sun = worldSun({ map_id: 'mini_san_diego' }, 0).direction;
  assert(skySunTransmission(clear, 0, eye, sun) > .99);
  assert.equal(skySunTransmission(covered, 0, eye, sun), 0);
  assert(skySunTransmission(clear, 0, eye, sun, 1) < .14);
  assert.equal(skySunTransmission(clear, 0, eye, [1, 0, 0]), 0);
});

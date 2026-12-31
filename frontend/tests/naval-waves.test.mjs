import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { swellHeight, swells } from '../src/world/coastalWaves.ts';
import { waterSurfaceAt } from '../src/worldBuilder/generation/waterRegions.ts';

const harbor = JSON.parse(readFileSync(new URL(
  '../../avenlab-server/src/assets/blocks/harbor_loop_colliders.json', import.meta.url
), 'utf8')).authored_layout.objects;

test('the Harbor Loop berth agrees with the server phase and keeps its authored launch level', () => {
  assert.ok(Math.abs(waterSurfaceAt(harbor, 420, -420) + 8) < 1e-9);
  assert.ok(Math.abs(waterSurfaceAt(harbor, 420, -420, 17) + 8.1241276) < 1e-6);
  assert.equal(waterSurfaceAt(harbor, 1600, 0, 17), null);
  assert.ok(swells.reduce((sum, wave) => sum + Math.abs(wave.amplitude), 0) < .8);
});

test('coastal swell moves continuously across adjacent tiles and the presentation clock wrap', () => {
  const at = (x, t) => waterSurfaceAt(harbor, x, -420, t);
  assert.ok(Math.abs(at(511.999, 17) - at(512.001, 17)) < .001);
  assert.ok(Math.abs(at(512, 239.999) - at(512, 240.001)) < .002);
  assert.equal(at(512, 240 * 1000 + 17), at(512, 17));
  assert.ok(Math.abs(at(512, 19) - at(512, 17)) > .05);
});

test('a rotated footprint samples in world space and excavated water remains still', () => {
  const tile = { piece: 'coastal-water-visual', yaw: 90, position: [1, -5, 2], size: [12, 3, 2] };
  assert.equal(waterSurfaceAt([tile], 1, 7, 23), -2 + swellHeight(1, 7, 23));
  assert.equal(waterSurfaceAt([tile], 6, 2, 23), null);
  assert.equal(waterSurfaceAt([{ ...tile, piece: 'excavated-water' }], 1, 7, 23), -2);
});

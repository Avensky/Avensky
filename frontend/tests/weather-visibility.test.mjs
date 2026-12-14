import assert from 'node:assert/strict';
import test from 'node:test';
import harbor from '../../avenlab-server/src/assets/blocks/harbor_loop_colliders.json' with { type: 'json' };
import { visibilityAt, waterDatum } from '../src/world/visibility.ts';
import { weatherAt, weatherSchedule } from '../src/world/weather.ts';
import { worldSkyLighting } from '../src/world/worldSkyLighting.ts';
import { isWaterRegion } from '../src/worldBuilder/generation/waterRegions.ts';

const water = harbor.authored_layout.objects.filter(isWaterRegion);
const datum = waterDatum(water);
const day = worldSkyLighting('foggy_day');
const view = (y, weather) => visibilityAt(y, datum, weather, day.fogNear, day.fogFar);

test('the mist layer follows the dominant authored water level across seams and edits', () => {
  assert.equal(datum, -8);
  assert.equal(waterDatum([]), null);
  const pond = { position: [0, 99, 0], size: [650, 1, 500] };
  assert.equal(waterDatum([pond, ...water]), datum);
  assert.equal(waterDatum([...water, pond]), datum);
  const raised = water.map(tile => ({ ...tile, position: [0, tile.position[1] + 40, 0] }));
  const fog = weatherAt(200);
  assert.deepEqual(visibilityAt(63, waterDatum(raised), fog, day.fogNear, day.fogFar), view(23, fog));
  assert.equal(visibilityAt(2, null, weatherAt(0), day.fogNear, day.fogFar).near, day.fogNear);
});

test('climbing reveals the liner above road fog without clearing the eyewall', () => {
  const fog = weatherAt(180, -631, -8);
  const shore = view(2, fog), lookout = view(23, fog), bridge = view(34, fog);
  assert.equal(shore.near, 12);
  assert.equal(shore.far, 145);
  assert.ok(lookout.far > 400 && lookout.far < bridge.far);
  assert.ok(bridge.far < day.fogFar);
  assert.ok(shore.horizonBand > lookout.horizonBand && lookout.horizonBand > bridge.horizonBand);
  const wall = weatherAt(602, -631, -8);
  assert.equal(wall.rain, 1);
  assert.ok(view(34, wall).haze >= .9 * wall.fog - 1e-9);
  assert.ok(view(34, wall).far < view(34, fog).far);
  const clear = weatherAt(20, -631, -8);
  assert.ok(view(2, clear).near > day.fogNear);
  assert.ok(view(23, clear).near > view(2, clear).near);
  assert.equal(view(34, clear).far, day.fogFar);
});

test('fog distances are smooth under camera motion and bounded over the shared cycle', () => {
  for (let t = 0; t < weatherSchedule; t++) {
    const weather = weatherAt(t, -631, -8);
    let previous = view(-8, weather);
    for (let y = -7.75; y <= 48; y += .25) {
      const current = view(y, weather);
      assert.ok(0 < current.near && current.near < current.far && current.far <= day.fogFar);
      assert.ok(current.far >= previous.far && current.far - previous.far < 6);
      assert.ok(current.horizonBand > 0);
      previous = current;
    }
  }
});

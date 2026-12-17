import assert from 'node:assert/strict';
import test from 'node:test';
import harbor from '../../avenlab-server/src/assets/blocks/harbor_loop_colliders.json' with { type: 'json' };
import { waterspoutAt, waterspoutSite } from '../src/world/waterspoutTrack.ts';
import { cycloneTrack, weatherAt, weatherSchedule } from '../src/world/weather.ts';
import { swellHeight } from '../src/world/coastalWaves.ts';

const site = waterspoutSite(harbor);

test('the waterspout follows the wet eyewall over open sea and clears the liner', () => {
  assert.equal(waterspoutAt(site, 578), null);
  assert.equal(waterspoutAt(site, 607.5), null);
  assert.equal(waterspoutAt(site, 603 - 240), null);
  for (let t = 578.25; t < 607.5; t += .25) {
    const hit = waterspoutAt(site, t);
    assert.ok(hit, `offshore clearance at ${t}`);
    const { x, z, y, strength } = hit;
    const center = cycloneTrack(t);
    assert.ok(Math.abs(Math.hypot(x - center.x, z - center.z) - 240) < 1e-6);
    assert.ok(Math.abs(y - (-8 + swellHeight(x, z, t))) < 1e-6);
    assert.equal(weatherAt(t, x, z).rain, 1);
    assert.ok(Math.hypot(x + 855, z + 24) > 145);
    assert.ok(strength > 0 && strength <= 1);
    if (t < 579 || t > 607) assert.ok(strength < .04);
  }
  assert.deepEqual(waterspoutAt(site, 603 + weatherSchedule), waterspoutAt(site, 603));
});

test('unrelated worlds, missing sea tiles and edited shoreline cannot spawn a funnel', () => {
  assert.equal(waterspoutSite(null), null);
  assert.equal(waterspoutSite({ ...harbor, map_id: 'other' }), null);
  const layout = objects => waterspoutSite({ ...harbor, authored_layout: { objects } });
  assert.equal(layout([]), null);
  const { x, z } = waterspoutAt(site, 603);
  const island = { piece: 'coastal-land', solid: true, position: [x, -16, z], size: [50, 16, 10], yaw: 20 };
  assert.equal(waterspoutAt(layout([...site.water, island]), 603), null);
  assert.equal(waterspoutAt(layout(site.water.filter(o => o.id !== 'sea-1-2')), 603), null);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { auroraAt } from '../src/world/aurora.ts';
import { nightAt } from '../src/world/nightSky.ts';
import { weatherAt, weatherPeriod, weatherSchedule } from '../src/world/weather.ts';

const overlook = [-631, -8];

test('the overlook gets a bright opening and a quieter clear interval', () => {
  for (const t of [10, 15, 20, 480]) {
    assert.equal(weatherAt(t, ...overlook).cloud, 0);
    assert.ok(auroraAt(t, ...overlook).intensity > .9);
  }
  assert.equal(weatherAt(weatherPeriod, ...overlook).cloud, 0);
  assert.equal(auroraAt(weatherPeriod, ...overlook).intensity, 0);
});

test('the Harbor night window reveals the curtains without overriding other worlds', () => {
  const harbor = t => nightAt('foggy_day', 'harbor_loop', t);
  assert.equal(harbor(12), 0);
  assert.equal(harbor(420), 0);
  assert.equal(harbor(437.5), .5);
  assert.equal(harbor(480), 1);
  assert.ok(harbor(480) * auroraAt(480, ...overlook).intensity > .95);
  assert.equal(harbor(522.5), .5);
  assert.equal(harbor(540), 0);
  assert.equal(harbor(615), 0);
  for (const t of [-.01, 0, 420, 455, 480, 505, 540, weatherSchedule - .01]) {
    assert.equal(harbor(t), harbor(t + weatherSchedule));
  }
  assert.equal(harbor(-.01), 0);
  assert.equal(nightAt('foggy_day', 'harbor_exchange', 480), 0);
  assert.equal(nightAt('starry_night', 'harbor_exchange', 12), 1);
});

test('fog, rain and storms hide the light while the sky clock stays shared', () => {
  for (const t of [60, 120, 180, 440, 520, 600]) {
    assert.equal(auroraAt(t, ...overlook).intensity, 0);
  }
  const clear = auroraAt(480, ...overlook), fog = auroraAt(480, 1152, 864);
  assert.equal(clear.time, fog.time);
  assert.equal(fog.intensity, 0);
  assert.ok(clear.intensity > .9);
});

test('aurora activity fades smoothly and late arrivals share the same phase', () => {
  const fps = 60;
  let previous = auroraAt(-1 / fps, ...overlook).intensity;
  for (let i = 0; i <= weatherSchedule * fps; i++) {
    const t = i / fps, { intensity, time } = auroraAt(t, ...overlook);
    assert.ok(intensity >= 0 && intensity <= 1);
    assert.ok(Math.abs(intensity - previous) < .012);
    previous = intensity;
    assert.ok(time >= 0 && time < 2 * Math.PI);
  }
  for (const t of [-.25, 0, 12, 455, 480, 514.5, 1199.5]) {
    assert.deepEqual(auroraAt(t, ...overlook), auroraAt(t + weatherSchedule, ...overlook));
  }
});

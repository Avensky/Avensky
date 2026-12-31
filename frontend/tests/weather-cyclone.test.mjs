import assert from 'node:assert/strict';
import test from 'node:test';
import { cycloneTrack, roadWetness, weatherAt, weatherPeriod, weatherSchedule } from '../src/world/weather.ts';
import { swellHeight } from '../src/world/coastalWaves.ts';
import cycle from '../../avenlab-server/src/assets/weather-cycle.json' with { type: 'json' };

const overlook = [-631, -8];
function close(a, b, tolerance = 1e-5) {
  assert.ok(Math.abs(a - b) < tolerance, a + ' differs from ' + b);
}

test('each wall crosses the overlook with opposing wind and leaves a wet road in the eye', () => {
  assert.equal(weatherSchedule, 5 * weatherPeriod);
  assert.deepEqual(cycloneTrack(615), { x: -631, z: -8, life: 1, elapsed: 0 });
  const entry = weatherAt(600, ...overlook), eye = weatherAt(615, ...overlook), exit = weatherAt(630, ...overlook);
  for (const wall of [entry, exit]) {
    assert.equal(wall.rain, 1);
    assert.equal(wall.storm, 1);
    close(wall.windMps, 20);
    close(wall.swell, 1.65);
  }
  close(entry.windX, -exit.windX);
  close(entry.windZ, -exit.windZ);
  assert.ok(entry.windZ > 19);
  assert.equal(eye.rain, 0);
  assert.equal(eye.storm, 0);
  assert.ok(eye.fog < .05 && eye.cloud < .11);
  close(eye.windMps, .8);
  close(eye.swell, 1.3);
  assert.ok(roadWetness(615, ...overlook) > .5);
  assert.equal(weatherAt(615 - weatherPeriod, ...overlook).rain, 1);
  assert.equal(weatherAt(615 + weatherPeriod, ...overlook).rain, 1);
});

test('a moving eye leads the overlook at sea and matches the Rust transition samples', () => {
  assert.equal(weatherAt(602, -855, -24).rain, 0);
  assert.equal(weatherAt(602, ...overlook).rain, 1);
  assert.equal(weatherAt(615, -855, -24).rain, 1);
  const inner = weatherAt(615, -461, -8), outer = weatherAt(615, -161, -8);
  close(inner.rain, .5);
  close(inner.windX, .4);
  close(inner.windZ, 10);
  close(outer.windX, -2.14396);
  close(outer.windZ, 16.53242);
  // Beyond the edge the base weather still passes normally.
  const { x, z, outerRadius } = cycle.cyclone;
  for (const t of [560, 580, 615, 690, 710]) {
    const far = cycloneTrack(t).x + outerRadius + 1;
    const a = weatherAt(t, far, z), b = weatherAt(t + weatherPeriod, far, z);
    for (const k of ['rain', 'swell', 'fog', 'storm', 'cloud']) close(a[k], b[k]);
  }
  for (const r of [0, 125, 215, 320, 620]) {
    const a = weatherAt(615, x + r - .001, z), b = weatherAt(615, x + r + .001, z);
    for (const k of ['rain', 'swell', 'windX', 'windZ']) close(a[k], b[k], .002);
  }
});

test('seeking and late joins reproduce the moving sea, wind and three local road samples', () => {
  for (const t of [-1, 0, 555, 562, 575, 604, 615, 628, 697, 710, 1199]) {
    const { x, z } = cycloneTrack(t);
    for (const radius of [0, 168, 280, 500]) {
      const a = weatherAt(t, x + radius, z), b = weatherAt(t + weatherSchedule, x + radius, z);
      for (const k of ['rain', 'swell', 'windX', 'windZ', 'cloud']) close(a[k], b[k]);
      const rain = dt => weatherAt(t - dt, x + radius, z).rain;
      close(roadWetness(t, x + radius, z), (rain(0) + rain(10) + rain(20)) / 3);
      close(swellHeight(x + radius, z, t), swellHeight(x + radius, z, t + weatherSchedule));
    }
  }
});

test('the full schedule keeps everyday rain, fog and clear skies along the Harbor route', () => {
  for (const [x, z] of [overlook, [-383, -270], [-855, -24], [420, -420]]) {
    let wet = 0, heavy = 0, clear = 0, fog = 0;
    for (let tick = 0; tick < weatherSchedule * 10; tick++) {
      const w = weatherAt(tick / 10, x, z);
      wet += Number(w.rain > .001);
      heavy += Number(w.rain >= .9);
      clear += Number(w.cloud === 0);
      fog += Number(w.fog === 1);
      assert.ok(w.windMps <= 20.00001);
    }
    assert.ok(wet >= weatherSchedule * 5);
    assert.ok(heavy < wet / 2 && heavy > 0);
    assert.ok(clear && fog);
  }
});

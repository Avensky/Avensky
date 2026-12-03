import assert from 'node:assert/strict';
import test from 'node:test';
import cycle from '../../avenlab-server/src/assets/weather-cycle.json' with { type: 'json' };
import { regionalAt, regionalTrack, roadWetness, weatherAt, weatherSchedule } from '../src/world/weather.ts';

const close = (a, b, eps = .00001) => assert.ok(Math.abs(a - b) < eps, a + ' differs from ' + b);

test('regional windows leave the ordinary cycle, aurora, cyclone, tornado and wrap intact', () => {
  const c = cycle.cyclone, f = cycle.tornado;
  const reserved = [[0, 240], [420, 540], [c.passSeconds - c.beforeSeconds, c.passSeconds + c.afterSeconds],
    [f.startSeconds, f.startSeconds + f.leadSeconds + f.crossingSeconds + f.liftSeconds]];
  for (const r of cycle.regions) {
    const start = r.peakSeconds - r.halfSeconds, end = r.peakSeconds + r.halfSeconds;
    assert.ok(start > 0 && end < weatherSchedule && r.fadeSeconds > 0 && r.fadeSeconds < r.halfSeconds);
    assert.ok(r.radiusX > 0 && r.radiusZ > 0);
    if (r.satellite) {
      const s = r.satellite;
      assert.ok(s.scale > 0 && Math.hypot(s.x, s.z) > 1 + s.scale);
    }
    assert.ok(reserved.every(([a, b]) => end <= a || start >= b));
    reserved.push([start, end]);
    for (const t of [start, end]) {
      assert.equal(regionalTrack(t), undefined);
      const x = r.x + (t - r.peakSeconds) * r.vx, z = r.z + (t - r.peakSeconds) * r.vz;
      const a = weatherAt(t - .001, x, z), b = weatherAt(t + .001, x, z);
      for (const key of ['rain', 'cloud', 'fog', 'swell', 'windX', 'windZ']) close(a[key], b[key], .02);
    }
    const peak = regionalTrack(r.peakSeconds);
    assert.deepEqual([peak.x, peak.z, peak.life], [r.x, r.z, 1]);
    assert.equal(regionalAt(r.peakSeconds, r.x + r.radiusX, r.z), undefined);
    const midFade = regionalTrack(start + r.fadeSeconds / 2);
    close(regionalAt(start + r.fadeSeconds / 2, midFade.x, midFade.z).influence, .5);
  }
});

test('coastal squall reaches the liner, the turnout and the workshop street in order', () => {
  const street = [-383, -270], lookout = [-631, -8], liner = [-855, -24];
  assert.ok(weatherAt(252, ...liner).rain > .95);
  assert.ok(weatherAt(252, ...lookout).rain < .2);
  assert.equal(weatherAt(269, ...lookout).rain, 1);
  assert.equal(weatherAt(269, ...street).rain, 0);
  assert.ok(weatherAt(280, ...street).rain > .9);
  assert.ok(roadWetness(280, ...street) < .4);
});

test('the slow downpour and separated inland storms leave neighboring roads distinct', () => {
  for (let t = 740; t <= 804; t++) {
    const w = weatherAt(t, -240, -230);
    close(w.rain, .84);
    assert.ok(w.storm < .6);
  }
  assert.equal(weatherAt(772, 420, 245).rain, 0);
  for (const [x, z] of [[420, 245], [-99.75, 417]]) assert.equal(weatherAt(1080, x, z).storm, 1);
  assert.equal(regionalAt(1080, 119, 345), undefined);
  assert.equal(weatherAt(1080, 119, 345).storm, 0);
});

test('late joiners get the same regional wind, swell and rain history as the server', () => {
  // Vectors are shared with weather/regional.rs, including the footprint rim.
  for (const [t, x, z, rain, swell, east, south, wet] of [
    [270, -631, -8, 1, 1.55, 15, 5, .666665],
    [270, -406, -8, .623843, 1.343113, 9.056579, 3.596419, .207948],
    [270, -331, -8, 0, 1, -1.081401, 1.039506, 0],
    [772, -240, -230, .84, 1.32, -5, 4, .84],
    [772, 150, -230, .564451, 1.213569, -2.74421, 3.131543, .660179],
    [1080, 420, 245, 1, 1.4, -4, -13, .909566],
    [1080, 656.25, 245, .842014, 1.324769, -1.799249, -9.443867, .834427],
    [1080, -99.75, 417, 1, 1.4, -4, -13, .840369],
  ]) {
    for (const time of [t - weatherSchedule, t, t + weatherSchedule]) {
      const w = weatherAt(time, x, z);
      close(w.rain, rain);
      close(w.swell, swell);
      close(w.windX, east);
      close(w.windZ, south);
      close(w.windMps, Math.hypot(east, south));
      close(roadWetness(time, x, z), wet);
      close(roadWetness(time, x, z), [0, 10, 20].reduce((sum, dt) => sum + weatherAt(time - dt, x, z).rain, 0) / 3);
    }
  }
});

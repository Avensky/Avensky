import assert from 'node:assert/strict';
import test from 'node:test';
import { createWeatherMixer, roadAirRush, weatherMix } from '../src/audio/weatherMixer.ts';

const storm = { rain: 1, windMps: 13, speed: 22, ambience: .7, tires: .35, surface: 'street', cabin: false };

test('rain on a cabin or workshop roof changes timbre while the tunnel mutes the exterior', () => {
  const street = weatherMix(storm);
  const roof = weatherMix({ ...storm, surface: 'roof' });
  const cabin = weatherMix({ ...storm, cabin: true });
  const tunnel = weatherMix({ ...storm, surface: 'tunnel' });
  for (const sheltered of [roof, cabin]) {
    assert.ok(sheltered.impacts > street.impacts);
    for (const layer of ['rain', 'wind', 'thunder']) {
      assert.ok(street[layer] > sheltered[layer] && sheltered[layer] > tunnel[layer]);
    }
  }
  assert.equal(tunnel.impacts, 0);
  assert.equal(weatherMix({ ...storm, ambience: 0 }).rain, 0);
  assert.equal(weatherMix({ ...storm, speed: 0 }).hiss, 0);
  assert.equal(weatherMix({ ...storm, tires: 0 }).hiss, 0);
  assert.equal(weatherMix({ ...storm, wetness: 0 }).hiss, 0);
  assert.ok(weatherMix({ ...storm, rain: 0, wetness: .15 }).hiss > 0);
});

test('drafting softens the local road rush without ducking storms or wet tires', () => {
  const speed = 60 * .44704;
  const open = roadAirRush(speed), half = roadAirRush(speed, .5), full = roadAirRush(speed, 1);
  assert.ok(open > half && half > full && full > 0);
  assert.equal(full, open / 2);
  assert.ok(roadAirRush(45 * .44704) < open);
  for (const value of [0, 12, -1, NaN, Infinity]) assert.equal(roadAirRush(value, 1), 0);
  for (const strength of [-1, NaN, Infinity]) assert.equal(roadAirRush(speed, strength), open);
  assert.equal(roadAirRush(speed, 2), full);
  assert.equal(roadAirRush(150), roadAirRush(80 * .44704));

  const weather = { ...storm, speed, funnel: 1 };
  const base = weatherMix(weather);
  const sheltered = weatherMix({ ...weather, roadRush: full });
  assert.ok(sheltered.wind > base.wind);
  assert.ok(Math.abs(sheltered.wind - base.wind - full * weather.ambience) < 1e-9);
  for (const layer of ['rain', 'impacts', 'hiss', 'thunder']) assert.equal(sheltered[layer], base[layer]);
  assert.equal(weatherMix({ ...weather, roadRush: open, ambience: 0 }).wind, 0);
});

function audio() {
  const sources = [];
  const node = () => ({ connect(to) { this.to = to; return to; }, disconnect() { this.disconnected = true; } });
  const context = {
    currentTime: 1, state: 'running',
    createBuffer: (_, length) => {
      const samples = new Float32Array(length);
      return { getChannelData: () => samples };
    },
    createGain: () => ({ ...node(), gain: {
      value: 0, times: [], cancelScheduledValues() { this.times.length = 0; },
      setValueAtTime(v) { this.value = v; }, setTargetAtTime(v, t) { this.value = v; this.times.push(t); },
    } }),
    createBufferSource() {
      const source = { ...node(), start() {}, stop() { this.stopped = true; this.onended(); } };
      sources.push(source);
      return source;
    },
  };
  return { context, output: node(), sources };
}

test('clear-day rush fades into and out of a wake on one reusable wind voice', () => {
  const runtime = audio(), mixer = createWeatherMixer(runtime);
  const speed = 60 * .44704;
  const drive = strength => mixer.update({ ...storm, rain: 0, windMps: 0, speed, roadRush: roadAirRush(speed, strength) });
  drive();
  const gain = runtime.sources[0].to.gain, open = gain.value;
  assert.ok(open > 0);
  drive(1);
  assert.equal(gain.value, open / 2);
  drive();
  assert.equal(gain.value, open);
  assert.equal(runtime.sources.length, 1);
  assert.equal(gain.times.length, 1);
  mixer.update({ ...storm, rain: 0, windMps: 0, speed: 0 });
  assert.equal(gain.value, 0);
  mixer.dispose();
  assert.ok(runtime.sources[0].stopped);
});

test('four bounded loops share the output, stay continuous and reuse samples after leaving the world', () => {
  const runtime = audio(), { sources } = runtime;
  const mixer = createWeatherMixer(runtime);
  mixer.update({ ...storm, rain: 0, windMps: 1 });
  assert.equal(sources.length, 0);
  mixer.update(storm);
  assert.equal(sources.length, 4);
  for (const source of sources) {
    assert.ok(source.loop && source.to.to === runtime.output);
    const samples = source.buffer.getChannelData(0);
    const rms = part => Math.sqrt(part.reduce((sum, x) => sum + x*x, 0) / part.length);
    const level = rms(samples);
    assert.ok(level > .03 && level < .2);
    assert.ok(samples.every(x => Math.abs(x) < 1));
    assert.ok(Math.abs(samples[0] - samples.at(-1)) < level * 3);
    for (const edge of [samples.slice(0, 1200), samples.slice(-1200)]) {
      assert.ok(rms(edge) > level / 2, 'no fade to silence at the loop seam');
    }
  }
  for (let i = 0; i < 100; i++) mixer.update({ ...storm, cabin: Boolean(i % 2) });
  assert.equal(sources.length, 4);
  assert.ok(sources.every(s => s.to.gain.times.length === 1));
  mixer.dispose();
  assert.ok(sources.every(s => s.stopped && s.disconnected && s.to.disconnected));
  mixer.update(storm);
  assert.equal(sources.length, 4);
  createWeatherMixer(runtime).update(storm);
  assert.ok(sources.slice(4).every((s, i) => s.buffer === sources[i].buffer));
});

test('offline transitions retain their scheduled times instead of replacing earlier ramps', () => {
  const runtime = audio(), mixer = createWeatherMixer(runtime);
  mixer.update(storm, 0);
  mixer.update({ ...storm, cabin: true }, 2);
  mixer.update({ ...storm, surface: 'roof' }, 4);
  assert.deepEqual(runtime.sources[0].to.gain.times, [0, 2, 4]);
});

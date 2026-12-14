import assert from 'node:assert/strict';
import test from 'node:test';
import { startThunder } from '../src/audio/stormThunder.ts';
import { flashLevel, nearestStrike, strikeSecond, strikeWindow, thunderArrival } from '../src/world/stormEvents.ts';
import { regionalAt, regionalTrack, weatherAt } from '../src/world/weather.ts';

test('clients see the same storm cell and hear thunder after the distance delay', () => {
  const a = nearestStrike(9, 420, -170), b = nearestStrike(9, 425, -170);
  assert.ok(a && b);
  assert.deepEqual([a.x, a.z, a.time, a.seed], [b.x, b.z, b.time, b.seed]);
  assert.notEqual(a.distance, b.distance);
  assert.ok(Math.abs(thunderArrival(a) - a.time - a.distance / 343) < 1e-7);
  assert.equal(flashLevel(thunderArrival(a) - a.time), 0);
  assert.deepEqual(a, nearestStrike(9, 420, -170));
  assert.equal(nearestStrike(1, 420, -170), null);
});

test('a coastal strike silhouettes the liner from the overlook without flashing close to the ship', () => {
  const hit = nearestStrike(17, -631, -8);
  const neighbor = nearestStrike(17, -636, -8);
  assert.ok(hit && neighbor);
  assert.deepEqual([hit.x, hit.z, hit.time, hit.seed], [neighbor.x, neighbor.z, neighbor.time, neighbor.seed]);
  const liner = Math.atan2(-24 + 8, 855 - 631);
  const bearing = Math.atan2(hit.z + 8, -hit.x - 631);
  assert.ok(hit.x < -855 && Math.abs(bearing - liner) < 3 * Math.PI / 180);
  assert.equal(regionalAt(hit.time, hit.x, hit.z).track.id, 'coastal-squall');
  assert.ok(weatherAt(hit.time, hit.x, hit.z).storm >= .6);
  assert.ok(thunderArrival(neighbor) < thunderArrival(hit));
  assert.equal(nearestStrike(17, -855, -24), null);
  assert.equal(nearestStrike(17, hit.x + 1721, hit.z), null);
});

test('either inland rain core can win the same time slot without moving with the observer', () => {
  const main = nearestStrike(72, 420, -170), side = nearestStrike(72, -400, 270);
  assert.ok(main && side);
  assert.equal(main.time, side.time);
  const { x, z, track } = regionalTrack(main.time);
  assert.equal(track.id, 'inland-thunder');
  for (const [hit, center] of [[main, { x: 0, z: 0, scale: 1 }], [side, track.satellite]]) {
    const u = (hit.x - x) / track.radiusX - center.x;
    const v = (hit.z - z) / track.radiusZ - center.z;
    assert.ok(Math.hypot(u, v) < center.scale);
    assert.ok(weatherAt(hit.time, hit.x, hit.z).storm >= .6);
    assert.ok(thunderArrival(hit) < strikeWindow * 73);
  }
});

test('each distant bolt originates in active storm weather and flashes only once', () => {
  let events = 0;
  for (let i = 0; i < 100; i++) {
    assert.ok(strikeSecond(i + 1) - strikeSecond(i) >= 10);
    const hit = nearestStrike(i, 420, -170);
    if (!hit) continue;
    events++;
    assert.ok(hit.distance >= 320 && hit.distance < 1720);
    assert.ok(weatherAt(hit.time, hit.x, hit.z).storm >= .6);
    assert.ok(thunderArrival(hit) < (i + 1) * strikeWindow);
  }
  assert.ok(events > 0 && events < 100);
  assert.equal(flashLevel(-.1), 0);
  assert.equal(flashLevel(.09), 1);
  assert.equal(flashLevel(.7), 0);
  for (let i = 10; i <= 70; i++) assert.ok(flashLevel(i / 100) <= flashLevel((i - 1) / 100));
});

test('procedural thunder shares the unlocked bus, respects ambience, and disconnects on stop or natural end', () => {
  const nodes = [];
  const node = () => ({ connect(to) { this.to = to; return to; }, disconnect() { this.disconnected = true; } });
  const context = {
    state: 'suspended', currentTime: 1,
    createBuffer: (_, length) => {
      const samples = new Float32Array(length);
      return { getChannelData: () => samples };
    },
    createGain: () => ({ ...node(), gain: {
      value: 0, cancelScheduledValues() {}, setValueAtTime(v) { this.value = v; }, setTargetAtTime(v) { this.value = v; },
    } }),
    createBufferSource() {
      const source = { ...node(), playbackRate: {}, start() { this.started = true; }, stop() { this.stopped = true; } };
      nodes.push(source);
      return source;
    },
  };
  const runtime = { context, output: node() };
  assert.equal(startThunder(runtime, 400, .2, 1), null);
  context.state = 'running';
  assert.equal(startThunder(runtime, 400, .2, 0), null);
  const first = startThunder(runtime, 400, .2, 1);
  assert.equal(nodes.length, 1);
  assert.ok(nodes[0].started);
  assert.equal(nodes[0].to.to, runtime.output);
  const full = nodes[0].to.gain.value;
  first.update(.5);
  assert.equal(nodes[0].to.gain.value, full / 2);
  const samples = nodes[0].buffer.getChannelData(0);
  assert.ok(samples[0] === 0 && samples.at(-1) === 0);
  assert.ok(samples.some(x => Math.abs(x) > .01));
  assert.ok(samples.every(x => Math.abs(x) < 1));
  first.stop();
  assert.ok(first.finished && nodes[0].stopped && nodes[0].disconnected && nodes[0].to.disconnected);
  const second = startThunder(runtime, 1400, .8, 1);
  assert.equal(nodes[1].buffer, nodes[0].buffer);
  assert.ok(nodes[1].to.gain.value < full);
  nodes[1].onended();
  assert.ok(second.finished && nodes[1].disconnected && nodes[1].to.disconnected);
});

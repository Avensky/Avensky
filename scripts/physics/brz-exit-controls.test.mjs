import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {exitInput, previewExitControls} from './brz-exit-controls.mjs';

test('pilot packets preserve handedness, clamp both locks and brake for a stop', () => {
  const request = {steering:.3, throttle:.7, brake:0};
  const packet = exitInput(request, 5, 20, 11);
  assert.equal(packet.seq, 11);
  assert.equal(packet.dt, 1/30);
  assert.ok(Math.abs(packet.steer + .34) < 1e-12);
  assert.equal(packet.throttle, .7);
  assert.equal(packet.brake, 0);
  assert.equal(packet.handbrake, 0);
  assert.equal(exitInput({...request, steering:-1}, 5, 20, 1).steer, 1);
  assert.equal(exitInput({...request, steering:1}, 5, 20, 1).steer, -1);
  const overspeed = exitInput(request, 11, 50, 1);
  assert.equal(overspeed.throttle, 0);
  assert.equal(overspeed.brake, .4);
  const stopped = exitInput(request, 0, 3, 1);
  assert.equal(stopped.throttle, 0);
  assert.equal(stopped.brake, 1);
});

test('matched 50% ramp starts stop on distinct I-5 receivers in the planar preview', async () => {
  const receipt = JSON.parse(readFileSync(process.env.BRZ_EXITS, 'utf8'));
  const {results} = await previewExitControls(receipt, process.env.BRZ_SOURCE);
  assert.deepEqual(results.map(r => [r.target, r.receiver]), [[3608,3608], [3606,3606]]);
  assert.ok(results.every(r => r.remaining >= 0 && r.remaining < 4));
  const [sharp, comparison] = results;
  for (const [row, limitingWheel, marginM] of [
    [sharp, 'rearPlusX', .028323697], [comparison, 'frontPlusX', .022662398],
  ]) {
    const {centerHit, nominalWheels} = row.peakSupport;
    assert.equal(centerHit.id, 'bi-sr905-west-0');
    assert.equal(nominalWheels.length, 4);
    assert.ok(nominalWheels.every(w => w.hit?.id === centerHit.id && Number.isFinite(w.marginM)));
    const minimum = nominalWheels.reduce((a,b) => a.marginM < b.marginM ? a : b);
    assert.equal(minimum.wheel, limitingWheel);
    assert.ok(Math.abs(minimum.marginM - marginM) < 1e-8);
  }
  assert.equal(sharp.saturatedSends, 68);
  assert.equal(comparison.saturatedSends, 0);
  // Characterize the pinned source so a future road or controller change is
  // reviewed. A passing regression here does not accept the sharp exit.
  assert.ok(Math.abs(sharp.peakError.errorM - 3.06019) < .0001);
  assert.ok(Math.abs(comparison.peakError.errorM - .29380) < .0001);
  await assert.rejects(previewExitControls({...receipt, revision:'stale'}, process.env.BRZ_SOURCE),
    /road exit receipt changed/);
});

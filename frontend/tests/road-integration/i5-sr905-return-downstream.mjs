import assert from 'node:assert/strict';
import test from 'node:test';
import {downstreamLanding} from '../../scripts/i5-sr905-return-downstream.mjs';

test('lane 3608 contains a supported downstream strip with enough run for the row-17 witness', () => {
  const fit = downstreamLanding();
  assert.equal(fit.parentMesh, '01dcf8e7f00885f219263c4bcfe6a41054760529b89d4d2d0b9b8f85fd9db821');
  assert.deepEqual(fit.sourceAdjacency, [4291, 3608]);
  assert.equal(fit.status, 'inactive-plan-footprint-only');
  assert.equal(fit.owner, 'bi-i5-1-0');
  assert.equal(fit.extensionM, 4);
  assert.ok(Math.abs(fit.areaM2 - 14.6) < 1e-8);
  assert.ok(Math.abs(fit.receiverAreaM2 - fit.areaM2) < 1e-8);
  assert.ok(Math.abs(fit.laneAreaM2 - fit.areaM2) < 1e-8);
  assert.ok(fit.neighborAreaM2 < 1e-8);
  assert.ok(Math.abs(fit.descentMarginM - 0.013702130) < 1e-8);
});

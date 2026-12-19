import assert from 'node:assert/strict';
import test from 'node:test';
import { transitionApron } from './i5-sr905-transition-apron.mjs';

const main = 'f786ff72879b2acc134aae3755ae703cfd0e4f34';
const receipt = transitionApron(main);

test('the outer shoulder study clears through-lane centers but is narrower than one installed lane', () => {
  const strip = transitionApron(main, {outerShoulder:true});
  assert.equal(strip.apronSha256, '5926027d9088031c9c8ee9f4080c4f2d20fdf2b88c5ce29476ac3718702fb14c');
  assert.deepEqual(strip.referenceMovement, [3600,4290]);
  assert.equal(strip.movement, undefined);
  assert.deepEqual(strip.gps, []);
  const {entryWidthM,receiverWidthM,laneWidthM} = strip.shoulder;
  for (const width of [entryWidthM,receiverWidthM]) {
    assert.ok(width > 3.35 && width < 3.351);
    assert.ok(laneWidthM-width > 0.299);
  }
  assert.ok(strip.faces.every(f => Math.abs(f.gradePct)<12));
  assert.ok(Math.abs(strip.faces[1].crossSlopePct-6.670396)<1e-6);
  assert.ok(Math.abs(strip.freewayOverlapM2-strip.areaM2)<1e-7);
  assert.ok(strip.westInteriorOverlapM2<1e-7);
  assert.ok(strip.entrySeamErrorM<1e-7 && strip.exitSeamErrorM<1e-7);
});

test('the serialized I-5 apron stays inside the freeway and ties to the west receiver', () => {
  assert.deepEqual(receipt.movement, [3600, 4290]);
  assert.deepEqual(receipt.sourceSupports, ['bi-i5-0-1', 'bi-sr905-west-0']);
  assert.equal(receipt.apronSha256, '376058c00e14686d178a3aa2999367928f7dd3c334e8db9da4809d1ba6b6c4bc');
  assert.equal(receipt.faces.length, 2);
  assert.ok(receipt.faces.every(f => f.areaM2 > 0 && Math.abs(f.gradePct) < 12));
  assert.ok(Math.abs(receipt.areaM2 - 399.855963) < 1e-5);
  assert.ok(Math.abs(receipt.areaM2 - receipt.freewayOverlapM2) < 1e-7);
  assert.ok(receipt.westInteriorOverlapM2 < 1e-7);
  assert.ok(receipt.entrySeamErrorM < 0.0006);
  assert.ok(receipt.exitSeamErrorM < 1e-8);
});

test('full-width overlay exposes a through-lane conflict even at the receiver edge', () => {
  assert.deepEqual(receipt.gps.map(g => g.laneIndex), [3600, 3601, 3602, 3603, 3604, 3605]);
  assert.ok(receipt.gps.every(g => g.freewayMaxAbsGpsDifferenceM < 0.0004));
  const lane = receipt.gps.find(g => g.laneIndex === 3602);
  assert.ok(Math.abs(lane.apronMaxAbsGpsDifferenceM - 0.535306) < 1e-6);
  assert.ok(Math.abs(lane.receiverTie.aboveFreewayM - 0.512688) < 1e-6);
  const opposing = receipt.gps.find(g => g.laneIndex === 3603);
  assert.ok(Math.abs(opposing.receiverTie.aboveFreewayM - 0.188438) < 1e-6);
  assert.ok(receipt.apronMinusFreewayM.min < -0.13 && receipt.apronMinusFreewayM.max > 0.64);
});

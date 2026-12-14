import assert from 'node:assert/strict';
import test from 'node:test';
import { receiverTurn } from './i5-sr905-receiver-turn.mjs';

const main = 'f786ff72879b2acc134aae3755ae703cfd0e4f34';
const turn = receiverTurn(main);
const near = (actual,expected) => assert.ok(Math.abs(actual-expected)<1e-6,`${actual} vs ${expected}`);

test('full-width tangent footprint reaches the interior of the directed ramp on the west receiver', () => {
  assert.deepEqual(turn.sourceAdjacency,[3602,4290]);
  assert.deepEqual(turn.supportIds,['bi-sr905-west-0','bi-i5-905-ramp-0']);
  near(turn.runInM,0.949741);
  near(turn.rampStationM,17.779106);
  near(turn.radiusM,5.091161);
  near(turn.sweepDeg,116.711970);
  for (const [outer,inner] of turn.rows) near(Math.hypot(outer[0]-inner[0], outer[1]-inner[1]),3.65);
  for (const [row,point] of [[turn.rows[0],turn.start],[turn.rows.at(-1),turn.join]]) {
    for (let i=0;i<2;i++) near((row[0][i]+row[1][i])/2,point[i]);
  }
  near(turn.areaM2,41.294178);
  near(turn.outsideWestM2,0);
  assert.ok(turn.maxOuterChordErrorM<0.00351);
  near(turn.receiverMinusRampM,0.058733);
  near(turn.receiverMinusFittedRampM,-0.008459);
});

test('even the most inward concentric truck path sends its outside front wheel beyond the turn strip', () => {
  const truck = turn.wheelScreen;
  assert.equal(truck.vehicleId,'stage-heavy-truck-01');
  near(truck.wheelbaseM,7.0653);
  near(truck.overshootM,1.876372);
  near(truck.minimumRadiusStartShiftM,-14.212861);
  near(truck.minimumRadiusJoinStationM,31.991967);
  const h = (truck.availableRadiusM-turn.insideRadiusM)/2;
  const limit = truck.minimumCenterRadiusM;
  const frontAtLimit = Math.hypot(limit-h+(truck.rearTrackM+truck.frontTrackM)/2,truck.wheelbaseM);
  near(frontAtLimit,limit+h);
  assert.ok(limit>turn.radiusM);
});

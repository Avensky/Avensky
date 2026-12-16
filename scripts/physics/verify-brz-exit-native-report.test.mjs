import assert from 'node:assert/strict';
import test from 'node:test';
import {pinnedExitReplay,verifyBrzExitNativeReport} from './verify-brz-exit-native-report.mjs';

const entry = () => ({speedMps:5,start:{x:1081.2743983325859,z:2068.9943900489707,yaw:-1.0947499012840727}});
const wheel = id => ({id,contactSamples:180,unsupportedSamples:0,
  minimumLoadN:1200,maximumLoadN:4200,owners:['bi-sr905-west-0','bi-i5-1-0']});
const exit = target => ({target,receiver:target,reachedTarget:true,resetCount:0,
  entry:entry(),sampledTicks:180,inputPackets:220,elapsedS:7.3,forwardProgressM:34.5,minimumChassisClearanceM:.18,
  maximumAbsSteer:target===3608?1:.83,wheels:pinnedExitReplay.wheels.map(wheel)});
const report = () => ({
  schemaVersion:pinnedExitReplay.schemaVersion,
  evidence:pinnedExitReplay.evidence,
  serverRevision:'b'.repeat(40),
  worldId:pinnedExitReplay.worldId,
  roadRevision:pinnedExitReplay.roadRevision,
  roadWitnessSha256:pinnedExitReplay.roadWitnessSha256,
  vehicle:{id:pinnedExitReplay.vehicleId,setupBlob:pinnedExitReplay.vehicleSetupBlob},
  entry:entry(),
  cases:pinnedExitReplay.targets.map(exit),
});

test('accepts one complete matched native receipt for both pinned exits', () => {
  const summary = verifyBrzExitNativeReport(report());
  assert.equal(summary.serverRevision,'b'.repeat(40));
  assert.equal(summary.evidence,'authoritative-server-replay');
  assert.deepEqual(summary.targets,[3608,3606]);
  assert.equal(summary.minimumChassisClearanceM,.18);
  assert.equal(summary.totalInputPackets,440);
});

test('rejects stale geometry, a partial comparison and duplicate exits', () => {
  const missingCode = report(); delete missingCode.serverRevision;
  assert.throws(() => verifyBrzExitNativeReport(missingCode), /server code revision/);
  const stale = report(); stale.roadWitnessSha256 = '0'.repeat(64);
  assert.throws(() => verifyBrzExitNativeReport(stale),/roadWitnessSha256/);
  const partial = report(); partial.cases.pop();
  assert.throws(() => verifyBrzExitNativeReport(partial),/exactly two exits/);
  const duplicate = report(); duplicate.cases[1] = structuredClone(duplicate.cases[0]);
  assert.throws(() => verifyBrzExitNativeReport(duplicate),/duplicate exits/);
});

test('rejects resets, lost wheel support and incomplete contact attribution', () => {
  const reset = report(); reset.cases[0].resetCount = 1;
  assert.throws(() => verifyBrzExitNativeReport(reset),/used a reset/);
  const unsupported = report(); unsupported.cases[0].wheels[2].unsupportedSamples = 1;
  assert.throws(() => verifyBrzExitNativeReport(unsupported),/lost support/);
  const unattributed = report(); unattributed.cases[1].wheels[3].owners = [];
  assert.throws(() => verifyBrzExitNativeReport(unattributed),/identify contact owners/);
});

test('rejects missing progress, clearance, steering or load evidence', () => {
  const stopped = report(); stopped.cases[0].forwardProgressM = 0;
  assert.throws(() => verifyBrzExitNativeReport(stopped),/no forward progress/);
  const grounded = report(); grounded.cases[0].minimumChassisClearanceM = 0;
  assert.throws(() => verifyBrzExitNativeReport(grounded),/no positive chassis clearance/);
  const oversteer = report(); oversteer.cases[1].maximumAbsSteer = 1.01;
  assert.throws(() => verifyBrzExitNativeReport(oversteer),/outside the input range/);
  const unloaded = report(); unloaded.cases[1].wheels[0].maximumLoadN = 0;
  assert.throws(() => verifyBrzExitNativeReport(unloaded),/load range is invalid/);
});

test('checks the common entry and each observed start at server precision', () => {
  const wrong = report();
  wrong.entry.start.x = 1;
  assert.throws(() => verifyBrzExitNativeReport(wrong), /wrong pinned entry x/);
  const different = report();
  different.cases[1].entry.start.z += 1;
  assert.throws(() => verifyBrzExitNativeReport(different), /wrong pinned entry z/);
  const rounded = report();
  for (const row of rounded.cases) {
    for (const axis of ['x','z','yaw']) row.entry.start[axis] = Math.fround(row.entry.start[axis]);
  }
  verifyBrzExitNativeReport(rounded);
});

test('rejects incomplete wheel evidence even when the unsupported count is zero', () => {
  const short = report();
  short.cases[0].wheels[0].contactSamples = 1;
  assert.throws(() => verifyBrzExitNativeReport(short), /missing contact samples/);
  const absent = report();
  delete absent.cases[1].sampledTicks;
  assert.throws(() => verifyBrzExitNativeReport(absent), /sampled physics ticks/);
});

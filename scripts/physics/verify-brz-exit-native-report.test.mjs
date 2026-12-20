import assert from 'node:assert/strict';
import test from 'node:test';
import {pinnedExitReplay,verifyBrzExitNativeReport} from './verify-brz-exit-native-report.mjs';

// Measurement regressions use synthetic observations and a matching setup lookup.
const verifySummary = data => verifyBrzExitNativeReport(data, () => pinnedExitReplay.vehicleSetupBlob);

const entry = () => ({speedMps:5,start:{x:1081.2743983325859,z:2068.9943900489707,yaw:-1.0947499012840727}});
const wheel = id => ({id,contactSamples:180,unsupportedSamples:0,
  stopOwner:'bi-i5-1-0',minimumLoadN:1200,maximumLoadN:4200,owners:['bi-sr905-west-0','bi-i5-1-0']});
// Synthetic stopped poses at the two pinned navigation midpoints.
const stop = target => target === 3608
  ? {x:1024.1724045244782, z:2027.3367223686319, speedMps:0}
  : {x:1018.2232498737033, z:2031.5672730350539, speedMps:0};
const exit = target => ({target,receiver:target,reachedTarget:true,resetCount:0,
  entry:entry(),stop:stop(target),sampledTicks:180,inputPackets:220,elapsedS:7.3,forwardProgressM:34.5,minimumChassisClearanceM:.18,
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
  const summary = verifySummary(report());
  assert.equal(summary.serverRevision,'b'.repeat(40));
  assert.equal(summary.evidence,'authoritative-server-replay');
  assert.deepEqual(summary.targets,[3608,3606]);
  assert.equal(summary.minimumChassisClearanceM,.18);
  assert.equal(summary.totalInputPackets,440);
});

test('rejects stale geometry, a partial comparison and duplicate exits', () => {
  const missingCode = report(); delete missingCode.serverRevision;
  assert.throws(() => verifySummary(missingCode), /server code revision/);
  const stale = report(); stale.roadWitnessSha256 = '0'.repeat(64);
  assert.throws(() => verifySummary(stale),/roadWitnessSha256/);
  const partial = report(); partial.cases.pop();
  assert.throws(() => verifySummary(partial),/exactly two exits/);
  const duplicate = report(); duplicate.cases[1] = structuredClone(duplicate.cases[0]);
  assert.throws(() => verifySummary(duplicate),/duplicate exits/);
});

test('rejects resets, lost wheel support and incomplete contact attribution', () => {
  const reset = report(); reset.cases[0].resetCount = 1;
  assert.throws(() => verifySummary(reset),/used a reset/);
  const unsupported = report(); unsupported.cases[0].wheels[2].unsupportedSamples = 1;
  assert.throws(() => verifySummary(unsupported),/lost support/);
  const unattributed = report(); unattributed.cases[1].wheels[3].owners = [];
  assert.throws(() => verifySummary(unattributed),/identify contact owners/);
});

test('rejects missing progress, clearance, steering or load evidence', () => {
  const stopped = report(); stopped.cases[0].forwardProgressM = 0;
  assert.throws(() => verifySummary(stopped),/no forward progress/);
  const grounded = report(); grounded.cases[0].minimumChassisClearanceM = 0;
  assert.throws(() => verifySummary(grounded),/no positive chassis clearance/);
  const oversteer = report(); oversteer.cases[1].maximumAbsSteer = 1.01;
  assert.throws(() => verifySummary(oversteer),/outside the input range/);
  const unloaded = report(); unloaded.cases[1].wheels[0].maximumLoadN = 0;
  assert.throws(() => verifySummary(unloaded),/load range is invalid/);
});

test('checks the common entry and each observed start at server precision', () => {
  const wrong = report();
  wrong.entry.start.x = 1;
  assert.throws(() => verifySummary(wrong), /wrong pinned entry x/);
  const different = report();
  different.cases[1].entry.start.z += 1;
  assert.throws(() => verifySummary(different), /wrong pinned entry z/);
  const rounded = report();
  for (const row of rounded.cases) {
    for (const axis of ['x','z','yaw']) row.entry.start[axis] = Math.fround(row.entry.start[axis]);
  }
  verifySummary(rounded);
});

test('rejects incomplete wheel evidence even when the unsupported count is zero', () => {
  const short = report();
  short.cases[0].wheels[0].contactSamples = 1;
  assert.throws(() => verifySummary(short), /missing contact samples/);
  const absent = report();
  delete absent.cases[1].sampledTicks;
  assert.throws(() => verifySummary(absent), /sampled physics ticks/);
});

test('requires an observed stop in each distinct I-5 lane despite their shared collider', () => {
  const swapped = report();
  swapped.cases[0].stop = stop(3606);
  assert.throws(() => verifySummary(swapped), /receiver lane/);
  const short = report();
  short.cases[0].stop = {...entry().start, speedMps:0};
  assert.throws(() => verifySummary(short), /receiver/);
  const overshoot = report();
  overshoot.cases[0].stop.x -= 5 * Math.sin(2.5234438848326874);
  overshoot.cases[0].stop.z += 5 * Math.cos(2.5234438848326874);
  assert.throws(() => verifySummary(overshoot), /stopping window/);
  const near = report();
  near.cases[1].stop.x += 2;
  near.cases[1].stop.z += 2;
  verifySummary(near);
  const moving = report();
  moving.cases[0].stop.speedMps = 5;
  assert.throws(() => verifySummary(moving), /stop speed/);
  const absent = report();
  delete absent.cases[0].stop;
  assert.throws(() => verifySummary(absent), /stop x/);
});

test('a stop at the right horizontal position requires receiver contact on the last tick', () => {
  const wrongDeck = report();
  const wheel = wrongDeck.cases[0].wheels[2];
  wheel.stopOwner = 'bi-sr905-west-0'; // Receiver was touched earlier in the run.
  assert.throws(() => verifySummary(wrongDeck), /rearMinusX.*stop owner/);
  wheel.stopOwner = 'bi-i5-1-0';
  wheel.owners = ['bi-sr905-west-0'];
  assert.throws(() => verifySummary(wrongDeck), /rearMinusX.*contact history/);
});

test('checks the setup of the reported server revision before accepting measurements', () => {
  const sample = report();
  const newerHullSetup = '344a1f2a25bf9dbf522553f4a1fa7fa98e5e8436';
  assert.throws(() => verifyBrzExitNativeReport(sample, revision => {
    assert.equal(revision,sample.serverRevision);
    return newerHullSetup;
  }), /differs from the server commit/);
  assert.throws(() => verifyBrzExitNativeReport(sample), /git cat-file/);
});

test('current-main replay requires its own server, hull setup and loaded map inputs', () => {
  const main = '7cc96f12bbcbbef8f4d61c4bbb5265a48b96c1dd';
  const sample = report();
  Object.assign(sample, {schemaVersion:4, serverRevision:main, roadRevision:main,
    collisionSha256:'afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9',
    navigationSha256:'361d9424ddedd0cefd751174e4da857a7dc44049a6857aa694e585ee6a32c99f'});
  delete sample.roadWitnessSha256;
  sample.vehicle.setupBlob = 'fbe6c1571be0c335754c82bbf87f5abab309a982';
  const verify = data => verifyBrzExitNativeReport(data, () => sample.vehicle.setupBlob, 'current-main');
  const accepted = verify(sample);
  assert.equal(accepted.collisionSha256, sample.collisionSha256);
  assert.equal(accepted.navigationSha256, sample.navigationSha256);
  assert.throws(() => verify(report()));
  assert.throws(() => verifySummary(sample));
  for (const key of ['serverRevision','roadRevision','collisionSha256','navigationSha256']) {
    const stale = {...sample, [key]:'0'.repeat(sample[key].length)};
    assert.throws(() => verify(stale), new RegExp(key));
  }
  assert.throws(() => verify({...sample, vehicle:report().vehicle}), /setup/);
  const missed = structuredClone(sample);
  missed.cases[1].wheels[0].unsupportedSamples = 1;
  assert.throws(() => verify(missed), /lost support/);
});

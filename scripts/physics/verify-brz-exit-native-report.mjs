// Evidence gate for the first matched native BRZ replay on the two pinned
// I-5 exits. This validates a server receipt; it does not run or simulate a
// vehicle and must not be presented as native driving evidence by itself.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';

export const pinnedExitReplay = Object.freeze({
  schemaVersion:3,
  evidence:'authoritative-server-replay',
  worldId:'binational_practice',
  roadRevision:'8936913b77ce71f693213561c2d261402719a2d1',
  roadWitnessSha256:'64d4971e632c5ad3470da5efa0cf68cfddac0d36deb179594381ae15955018d1',
  vehicleId:'brz',
  vehicleSetupBlob:'2f5dd30f382c3fd632f22eb3d8f191a484161bfa',
  targets:[3608,3606],
  receiverOwner:'bi-i5-1-0',
  wheels:['frontMinusX','frontPlusX','rearMinusX','rearPlusX'],
});

const finite = (value,label) => {
  assert.equal(Number.isFinite(value),true,label+' must be finite');
  return value;
};

// Midpoint of lane 4291 in both locator cases of the pinned exit witness.
const entryPose = {x:1081.2743983325859, z:2068.9943900489707, yaw:-1.0947499012840727};

function verifyEntry(entry) {
  assert.equal(entry?.speedMps,5,'matched replay must enter at 5 m/s');
  for (const [axis, expected] of Object.entries(entryPose)) {
    const actual = finite(entry.start?.[axis], 'entry start ' + axis);
    assert.equal(Math.fround(actual), Math.fround(expected), 'wrong pinned entry ' + axis);
  }
}

function verifyWheel(wheel, expectedId, target, sampledTicks) {
  assert.equal(wheel?.id,expectedId,`exit ${target} must report ${expectedId}`);
  assert.ok(Number.isInteger(wheel.contactSamples) && wheel.contactSamples > 0,
    `${expectedId} must report contact samples`);
  assert.equal(wheel.unsupportedSamples,0,`${expectedId} lost support`);
  assert.equal(wheel.contactSamples,sampledTicks,expectedId+' missing contact samples');
  const minimumLoadN = finite(wheel.minimumLoadN,`${expectedId} minimum load`);
  const maximumLoadN = finite(wheel.maximumLoadN,`${expectedId} maximum load`);
  assert.ok(minimumLoadN >= 0,`${expectedId} minimum load is negative`);
  assert.ok(maximumLoadN > 0 && maximumLoadN >= minimumLoadN,
    `${expectedId} load range is invalid`);
  assert.ok(Array.isArray(wheel.owners) && wheel.owners.length > 0,
    `${expectedId} must identify contact owners`);
  assert.equal(new Set(wheel.owners).size,wheel.owners.length,
    `${expectedId} contact owners must be unique`);
  assert.ok(wheel.owners.every(owner => typeof owner === 'string' && owner.length > 0),
    `${expectedId} has an invalid contact owner`);
  assert.equal(wheel.stopOwner, pinnedExitReplay.receiverOwner,
    `${expectedId} stop owner differs from the pinned I-5 pavement`);
  assert.ok(wheel.owners.includes(wheel.stopOwner),
    `${expectedId} stop owner is missing from its contact history`);
}

// Midpoints used by the pinned route generator (navigation blob 0c0c2e11).
// Lane 3607 lies between these parallel targets on the same pavement.
const goals = {
  3606: {x:1018.2232498737033, z:2031.5672730350539},
  3608: {x:1024.1724045244782, z:2027.3367223686319},
};

function verifyStop(stop, target) {
  const dx = finite(stop?.x, 'stop x') - goals[target].x;
  const dz = finite(stop?.z, 'stop z') - goals[target].z;
  const speed = finite(stop?.speedMps, 'stop speed');
  assert.ok(Math.abs(speed) < 0.6, 'receiver stop speed exceeds the pilot threshold');
  const spanX = goals[3608].x - goals[3606].x;
  const spanZ = goals[3608].z - goals[3606].z;
  const span = Math.hypot(spanX, spanZ);
  const lateral = (dx * spanX + dz * spanZ) / span;
  const longitudinal = (dx * spanZ - dz * spanX) / span;
  assert.ok(Math.abs(lateral) < span / 4, 'observed stop outside the requested receiver lane');
  assert.ok(Math.abs(longitudinal) < 4, 'observed stop outside the receiver stopping window');
}

function verifyCase(row,target) {
  assert.equal(row?.target,target,`missing exit ${target}`);
  verifyEntry(row.entry);
  verifyStop(row.stop, target);
  assert.ok(Number.isSafeInteger(row.sampledTicks) && row.sampledTicks > 0,
    'exit must identify its sampled physics ticks');
  assert.equal(row.receiver,target,`exit ${target} stopped on the wrong receiver`);
  assert.equal(row.reachedTarget,true,`exit ${target} did not reach its target`);
  assert.equal(row.resetCount,0,`exit ${target} used a reset`);
  assert.ok(Number.isInteger(row.inputPackets) && row.inputPackets > 0,
    `exit ${target} must report input packets`);
  assert.ok(finite(row.elapsedS,`exit ${target} elapsed time`) > 0,
    `exit ${target} elapsed time must be positive`);
  assert.ok(finite(row.forwardProgressM,`exit ${target} forward progress`) > 0,
    `exit ${target} made no forward progress`);
  assert.ok(finite(row.minimumChassisClearanceM,`exit ${target} chassis clearance`) > 0,
    `exit ${target} has no positive chassis clearance`);
  const maximumAbsSteer = finite(row.maximumAbsSteer,`exit ${target} steering`);
  assert.ok(maximumAbsSteer >= 0 && maximumAbsSteer <= 1,
    `exit ${target} steering is outside the input range`);
  assert.ok(Array.isArray(row.wheels) && row.wheels.length === pinnedExitReplay.wheels.length,
    `exit ${target} must report four wheels`);
  pinnedExitReplay.wheels.forEach((id,index) => verifyWheel(row.wheels[index],id,target,row.sampledTicks));
}

function serverSetupBlob(revision, cwd) {
  const git = args => execFileSync('git',args,{
    cwd,encoding:'utf8',stdio:['ignore','pipe','pipe'],env:{...process.env,GIT_NO_LAZY_FETCH:'1'},
  }).trim();
  assert.equal(git(['cat-file','-t',revision]),'commit','server revision must identify a commit');
  return git(['rev-parse','--verify',revision+':avenlab-server/src/vehicle_setup.rs']);
}

export function verifyBrzExitNativeReport(report, readSetup = serverSetupBlob) {
  for (const key of ['schemaVersion','evidence','worldId','roadRevision','roadWitnessSha256'])
    assert.equal(report?.[key],pinnedExitReplay[key],`unexpected ${key}`);
  assert.equal(typeof report.serverRevision,'string','missing server code revision');
  assert.match(report.serverRevision,/^[0-9a-f]{40}$/,'invalid server code revision');
  assert.equal(report?.vehicle?.id,pinnedExitReplay.vehicleId,'unexpected vehicle');
  assert.equal(report?.vehicle?.setupBlob,pinnedExitReplay.vehicleSetupBlob,
    'vehicle setup revision changed');
  assert.equal(readSetup(report.serverRevision),report.vehicle.setupBlob,
    'reported vehicle setup differs from the server commit');
  verifyEntry(report.entry);
  assert.ok(Array.isArray(report.cases) && report.cases.length === pinnedExitReplay.targets.length,
    'native report must contain exactly two exits');
  const rows = new Map(report.cases.map(row => [row.target,row]));
  assert.equal(rows.size,pinnedExitReplay.targets.length,'native report has duplicate exits');
  pinnedExitReplay.targets.forEach(target => verifyCase(rows.get(target),target));
  return {
    evidence:report.evidence,
    serverRevision:report.serverRevision,
    roadRevision:report.roadRevision,
    roadWitnessSha256:report.roadWitnessSha256,
    targets:pinnedExitReplay.targets,
    minimumChassisClearanceM:Math.min(...report.cases.map(row => row.minimumChassisClearanceM)),
    totalInputPackets:report.cases.reduce((sum,row) => sum+row.inputPackets,0),
  };
}

if (import.meta.main) {
  const path = process.argv[2];
  assert.ok(path,'usage: node scripts/physics/verify-brz-exit-native-report.mjs REPORT.json [SERVER_CHECKOUT]');
  console.log(JSON.stringify(verifyBrzExitNativeReport(JSON.parse(readFileSync(path,'utf8')),
    revision => serverSetupBlob(revision,process.argv[3])),null,2));
}

import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const wheels = ['FL', 'FR', 'RL', 'RR'];
const commit = /^[0-9a-f]{40}$/;
const digest = /^[0-9a-f]{64}$/;
const expected = {
  caseId: 'south-bay-i5-return-winding-v1',
  codeRevision: '4e8eaa7b2953e1eb16116f879fd4441328126f09',
  worldRevision: '8936913b77ce71f693213561c2d261402719a2d1',
  sourceCollisionSha256: 'afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9',
  vehicleId: 'stock-brz',
};

function vector(value, length, label) {
  assert.ok(Array.isArray(value) && value.length === length && value.every(Number.isFinite),
    `${label} must contain ${length} finite numbers`);
  return value;
}

function target(trace) {
  assert.equal(trace.version, 1);
  assert.equal(trace.caseId, expected.caseId);
  const value = trace.target;
  assert.ok(value && typeof value === 'object' && !Array.isArray(value));
  assert.match(value.codeRevision, commit, 'invalid codeRevision');
  assert.match(value.worldRevision, commit, 'invalid worldRevision');
  for (const field of ['sourceCollisionSha256', 'geometrySha256', 'vertexSetSha256',
    'inputTraceSha256']) assert.match(value[field], digest, `invalid ${field}`);
  for (const [field, wanted] of Object.entries(expected)) {
    if (field !== 'caseId') assert.equal(value[field], wanted, `unexpected ${field}`);
  }
  for (const field of ['vehicleId', 'colliderId', 'faceOrder']) {
    assert.equal(typeof value[field], 'string');
    assert.ok(value[field].length > 0, `missing ${field}`);
  }
  return value;
}

function contact(wheel, colliderId, label) {
  assert.equal(typeof wheel.grounded, 'boolean');
  assert.ok(Number.isFinite(wheel.suspensionCompressionM) && wheel.suspensionCompressionM >= 0,
    `${label} has invalid suspension compression`);
  if (!wheel.grounded) {
    assert.equal(wheel.colliderId, null, `${label} has an ungrounded collider`);
    assert.equal(wheel.contactPoint, null, `${label} has an ungrounded point`);
    assert.equal(wheel.contactNormal, null, `${label} has an ungrounded normal`);
    return;
  }
  assert.equal(wheel.colliderId, colliderId, `${label} contacted an unexpected collider`);
  vector(wheel.contactPoint, 3, `${label} contact point`);
  const normal = vector(wheel.contactNormal, 3, `${label} contact normal`);
  const magnitude = Math.hypot(...normal);
  assert.ok(Math.abs(magnitude - 1) <= 1e-3, `${label} contact normal is not unit length`);
}

export function validateContactTrace(trace) {
  const metadata = target(trace);
  assert.ok(Array.isArray(trace.samples) && trace.samples.length > 0, 'missing contact samples');
  const ids = new Set();
  for (const sample of trace.samples) {
    assert.equal(typeof sample.poseId, 'string');
    assert.ok(sample.poseId.length > 0 && !ids.has(sample.poseId), 'duplicate or empty pose ID');
    ids.add(sample.poseId);
    vector(sample.position, 3, `${sample.poseId} position`);
    const rotation = vector(sample.rotation, 4, `${sample.poseId} rotation`);
    assert.ok(Math.abs(Math.hypot(...rotation) - 1) <= 1e-6,
      `${sample.poseId} rotation is not normalized`);
    assert.ok(Number.isSafeInteger(sample.resetCount) && sample.resetCount >= 0,
      `${sample.poseId} has an invalid reset count`);
    assert.ok(Array.isArray(sample.wheels));
    assert.deepEqual(sample.wheels.map(row => row.wheel).sort(), wheels,
      `${sample.poseId} must contain each stock BRZ wheel exactly once`);
    for (const row of sample.wheels) contact(row, metadata.colliderId,
      `${sample.poseId}/${row.wheel}`);
  }
  return trace;
}

function sameSetup(control, candidate) {
  assert.equal(control.caseId, candidate.caseId, 'case ID changed');
  for (const field of ['codeRevision', 'worldRevision', 'sourceCollisionSha256',
    'vertexSetSha256', 'inputTraceSha256', 'vehicleId']) {
    assert.equal(control.target[field], candidate.target[field], `${field} changed`);
  }
  assert.notEqual(control.target.geometrySha256, candidate.target.geometrySha256,
    'control and candidate geometry digests must identify different face order');
  assert.notEqual(control.target.faceOrder, candidate.target.faceOrder,
    'control and candidate must name different face order');
  assert.equal(control.target.faceOrder, 'source-upward');
  assert.equal(candidate.target.faceOrder, 'candidate-reversed');
  assert.equal(control.samples.length, candidate.samples.length, 'sample count changed');
  for (let index = 0; index < control.samples.length; index++) {
    const a = control.samples[index], b = candidate.samples[index];
    assert.equal(a.poseId, b.poseId, 'pose order changed');
    assert.deepEqual(a.position, b.position, `${a.poseId} position changed`);
    assert.deepEqual(a.rotation, b.rotation, `${a.poseId} rotation changed`);
  }
}

function summarize(trace) {
  const rows = trace.samples.flatMap(sample => sample.wheels.map(wheel => ({sample, wheel})));
  const grounded = rows.filter(row => row.wheel.grounded);
  const normals = grounded.map(row => row.wheel.contactNormal[1]);
  const suspension = rows.map(row => row.wheel.suspensionCompressionM);
  return {
    faceOrder: trace.target.faceOrder,
    geometrySha256: trace.target.geometrySha256,
    colliderId: trace.target.colliderId,
    samples: trace.samples.length,
    groundedContacts: grounded.length,
    expectedContacts: rows.length,
    firstLoss: rows.find(row => !row.wheel.grounded)?.sample.poseId ?? null,
    minimumNormalY: normals.length ? Math.min(...normals) : null,
    suspensionRangeM: [Math.min(...suspension), Math.max(...suspension)],
    maximumResetCount: Math.max(...trace.samples.map(sample => sample.resetCount)),
  };
}

export function compareContactTraces(controlValue, candidateValue, {requireParity = false} = {}) {
  const control = validateContactTrace(controlValue);
  const candidate = validateContactTrace(candidateValue);
  sameSetup(control, candidate);
  const result = {caseId: control.caseId, codeRevision: control.target.codeRevision,
    worldRevision: control.target.worldRevision,
    sourceCollisionSha256: control.target.sourceCollisionSha256,
    inputTraceSha256: control.target.inputTraceSha256,
    vehicleId: control.target.vehicleId,
    control: summarize(control), candidate: summarize(candidate)};
  if (requireParity) {
    for (const [name, row] of [['control', result.control], ['candidate', result.candidate]]) {
      assert.equal(row.groundedContacts, row.expectedContacts, `${name} lost wheel contact`);
      assert.ok(row.minimumNormalY > 0, `${name} reported a non-upward contact normal`);
      assert.equal(row.maximumResetCount, 0, `${name} used a reset`);
    }
  }
  return result;
}

if (import.meta.main) {
  assert.ok(process.argv[2] && process.argv[3],
    'usage: node i5-return-native-contact-compare.mjs CONTROL.json CANDIDATE.json [--require-parity]');
  const read = path => JSON.parse(readFileSync(path, 'utf8'));
  console.log(JSON.stringify(compareContactTraces(read(process.argv[2]), read(process.argv[3]),
    {requireParity: process.argv.includes('--require-parity')}), null, 2));
}

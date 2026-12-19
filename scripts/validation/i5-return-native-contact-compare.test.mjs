import assert from 'node:assert/strict';
import test from 'node:test';
import {compareContactTraces, validateContactTrace} from './i5-return-native-contact-compare.mjs';

const digest = marker => marker.repeat(64).slice(0, 64);
const wheel = (id, colliderId, edit = {}) => ({wheel:id, grounded:true,
  colliderId, contactPoint:[1, 7, 2], contactNormal:[0, 1, 0],
  suspensionCompressionM:0.12, ...edit});

function trace(faceOrder, geometry, colliderId) {
  return {version:1, caseId:'south-bay-i5-return-winding-v1', target:{
    codeRevision:'4e8eaa7b2953e1eb16116f879fd4441328126f09',
    worldRevision:'8936913b77ce71f693213561c2d261402719a2d1',
    sourceCollisionSha256:'afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9',
    geometrySha256:digest(geometry),
    vertexSetSha256:digest('c'), inputTraceSha256:digest('d'),
    vehicleId:'stock-brz', colliderId, faceOrder,
  }, samples:['entry','middle','exit'].map((poseId, index) => ({poseId,
    position:[100 + index, 7.4, 200], rotation:[0, 0, 0, 1], resetCount:0,
    wheels:['FL','FR','RL','RR'].map(id => wheel(id, colliderId)),
  }))};
}

test('matched fixed-pose receipts retain four named contacts and separate face-order identities', () => {
  const control = trace('source-upward','1','source-pavement');
  const candidate = trace('candidate-reversed','2','return-candidate');
  const result = compareContactTraces(control, candidate, {requireParity:true});
  assert.equal(result.control.groundedContacts, 12);
  assert.equal(result.candidate.groundedContacts, 12);
  assert.equal(result.control.minimumNormalY, 1);
  assert.deepEqual(result.candidate.suspensionRangeM, [0.12,0.12]);
});

test('a candidate loss remains reportable but cannot pass the parity gate', () => {
  const control = trace('source-upward','1','source-pavement');
  const candidate = trace('candidate-reversed','2','return-candidate');
  Object.assign(candidate.samples[1].wheels[2], {grounded:false, colliderId:null,
    contactPoint:null, contactNormal:null, suspensionCompressionM:0});
  const result = compareContactTraces(control, candidate);
  assert.equal(result.candidate.firstLoss, 'middle');
  assert.equal(result.candidate.groundedContacts, 11);
  assert.throws(() => compareContactTraces(control, candidate, {requireParity:true}),
    /candidate lost wheel contact/);
});

test('the matched comparison rejects changed source, controls, vertices or poses', () => {
  const control = trace('source-upward','1','source-pavement');
  for (const mutate of [
    value => value.target.worldRevision = '0'.repeat(40),
    value => value.target.inputTraceSha256 = digest('e'),
    value => value.target.vertexSetSha256 = digest('f'),
    value => value.samples[0].position[0] += 0.01,
  ]) {
    const candidate = trace('candidate-reversed','2','return-candidate');
    mutate(candidate);
    assert.throws(() => compareContactTraces(control, candidate));
  }
});

test('invalid wheel identity, collider attribution, normals and reset counts fail closed', () => {
  for (const mutate of [
    value => value.samples[0].wheels.pop(),
    value => value.samples[0].wheels[0].wheel = 'FR',
    value => value.samples[0].wheels[0].colliderId = 'other',
    value => value.samples[0].wheels[0].contactNormal = [0, 2, 0],
    value => value.samples[0].resetCount = -1,
  ]) {
    const value = trace('source-upward','1','source-pavement');
    mutate(value);
    assert.throws(() => validateContactTrace(value));
  }
});

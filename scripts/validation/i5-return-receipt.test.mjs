import test from 'node:test';
import assert from 'node:assert/strict';
import {compareReceipt, meshes, pinned} from './i5-return-receipt.mjs';

const producerRevision = '5bd9e1ec1451584663ce74bacf0d08d5b3acac2d';

function synthetic() {
  return {...pinned, codeRevision:producerRevision, wheelContactSource:'server-suspension', reports:Object.entries(meshes).map(([variant,geometrySha256],generation) => {
    const handle = [3,generation];
    return {variant,geometrySha256,candidateCollider:handle,
      samples:Array.from({length:16}, (_,i) => ({rowIndex:5+2*i,minimumChassisClearanceM:0.3,
        chassisColliderIds:Array(4).fill(handle),
        wheelContacts:['FL','FR','RL','RR'].map(id => ({
          id,collider:handle,normal:[0,1,0],compressionM:0.125,compressionRatio:0.25,
        }))}))};
  })};
}
test('compares compression by wheel identity across independent Rapier worlds', () => {
  const input = synthetic();
  const row = input.reports[1].samples[6];
  row.wheelContacts.reverse();
  row.wheelContacts[0].compressionM = 0.25;
  row.minimumChassisClearanceM = 0.1;
  const summary = compareReceipt(input);
  assert.equal(summary.codeRevision,producerRevision);
  assert.equal(summary.wheelContactSource,'server-suspension');
  assert.deepEqual(summary.largestCompressionDelta,{rowIndex:17,wheel:'RR',meters:0.125});
  assert.deepEqual(summary.minimumClearanceM,{control:0.3,reversed:0.1});
});
test('requires suspension attribution even when every secondary ray matches the candidate', () => {
  const receipt = synthetic();
  delete receipt.wheelContactSource;
  assert.throws(() => compareReceipt(receipt), /wheelContactSource/);
  receipt.wheelContactSource = 'wheel-center-ray';
  assert.throws(() => compareReceipt(receipt), /wheelContactSource/);
});
test('rejects stale identities, missing poses, duplicate wheels and invalid native hits', () => {
  for (const mutate of [
    r => { r.inputSha256 = 'stale'; }, r => { r.reports[1].geometrySha256 = meshes.control; },
    r => r.reports[0].samples.pop(),
    r => { r.reports[1].samples[0].wheelContacts[1].id = 'FL'; },
    r => { r.reports[1].samples[0].wheelContacts[0].normal = [0,-1,0]; },
    r => { r.reports[1].samples[0].chassisColliderIds[0] = [3,0]; },
    r => { r.reports[1].samples[0].minimumChassisClearanceM = 1.1; },
  ]) {
    const receipt = synthetic(); mutate(receipt); assert.throws(() => compareReceipt(receipt));
  }
});

test('requires the server code pin independently of the world and mesh pins', () => {
  const receipt = synthetic();
  delete receipt.codeRevision;
  assert.throws(() => compareReceipt(receipt), /codeRevision/);
  receipt.codeRevision = receipt.sourceRevision;
  assert.throws(() => compareReceipt(receipt), /codeRevision/);
});

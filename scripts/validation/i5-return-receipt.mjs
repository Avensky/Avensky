import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

export const pinned = Object.freeze({
  schema: 'avensky-i5-return-native-v1',
  codeRevision: '5bd9e1ec1451584663ce74bacf0d08d5b3acac2d',
  sourceRevision: '8936913b77ce71f693213561c2d261402719a2d1',
  fixtureId: 'south-bay-i5-return-surface-v1',
  connectionId: 'south-bay-i5-return-surface-v1:ramp-4291-to-i5-3608',
  colliderId: 'south-bay-i5-return-surface-v1:firm-collider',
  colliderRevisionSha256: '9e8f3bc1170674ca6b632f2d1e5f517024e2f73e418a11f04bbcae2ea4affe48',
  inputSha256: '528e80806c799141bdc82c8d2d559dca1d78863e36a1b70e1e462f9983ec409a',
  sourceCollisionSha256: 'ec81d17908accd9ccf56df6a720e99a3bac859c644fee07b1b5e6701b4ef03a8',
  navigationSha256: '50ec75570777a55dc2c741e97ef5d7fb1c8eaf2021fc26f313ef36e433b0fd32',
  pairedReleaseSha256: 'df339ff7058cc3a71b32a09ea08d1bc87b7c573e36820a9d63a89acad1a08500',
});
export const meshes = Object.freeze({
  control: '8a56bd242a752c4e47b23edeba8fa4028e5e348f7a463d9081d1d6f75a8a0556',
  reversed: 'd9f2f7300759cbbbbba4450d7f4adccf0046eb128015bee666cce91927fe3f4c',
});
const wheels = ['FL','FR','RL','RR'];

export function compareReceipt(receipt) {
  assert.equal(receipt.wheelContactSource, 'server-suspension', 'wheelContactSource');
  for (const [key,value] of Object.entries(pinned)) assert.equal(receipt[key],value,key);
  assert.deepEqual(receipt.reports.map(r => r.variant), Object.keys(meshes));
  const [control,reversed] = receipt.reports;
  for (const r of receipt.reports) {
    assert.equal(r.geometrySha256, meshes[r.variant], 'geometry');
    assert.ok(Array.isArray(r.candidateCollider) && r.candidateCollider.length === 2 &&
      r.candidateCollider.every(n => Number.isInteger(n) && n >= 0 && n <= 0xffffffff), 'handle');
    assert.deepEqual(r.samples.map(s => s.rowIndex), Array.from({length:16}, (_,i) => 5+2*i));
    for (const s of r.samples) {
      const at = r.variant + ' row ' + s.rowIndex;
      assert.ok(Number.isFinite(s.minimumChassisClearanceM) && s.minimumChassisClearanceM >= 0 &&
        s.minimumChassisClearanceM <= 1, at + ' chassis ray');
      assert.deepEqual(s.chassisColliderIds, Array(4).fill(r.candidateCollider), at);
      assert.deepEqual(s.wheelContacts.map(w => w.id).sort(), wheels, at);
      for (const w of s.wheelContacts) {
        const label = at + ' ' + w.id;
        assert.deepEqual(w.collider,r.candidateCollider,label);
        assert.ok(Array.isArray(w.normal) && w.normal.length === 3 && w.normal.every(Number.isFinite) &&
          Math.abs(Math.hypot(...w.normal)-1) <= 0.001 && w.normal[1] > 0, label + ' normal');
        assert.ok(Number.isFinite(w.compressionM) && w.compressionM >= 0 &&
          Number.isFinite(w.compressionRatio), label + ' suspension');
      }
    }
  }
  let largestCompressionDelta;
  for (const [i,sample] of control.samples.entries()) {
    for (const wheel of sample.wheelContacts) {
      const other = reversed.samples[i].wheelContacts.find(w => w.id === wheel.id);
      const meters = Math.abs(other.compressionM-wheel.compressionM);
      if (!largestCompressionDelta || meters > largestCompressionDelta.meters)
        largestCompressionDelta = {rowIndex:sample.rowIndex, wheel:wheel.id, meters};
    }
  }
  return {codeRevision:receipt.codeRevision, inputSha256:receipt.inputSha256, wheelContactSource:receipt.wheelContactSource, largestCompressionDelta,
    minimumClearanceM:Object.fromEntries(receipt.reports.map(r =>
      [r.variant, Math.min(...r.samples.map(s => s.minimumChassisClearanceM))]))};
}
if (import.meta.main) console.log(JSON.stringify(compareReceipt(JSON.parse(readFileSync(process.argv[2],'utf8'))),null,2));

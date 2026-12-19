import assert from 'node:assert/strict';
import test from 'node:test';
import { mouthAlignment } from './i5-sr905-mouth-alignment.mjs';

const revision = 'f786ff72879b2acc134aae3755ae703cfd0e4f34';

test('the fitted receiver mouth retains pinned GPS support and road metadata', () => {
  const result = mouthAlignment(revision);
  assert.equal(result.candidateId, 'south-bay-i5-sr905-receiver-fit-v1');
  assert.equal(result.candidateSha256,
    '09c56630774320a0aaeaee809fdc0ecb1e0ecf05619e0a7b4fc32d20e071c7aa');
  assert.equal(result.metadataPreserved, true);
  assert.deepEqual(result.laneResults.map(lane => lane.laneIndex),
    [4154, 4155, 4156, 4157, 4158, 4159, 4160, 4161, 4290, 4291]);
  assert.ok(result.laneResults.every(lane => lane.samples >= 8));
  assert.equal(result.status, 'blocked-gps-height-residual');
  assert.equal(result.candidateWithinControlEnvelope, false);
  assert.ok(result.maxVerticalResidualM > result.controlMaxVerticalResidualM);
  assert.ok(result.maxResidualIncreaseM > 0.024 && result.maxResidualIncreaseM < 0.025);
  assert.deepEqual(result.laneResults.filter(lane => lane.residualChangeM > 0.02)
    .map(lane => lane.laneIndex), [4158]);
});

test('the alignment check rejects the older conflicting draft map', () => {
  assert.throws(() => mouthAlignment(
    'f311e2ca52ea68859198413a12b00d5a5b322749'), { code: 'ERR_ASSERTION' });
});

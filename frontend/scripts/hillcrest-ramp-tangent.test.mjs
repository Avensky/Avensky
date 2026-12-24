import assert from 'node:assert/strict';
import test from 'node:test';
import { hillcrestTangent } from './hillcrest-ramp-tangent.mjs';

const report = hillcrestTangent();

test('tangent between the directed lanes stays within the BRZ lock through lane 4880', () => {
  assert.deepEqual(report.lanes, [3716,4878,4880]);
  assert.equal(report.sourcePath.withinLock, false);
  assert.equal(report.tangentPath.withinLock, true);
  assert.ok(Math.abs(report.sourcePath.peakSteerDeg - 78.476789) < 1e-5);
  assert.ok(Math.abs(report.tangentPath.peakSteerDeg - 13.412443) < 1e-5);
  assert.equal(report.tangentPath.largestUncoveredM2, 0);
  assert.ok(report.frontAxlePathXZ.length > 30);
});

test('all four wheel paths enter a raised portion of the original ramp', () => {
  const expected = new Map([
    ['front/-0.84',1.427411], ['front/0.84',1.865993],
    ['rear/-0.89',1.455241], ['rear/0.89',1.938933],
  ]);
  for (const {axle,lateralM,feederY,rampY,rampMinusFeederM} of report.tangentPath.wheelEntries) {
    const key = axle + '/' + lateralM;
    assert.ok(Math.abs(expected.get(key) - rampMinusFeederM) < 1e-5);
    assert.equal(rampY-feederY, rampMinusFeederM);
    expected.delete(key);
  }
  assert.equal(expected.size, 0);
});

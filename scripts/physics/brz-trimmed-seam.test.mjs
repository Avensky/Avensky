import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {measureTrimmedSeam} from './brz-trimmed-seam.mjs';

test('refuses an earlier road fixture before loading vehicle dependencies',async()=>{
  await assert.rejects(measureTrimmedSeam({}),/unexpected trimmed road fixture/);
});

const {BRZ_TRIMMED,BRZ_SOURCE}=process.env;
test('stock upright BRZ suspension queries on both headings along the trimmed seam',{
  skip:BRZ_TRIMMED || BRZ_SOURCE ? false : 'requires road fixture and pinned collision checkout',
},async()=>{
  const {results}=await measureTrimmedSeam(JSON.parse(readFileSync(BRZ_TRIMMED,'utf8')),BRZ_SOURCE);
  for(const [heading,wheel,expectedMargin,expectedClearance,installedBeyond] of [
    ['towardFreeway','frontMinusX',-.377994,.421493,18],
    ['towardWestbound','rearPlusX',-.378182,.411478,16],
  ]) {
    const control=results.installed[heading], candidate=results.trimmed[heading];
    assert.equal(control.poses,39);
    assert.equal(control.supportedPoses,39);
    assert.equal(control.posesBeyondDroop,installedBeyond);
    assert.equal(candidate.poses,control.poses);
    assert.equal(candidate.supportedPoses,3);
    assert.equal(candidate.posesBeyondDroop,candidate.supportedPoses);
    assert.equal(candidate.chassisSamples,candidate.supportedPoses);
    assert.equal(candidate.minimumDroopMargin.wheel,wheel);
    assert.ok(Math.abs(candidate.minimumDroopMargin.marginM-expectedMargin)<1e-5);
    assert.ok(Math.abs(candidate.minimumChassis.clearanceM-expectedClearance)<1e-5);
    assert.equal(candidate.minimumDroopMargin.owner,'south-bay-i5-sr905-trimmed-parent-v1');
  }
});

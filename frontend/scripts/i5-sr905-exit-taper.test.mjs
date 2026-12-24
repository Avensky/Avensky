import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import { exitTaper } from './i5-sr905-exit-taper.mjs';

const main = 'f786ff72879b2acc134aae3755ae703cfd0e4f34';
const receipt = exitTaper(main);
const close = (actual, expected) => assert.ok(Math.abs(actual-expected)<1e-6, `${actual} vs ${expected}`);

test('serialized taper begins on lane 3602 and widens outward without a pinch or reversed station', () => {
  const {patch,laneWidthM} = receipt;
  const {lanes} = JSON.parse(execFileSync('git',['show',main+':avenlab-server/src/assets/navigation/binational_practice.json'],
    {maxBuffer:32*1024*1024}));
  const {start,end,next} = lanes[3602];
  assert.ok(next.includes(4290));
  assert.deepEqual(receipt.sourceAdjacency,[3602,4290]);
  const dx = end.x-start.x, dz = end.z-start.z, length = Math.hypot(dx,dz);
  const measured = patch.terrain.points.map(([x,,z]) => {
    const rx = patch.position[0]+x*patch.size[0]-start.x, rz = patch.position[2]+z*patch.size[2]-start.z;
    return {station:(rx*dx+rz*dz)/length, lateral:(rz*dx-rx*dz)/length};
  });
  let previous = -Infinity;
  for (let i=0; i<measured.length; i+=2) {
    const [outer,inner] = measured.slice(i,i+2);
    close(outer.lateral-inner.lateral,laneWidthM);
    const center = (outer.lateral+inner.lateral)/2;
    if (i===0) close(center,0);
    if (i>=measured.length-4) close(center,laneWidthM);
    assert.ok(center>=previous-1e-8);
    if (i) assert.ok(outer.station>measured[i-2].station && inner.station>measured[i-1].station);
    previous = center;
  }
  assert.equal(receipt.patchSha256,'31af69d625251c934f320f2ab11403d7eccfe51ef4aae26fef6eaff85e282788');
});

test('an earlier climb meets the study grade and retains the receiver seam at the cost of more extension', () => {
  const original = exitTaper(main,{useShoulderStation:true});
  close(original.maxAbsGradePct,12.348372);
  close(receipt.maxAbsGradePct,7.205650);
  close(receipt.maxAbsCrossSlopePct,5.285613);
  close(original.outsideFreewayM2,4.814288);
  close(receipt.outsideFreewayM2,5.788902);
  assert.deepEqual(receipt.mouthCenter,original.mouthCenter);
  for (const r of [original,receipt]) {
    close(r.startSeamErrorM,0);
    close(r.receiverSeamErrorM,0);
    close(r.westInteriorOverlapM2,0);
  }
});

test('barrier clearance and the outstanding plan gap to the directed ramp are independently visible', () => {
  const b = receipt.authoredBarriers;
  assert.equal(b.plasticBoxes,40);
  assert.equal(b.parapets,12);
  assert.equal(b.nearest.id,'end-sr905-west-0');
  close(b.nearest.distanceM,91.008619);
  assert.ok(b.parapetLowerBoundM>261);
  close(receipt.mouthToRampStartPlanM,15.945131);
  close(receipt.mouthToRampSegmentPlanM,8.228048);
  close(receipt.headingChangeDeg,116.711970);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {area} from '../../scripts/i5-sr905-support-footprint.mjs';
import {faceGradePct} from '../../scripts/i5-sr905-protected-cut-blend.mjs';
import {terrainOffsets} from '../../scripts/i5-sr905-return-terrain.mjs';
import {downstreamLanding, downstreamMesh, returnApproachScreen} from '../../scripts/i5-sr905-return-downstream.mjs';

test('both feeder roads reach node 1258 but the original ramp occupies through lane 4156', () => {
  const receipt = returnApproachScreen();
  assert.equal(receipt.node,1258);
  assert.equal(receipt.rampIndex,4291);
  assert.deepEqual(receipt.feeders.map(row=>row.index),[4154,4155,4160,4161]);
  for (const [i, row] of receipt.feeders.entries()) {
    assert.ok(Math.abs(row.headingChangeDeg - (i < 2 ? 179.219149 : 12.528577)) < 1e-6);
    assert.ok(Math.abs(row.endpointGapM - [5.154480,8.804430,14.489261,15.323264][i]) < 1e-6);
  }
  assert.ok(Math.abs(receipt.halfWidthM-1.825) < 1e-8);
  assert.ok(Math.abs(receipt.rampPlanLengthM-50.544370) < 1e-6);
  const [first,second] = receipt.protectedLanes;
  assert.deepEqual([first.index,second.index],[4156,4157]);
  assert.ok(Math.abs(first.rampCenterlineInsideM-receipt.rampPlanLengthM) < 1e-8);
  assert.equal(second.rampCenterlineInsideM,0);
  const study = receipt.outerStripStudy;
  assert.ok(Math.abs(study.shiftM-8.084289)<1e-6);
  assert.ok(Math.abs(study.originalOverlapM2-162.251441)<1e-6);
  assert.ok(study.shiftedOverlapM2<1e-8);
  assert.deepEqual(study.pavementCoverage.map(row=>row.road),['bi-sr905-west-0','bi-i5-1-0']);
  assert.ok(Math.abs(study.pavementCoverage[0].coveredM2-151.935068)<1e-6);
  assert.ok(Math.abs(study.pavementCoverage[1].coveredM2-24.135207)<1e-6);
  assert.ok(Math.abs(study.facesXZ.reduce((sum,face)=>sum+area(face),0)-
    receipt.rampPlanLengthM*2*study.halfWidthM)<1e-8);
});

test('lane 3608 contains a supported downstream strip with enough run for the row-17 witness', () => {
  const fit = downstreamLanding();
  assert.equal(fit.parentMesh, '01dcf8e7f00885f219263c4bcfe6a41054760529b89d4d2d0b9b8f85fd9db821');
  assert.deepEqual(fit.sourceAdjacency, [4291, 3608]);
  assert.equal(fit.status, 'inactive-plan-footprint-only');
  assert.equal(fit.owner, 'bi-i5-1-0');
  assert.equal(fit.extensionM, 4);
  assert.ok(Math.abs(fit.areaM2 - 14.6) < 1e-8);
  assert.ok(Math.abs(fit.receiverAreaM2 - fit.areaM2) < 1e-8);
  assert.ok(Math.abs(fit.laneAreaM2 - fit.areaM2) < 1e-8);
  assert.ok(fit.neighborAreaM2 < 1e-8);
  assert.ok(Math.abs(fit.descentMarginM - 0.013702130) < 1e-8);
});

test('moving the strip and wing seams clears collider 214 while SR-905 west still overlaps', () => {
  const fit = downstreamMesh();
  assert.equal(fit.fixtureId, 'south-bay-i5-return-downstream-mesh-v1');
  assert.equal(fit.status, 'inactive-pending-SR905-level-and-clearance');
  assert.equal(fit.triangles.length, 105);
  const bytes = Buffer.alloc(fit.triangles.length * 9 * 8);
  fit.triangles.flat(2).forEach((value, i) => bytes.writeDoubleLE(value, i * 8));
  assert.equal(createHash('sha256').update(bytes).digest('hex'), fit.triangleFloat64LeSha256);
  assert.equal(fit.rampConstraintCount, 318);
  for (const [a,b,c] of fit.triangles) {
    assert.ok((b[2]-a[2])*(c[0]-a[0]) - (b[0]-a[0])*(c[2]-a[2]) > 0);
    assert.ok(faceGradePct([a,b,c]) <= 3);
  }
  const world = JSON.parse(execFileSync('git', ['show', fit.worldRevision +
    ':avenlab-server/src/assets/blocks/binational_practice_colliders.json'], {maxBuffer: 64e6}));
  const wing = fit.triangles.slice(86);
  const wingArea = wing.reduce((sum, face) => sum + area(face.map(([x,,z]) => [x,z])), 0);
  const [wingSupport] = terrainOffsets(wing, [world.authored_layout.objects[193]]);
  assert.ok(Math.abs(wingSupport.overlapAreaM2 - wingArea) < 1e-8);
  const offsets = terrainOffsets(fit.triangles, world.authored_layout.objects);
  const source = (index, id) => {
    const row = offsets.find(r => r.sourceIndex === index);
    assert.equal(row.id, id);
    return row;
  };
  const ramp = source(214, 'bi-i5-905-ramp-0'), receiver = source(193, 'bi-i5-1-0');
  assert.ok(Math.abs(ramp.highest.deltaM) < 1e-8);
  assert.ok(Math.abs(receiver.highest.deltaM) < 1e-8);
  const crossing = source(208, 'bi-sr905-west-0');
  const lanes = fit.crossing.lanes;
  assert.equal(lanes.length, 12);
  assert.deepEqual(lanes.filter(row => row.feedsRamp).map(row => row.laneIndex), [4154,4155]);
  const overlaps = lanes.filter(row => row.coveredM > 1e-8);
  assert.deepEqual(overlaps.map(row => [row.laneIndex,row.from,row.to,row.feedsRamp]),
    [[4156,1258,1257,false], [4157,1258,1257,false]]);
  assert.ok(Math.abs(overlaps[0].coveredM - 45.335105) < 1e-6);
  assert.ok(Math.abs(overlaps[1].coveredM - 4.443921) < 1e-6);
  assert.deepEqual(fit.crossing.maximum, crossing.highest);
  assert.ok(Math.abs(crossing.highest.deltaM - 0.186568447) < 1e-7);
  assert.ok(Math.abs(crossing.lowest.deltaM - 0.007273581) < 1e-7);
});

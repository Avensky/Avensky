import assert from 'node:assert/strict';
import test from 'node:test';
import {returnRefit} from '../../scripts/i5-sr905-return-refit.mjs';

test('upstream return refit starts on ramp and measures the whole-width grade gate',()=>{
  const result=returnRefit();
  assert.deepEqual(result.sourceAdjacency,[4291,3608]);
  assert.equal(result.neighborLane,3607);
  assert.ok(Math.abs(result.upstreamExtensionM-20.586939)<1e-6);
  assert.ok(Math.abs(result.entryStationM-14.300189)<1e-6);
  assert.ok(result.solvedLowerBoundPct<=result.gradeLimitPct+1e-9);
  assert.ok(Math.abs(result.profileGradesPct[0]-2.624396)<1e-6);
  assert.ok(Math.abs(result.profileGradesPct[1]-2.971644)<1e-6);
  assert.ok(result.entrySeamErrorM<1e-9 && result.innerTerminalErrorM<1e-9 && result.boundaryErrorM<1e-9);
  assert.ok(Math.abs(result.lateralWingCoveredM2-result.lateralWingAreaM2)<1e-7);
  assert.equal(result.neighborOverlapM2,0);
  assert.equal(result.stripTriangleCount,84);
  assert.ok(Math.abs(result.maxStripGradePct-3.561412)<1e-6);
  assert.ok(Math.abs(result.maxWingGradePct-4.143894)<1e-6);
  assert.equal(result.maxGradeFaceIndex,85);
  assert.ok(Math.abs(result.maxCrossSlopePct-1.958604)<1e-6);
  assert.equal(result.geometrySha256,'80b36baaa375affe845d00af8f9d17fb787108edddffe7f9e7172754a804000e');
  assert.equal(result.status,'blocked-whole-width-face-grade');
  assert.equal(result.evidence,'offline source geometry; no installed object, navigation replacement or native contact');
});

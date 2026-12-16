import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {faceGradePct} from '../../scripts/i5-sr905-protected-cut-blend.mjs';
import {returnGradeFit,returnRefit} from '../../scripts/i5-sr905-return-refit.mjs';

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

test('actual-ramp and tapered-wing search reports the remaining 3D grade failure',()=>{
  const result=returnGradeFit();
  assert.deepEqual(result.sourceAdjacency,[4291,3608]);
  assert.equal(result.entryStationM,0);
  assert.ok(Math.abs(result.extensionM-34.887128)<1e-6);
  assert.equal(result.wingStartRow,32);
  assert.equal(result.wingEndRow,41);
  assert.ok(Math.abs(result.wingLengthM-4.131678)<1e-6);
  assert.equal(result.wingTriangleCount,17);
  assert.ok(result.startSeamErrorM<1e-9 && result.endBoundaryErrorM<1e-9);
  assert.ok(result.wingCoveredErrorM2<1e-9);
  assert.equal(result.neighborOverlapM2,0);
  assert.ok(result.minSupportOffsetM>=-1e-9);
  assert.ok(Math.abs(result.maxSupportOffsetM-0.103643)<1e-6);
  assert.ok(Math.abs(result.maxStripGradePct-3.758144)<1e-6);
  assert.ok(Math.abs(result.maxWingGradePct-3.976797)<1e-6);
  assert.ok(Math.abs(result.maxGradePct-3.976797)<1e-6);
  assert.equal(result.maxGradeFaceIndex,85);
  assert.equal(result.solveAttempts.length,13);
  assert.ok(result.solveAttempts.every(row=>row.maxGradePct>result.gradeLimitPct));
  assert.equal(result.triangles.length,101);
  for (const [a,b,c] of result.triangles) {
    const normalY=(b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]);
    assert.ok(normalY>0,'every emitted strip and wing face must point up');
  }
  // Bound what retriangulation alone can achieve with these fitted vertices.
  const stripCount=result.triangles.length-result.wingTriangleCount;
  const bestQuadGrades=[];
  for (let i=0;i<stripCount;i+=2) {
    const [first,second]=result.triangles.slice(i,i+2);
    const [a,b,c]=first, [left,d,right]=second;
    assert.deepEqual(left,b);
    assert.deepEqual(right,c);
    const original=Math.max(faceGradePct(first),faceGradePct(second));
    const alternate=Math.max(faceGradePct([a,b,d]),faceGradePct([a,d,c]));
    bestQuadGrades.push(Math.min(original,alternate));
  }
  assert.equal(bestQuadGrades.filter(grade=>grade>result.gradeLimitPct).length,27);
  assert.ok(Math.abs(Math.max(...bestQuadGrades)-3.726285)<1e-6);
  const beforeWindingFix=result.triangles.map(([a,b,c])=>[a,c,b]);
  assert.equal(createHash('sha256').update(JSON.stringify(beforeWindingFix)).digest('hex'),'6a04336ef9ebfe37db984864d5e7ffb8f13d4cd55ace6a02d3b5cfd4ec6c7d74');
  assert.equal(result.status,'blocked-whole-width-face-grade');
  assert.equal(result.evidence,'offline source geometry; no installed object, navigation replacement or native contact');
});

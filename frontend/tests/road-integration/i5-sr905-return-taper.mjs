import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import test from 'node:test';
import {supportSampler} from '../../scripts/i5-sr905-receiver-fit.mjs';
import {returnSurface} from '../../scripts/i5-sr905-return-surface.mjs';
import {fillVolume,fixedPlanGrade,returnTaper,worldRevision} from '../../scripts/i5-sr905-return-taper.mjs';

test('affine lift integrates over either winding of a clipped pavement polygon',()=>{
  const plan=[[0,0],[2,0],[2,4],[0,4]];
  for (const corners of [plan,[...plan].reverse()]) {
    assert.equal(fillVolume(corners,([x,z])=>1+x+z),32);
    assert.throws(()=>fillVolume(corners,([x])=>x-1),/cut requires separate integration/);
  }
});

test('constant grade reaches the boundary and gives the exact extra run on a fixed path',()=>{
  for (const rise of [-1,1]) {
    const fit=fixedPlanGrade(8,8+rise,15,5,4);
    assert.equal(fit.minPeakGradePct,5);
    assert.equal(fit.additionalRunAtLimitM,5);
    assert.equal(fit.uniformGradeEdgeY,8+rise*.75);
  }
  assert.equal(fixedPlanGrade(0,0,15,5,4).additionalRunAtLimitM,0);
});

test('extended return retains the entrance mesh, clears the grade gate and meets the receiver',()=>{
  const source=returnSurface(worldRevision), candidate=returnTaper();
  assert.deepEqual(candidate.sourceAdjacency,[4291,3608]);
  assert.equal(candidate.triangles.length,source.triangles.length+80);
  assert.deepEqual(candidate.triangles.slice(0,64),source.triangles.slice(0,64));
  assert.ok(source.worstGrade.gradePct>83 && candidate.maxGradePct<3);
  assert.ok(candidate.minSampledEdgeOffsetM > -1e-9);
  assert.ok(Math.abs(candidate.maxSampledEdgeOffsetM-.377348)<1e-6);
  const {authored_layout}=JSON.parse(execFileSync('git',['show',
    worldRevision+':avenlab-server/src/assets/blocks/binational_practice_colliders.json'],{maxBuffer:64*1024*1024}));
  const pavement=supportSampler(authored_layout.objects.find(o=>o.id==='bi-i5-1-0'));
  const lastRow=candidate.triangles.at(-1).slice(1);
  for (const [side,[x,y,z]] of lastRow.entries()) {
    const [sx,,sz]=source.triangles.at(-1)[side+1];
    assert.ok(Math.abs(Math.hypot(x-sx,z-sz)-40)<1e-9);
    assert.ok(Math.abs(y-pavement([x,z]))<1e-9);
  }
  assert.equal(candidate.geometrySha256,'0a253bd7abd0edbcaf4975922f34c68d3b107595a639b229a149948613f281e1');
  assert.ok(Math.abs(candidate.originalLiftM3-4.365705)<1e-6);
  assert.ok(Math.abs(candidate.extensionLiftM3-23.255843)<1e-6);
  assert.equal(candidate.neighborLane,3607);
  assert.ok(Math.abs(candidate.neighborHalfWidthM-1.825)<1e-6 && candidate.neighborOverlapM2<1e-8);
  assert.deepEqual([candidate.raisedEdgeWitness.row,candidate.raisedEdgeWitness.edgeIndex],[33,1]);
  const sections=candidate.fixedPlanRows;
  assert.deepEqual(sections.map(s=>s.row),Array.from({length:49},(_,i)=>33+i));
  assert.deepEqual(sections.filter(s=>s.additionalRunAtLimitM>0).map(s=>s.row),
    [33,34,35,36,37,38,39,40,41]);
  assert.ok(Math.abs(sections[0].additionalRunAtLimitM-4.529112)<1e-6);
  assert.ok(Math.abs(sections[0].minPeakGradePct-3.750442)<1e-6);
  assert.equal(candidate.outwardTie.receiverId,'bi-i5-1-0');
  assert.ok(Math.abs(candidate.outwardTie.runM-2.956292)<1e-6);
  assert.ok(Math.abs(candidate.outwardTie.meanGradeToBoundaryPct+12.865176)<1e-6);
});

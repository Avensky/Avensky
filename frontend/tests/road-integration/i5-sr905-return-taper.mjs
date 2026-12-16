import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import test from 'node:test';
import {supportSampler} from '../../scripts/i5-sr905-receiver-fit.mjs';
import {returnSurface} from '../../scripts/i5-sr905-return-surface.mjs';
import {returnTaper,worldRevision} from '../../scripts/i5-sr905-return-taper.mjs';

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
});

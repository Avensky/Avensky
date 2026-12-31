import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {analyzeRefit,faceMetrics,roadRevision} from './i5-return-refit-review.mjs';

const git=(...args)=>execFileSync('git',args,{maxBuffer:64*1024*1024});

function emitRefit(t) {
  const checkout=mkdtempSync(join(tmpdir(),'i5-return-refit-review-'));
  t.after(()=>rmSync(checkout,{recursive:true,force:true}));
  execFileSync('tar',['-xf','-','-C',checkout],{input:git('archive',roadRevision,'--',
    'frontend/scripts','frontend/src/worldBuilder/document',
    'frontend/tests/fixtures/i5-sr905-road-release.json')});
  const output=execFileSync(process.execPath,
    [join(checkout,'frontend/scripts/i5-sr905-return-refit.mjs')],
    {maxBuffer:64*1024*1024});
  const path=join(checkout,'refit.json');
  writeFileSync(path,output);
  return {path,refit:JSON.parse(output)};
}

test('face grade is independent of winding while its contact normal is not',()=>{
  const upward=[[0,0,0],[0,0,2],[2,.1,0]];
  const a=faceMetrics(upward),b=faceMetrics([upward[0],upward[2],upward[1]]);
  assert.equal(a.upward,true);
  assert.equal(b.upward,false);
  assert.equal(a.gradePct,b.gradePct);
  assert.ok(a.gradePct>0);
});

test('the exact #542 refit remains downward-wound and above its face-grade gate',t=>{
  const {path,refit}=emitRefit(t);
  const result=analyzeRefit(refit);
  assert.deepEqual({triangles:result.triangles,up:result.upwardFaces,
    down:result.downwardFaces,nonManifold:result.nonManifoldEdges},
  {triangles:100,up:0,down:100,nonManifold:0});
  assert.equal(result.worstStrip.index,3);
  assert.ok(Math.abs(result.worstStrip.gradePct-3.561412388230239)<1e-10);
  assert.equal(result.worstWing.index,85);
  assert.ok(Math.abs(result.worstWing.gradePct-4.143893964609496)<1e-10);
  assert.deepEqual(result.releaseFailures,[
    '100 faces have negative Y normals',
    'strip face 3 is 3.561412%',
    'wing face 85 is 4.143894%',
  ]);
  const strict=spawnSync(process.execPath,
    ['scripts/validation/i5-return-refit-review.mjs',path,'--require-release'],
    {encoding:'utf8'});
  assert.equal(strict.status,1);
  assert.match(strict.stderr,/100 faces have negative Y normals/);
  assert.match(strict.stderr,/wing face 85 is 4\.143894%/);
  t.diagnostic(JSON.stringify(result));
});

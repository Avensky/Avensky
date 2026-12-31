import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';

const candidate = 'c3d22305e5613f57208495914580a8ce4db21899';
const world = 'f786ff72879b2acc134aae3755ae703cfd0e4f34';
const git = (...args) => execFileSync('git',args,{maxBuffer:64*1024*1024});

// Even/odd ray crossing also handles polygons with repeated vertices.
function contains(polygon, x, z) {
  let inside = false;
  for (let i=0, j=polygon.length-1; i<polygon.length; j=i++) {
    const [ax,az] = polygon[j], [bx,bz] = polygon[i];
    if ((az>z)!==(bz>z) && x < ax+(z-az)*(bx-ax)/(bz-az)) inside = !inside;
  }
  return inside;
}

test('west entry cut intersects offset tracks along retained lane 4155', t => {
  const temp = mkdtempSync(join(tmpdir(),'west-offsets-'));
  t.after(()=>rmSync(temp,{recursive:true,force:true}));
  const files = git('archive',candidate,'frontend/scripts/i5-sr905-*.mjs',
    'frontend/src/worldBuilder/document','frontend/tests/fixtures/i5-sr905-road-release.json');
  execFileSync('tar',['-xf','-','-C',temp],{input:files});
  const result = JSON.parse(execFileSync(process.execPath,
    [join(temp,'frontend/scripts/i5-sr905-entry-ownership.mjs'),world]));
  assert.equal(result.fixtureId,'south-bay-i5-sr905-west-entry-ownership-v1');
  assert.equal(result.worldId,'binational_practice');
  assert.equal(result.revision,world);
  assert.deepEqual(result.sourceAdjacency,[3602,4290]);
  const nav = git('show',world+':avenlab-server/src/assets/navigation/binational_practice.json');
  assert.equal(createHash('sha256').update(nav).digest('hex'),result.navigationSha256);
  assert.equal(result.collisionSha256,'afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9');
  const {start,end,road} = JSON.parse(nav).lanes[4155];
  assert.equal(road,'bi-sr905-west-0');
  const run = Math.hypot(end.x-start.x,end.z-start.z);
  const dx = (end.x-start.x)/run, dz = (end.z-start.z)/run;
  // Sample at centimetre midpoints along three parallel lines in game X/Z.
  const counts = [-1,0,1].map(offset => {
    let hits = 0;
    for (let i=0; i<Math.floor(run*100); i++) {
      const s = (i+0.5)/100;
      const x = start.x+s*dx-offset*dz, z = start.z+s*dz+offset*dx;
      if (result.entryFan.polygons.some(p=>contains(p,x,z))) hits++;
    }
    return hits;
  });
  t.diagnostic('occupied centimetre samples at offsets -1/0/+1 m: '+counts.join('/'));
  assert.deepEqual(counts,[5,249,494]);
});

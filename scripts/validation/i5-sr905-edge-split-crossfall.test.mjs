import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';

const road = 'c7890be3f878b7b593d1cf66ab79629dbcbff1c8';
const world = 'f786ff72879b2acc134aae3755ae703cfd0e4f34';
const git = (...args) => execFileSync('git', args, {maxBuffer: 64 * 1024 * 1024});
const sha = data => createHash('sha256').update(data).digest('hex');
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} versus ${b}`);

// Sample the unsplit strip independently at the same two game X/Z positions.
function sampleParent(patch, [x,,z]) {
  assert.equal(patch.yaw, 0);
  assert.equal(patch.terrain.columns, 2);
  const points = patch.terrain.points.map(p => p.map((v,i) => patch.position[i] + patch.size[i]*v));
  const heights = [];
  for (let i = 0; i + 3 < points.length; i += 2) {
    const [a,b,c,d] = points.slice(i,i+4);
    for (const [p,q,r] of [[a,c,b],[b,c,d]]) {
      const dx=q[0]-p[0], dz=q[2]-p[2], ex=r[0]-p[0], ez=r[2]-p[2];
      const det=dx*ez-ex*dz;
      const u=((x-p[0])*ez-(z-p[2])*ex)/det, v=(dx*(z-p[2])-dz*(x-p[0]))/det;
      if (Math.min(u,v,1-u-v) >= -1e-8) heights.push(p[1]+u*(q[1]-p[1])+v*(r[1]-p[1]));
    }
  }
  assert.ok(heights.length > 0);
  heights.forEach(y => near(y,heights[0]));
  return heights[0];
}

test('edge split steepens a transverse edge on the I-5 widening', t => {
  const dir = mkdtempSync(join(tmpdir(),'validate-edge-split-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  execFileSync('tar',['-xf','-','-C',dir],{input:git('archive',road,'--','frontend/scripts',
    'frontend/src/worldBuilder/document','frontend/tests/fixtures/i5-sr905-road-release.json')});
  const emit = (script,...args) => JSON.parse(execFileSync(process.execPath,
    [join(dir,'frontend/scripts',script),world,...args]));
  const split = emit('i5-sr905-edge-split.mjs');
  const {patch} = emit('i5-sr905-early-taper.mjs','--fit-support');
  assert.deepEqual([split.worldId,split.revision,split.sourceAdjacency],
    ['binational_practice',world,[3602,4290]]);
  const source = path => git('show',world+':avenlab-server/src/assets/'+path);
  const nav = source('navigation/binational_practice.json');
  assert.equal(sha(nav),'361d9424ddedd0cefd751174e4da857a7dc44049a6857aa694e585ee6a32c99f');
  assert.equal(sha(source('blocks/binational_practice_colliders.json')),
    'afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9');
  assert.equal(sha(JSON.stringify(split.exterior)),'98aa7221e87f204b7ba711bae6eb3d9bc2bf9a4e7f6ae0c37eab3f8296420f60');
  assert.equal(sha(JSON.stringify(patch)),'c5d1a917660018819e2b830676f16b90130a6dc4b33b64553d83aa580fcf5fc9');
  const lane = JSON.parse(nav).lanes[3602];
  assert.equal(lane.road,'bi-i5-0-1');
  assert.ok(lane.next.includes(4290));
  const [a,b] = split.exterior[8];
  const dx=b[0]-a[0], dz=b[2]-a[2], span=Math.hypot(dx,dz);
  const lx=lane.end.x-lane.start.x, lz=lane.end.z-lane.start.z;
  near((lx*dx+lz*dz)/Math.hypot(lx,lz)/span,0);
  const splitRise=b[1]-a[1], parentRise=sampleParent(patch,b)-sampleParent(patch,a);
  near(span,0.29991302);
  near(parentRise,0.03718765);
  near(splitRise,0.45217387);
  t.diagnostic(JSON.stringify({a,b,span,parentRise,splitRise,parentCrossfall:parentRise/span,splitCrossfall:splitRise/span}));
});

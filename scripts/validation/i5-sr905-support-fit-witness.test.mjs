import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';

const road = '5d16dc5b6b251cbad8e35439a4df7492c3cea270';
const world = 'f786ff72879b2acc134aae3755ae703cfd0e4f34';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const git = (...args) => execFileSync('git', args, {maxBuffer:64 * 1024 * 1024});
const near = (a,b) => assert.ok(Math.abs(a-b) < 1e-6, `${a} versus ${b}`);

function vertices(object) {
  assert.equal(object.solid, true);
  assert.equal(object.yaw, 0);
  assert.equal(object.terrain.columns, 2);
  return object.terrain.points.map(p => p.map((v,i) => object.position[i] + v*object.size[i]));
}

// Intersect the vertical line with the two triangles of each strip segment.
function heightAt(points,x,z) {
  const hits = [];
  for (let i=0; i+3<points.length; i+=2) {
    const [a,b,c,d] = points.slice(i,i+4);
    for (const [p,q,r] of [[a,c,b],[b,c,d]]) {
      const dx=q[0]-p[0], dz=q[2]-p[2], ex=r[0]-p[0], ez=r[2]-p[2];
      const determinant=dx*ez-ex*dz;
      assert.ok(Math.abs(determinant)>1e-12);
      const u=((x-p[0])*ez-(z-p[2])*ex)/determinant;
      const v=(dx*(z-p[2])-dz*(x-p[0]))/determinant;
      if (Math.min(u,v,1-u-v)>=-1e-7) hits.push(p[1]+u*(q[1]-p[1])+v*(r[1]-p[1]));
    }
  }
  assert.ok(hits.length, 'witness must lie on the named surface');
  return Math.max(...hits);
}

test('support-fitted I-5 taper at the receiver overlap and steepest edge', t => {
  const dir=mkdtempSync(join(tmpdir(),'support-fit-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  execFileSync('tar',['-xf','-','-C',dir],{input:git('archive',road,'--',
    'frontend/scripts','frontend/src/worldBuilder/document','frontend/tests/fixtures/i5-sr905-road-release.json')});
  const {patch,sourceAdjacency}=JSON.parse(execFileSync(process.execPath,
    [join(dir,'frontend/scripts/i5-sr905-early-taper.mjs'),world,'--fit-support']));
  assert.equal(sha(JSON.stringify(patch)), 'c5d1a917660018819e2b830676f16b90130a6dc4b33b64553d83aa580fcf5fc9');
  assert.deepEqual(sourceAdjacency,[3602,4290]);
  const bytes=git('show',world+':avenlab-server/src/assets/blocks/binational_practice_colliders.json');
  assert.equal(sha(bytes),'afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9');
  const source=JSON.parse(bytes);
  assert.equal(source.map_id,'binational_practice');
  const points=vertices(patch);
  const witness = [1082.097808,2078.161055];
  const [west,ramp]=['bi-sr905-west-0','bi-i5-905-ramp-0'].map(id =>
    heightAt(vertices(source.authored_layout.objects.find(o=>o.id===id)),...witness));
  const taper=heightAt(points,...witness);
  near(west,5.378152);
  near(ramp,5.315226);
  near(taper,west);
  near(taper-ramp,0.06292615);
  const slope=(p,q)=>(q[1]-p[1])/Math.hypot(q[0]-p[0],q[2]-p[2]);
  const edge=points.slice(2).map((p,i)=>slope(points[i],p));
  const crossfall=points.filter((_,i)=>i%2===0).map((p,i)=>slope(p,points[2*i+1]));
  const steepest=values=>values.reduce((a,b)=>Math.abs(a)>Math.abs(b)?a:b);
  near(steepest(edge),0.166363185);
  near(steepest(crossfall),-0.186717245);
  t.diagnostic(JSON.stringify({west,ramp,taper,minimumWorstMismatchM:(west-ramp)/2,
    actualWorstMismatchM:Math.max(Math.abs(taper-west),Math.abs(taper-ramp))}));
});

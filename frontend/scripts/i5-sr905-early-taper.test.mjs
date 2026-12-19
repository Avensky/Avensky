import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { earlyTaper } from './i5-sr905-early-taper.mjs';
import { receiverTurn } from './i5-sr905-receiver-turn.mjs';
import { objectHeight } from './i5-sr905-receiver-fit.mjs';

const world='f786ff72879b2acc134aae3755ae703cfd0e4f34';
const result=earlyTaper(world), patch=result.patch;
const points=patch.terrain.points.map(p=>p.map((v,i)=>patch.position[i]+v*patch.size[i]));
const close=(a,b,tolerance=1e-8)=>assert.ok(Math.abs(a-b)<tolerance,`${a} vs ${b}`);

test('one solid terrain strip includes all 33 arc sections and meets the directed ramp',()=>{
  const arc=receiverTurn(world,{earlierTruckArc:true});
  assert.deepEqual(result.sourceAdjacency,[3602,4290]);
  assert.equal(patch.solid,true);
  assert.equal(patch.terrain.surface,'firm');
  assert.equal(patch.terrain.columns,2);
  assert.equal(points.length,98);
  for(const [i,[x,z]] of arc.rows.flat().entries()) {
    close(points[32+i][0],x);
    close(points[32+i][2],z);
  }
  const map=JSON.parse(execFileSync('git',['show',world+':avenlab-server/src/assets/blocks/binational_practice_colliders.json'],{maxBuffer:32*1024*1024}));
  const ramp=map.authored_layout.objects.find(o=>o.id==='bi-i5-905-ramp-0');
  for (const [x,y,z] of points.slice(-2)) close(y,objectHeight(ramp,[x,z]));
});

test('full triangle overlaps expose the remaining elevation conflict away from matched endpoints',()=>{
  close(result.overlaps['bi-i5-0-1'].highest.deltaM,0.331732,1e-6);
  close(result.overlaps['bi-sr905-west-0'].lowest.deltaM,-0.300966,1e-6);
  assert.equal(result.status,'inactive-pending-overlap-and-clearance-review');
});

test('support-fitted trial retains plan and terminal seam and identifies incompatible support heights',()=>{
  const fit = earlyTaper(world,{fitSupport:true});
  const xyz = fit.patch.terrain.points.map(p=>p.map((v,i)=>fit.patch.position[i]+v*fit.patch.size[i]));
  assert.deepEqual(fit.sourceAdjacency,result.sourceAdjacency);
  assert.equal(xyz.length,points.length);
  for (const [i,p] of xyz.entries()) {
    close(p[0],points[i][0]);
    close(p[2],points[i][2]);
    if (i<2 || i>=points.length-2) close(p[1],points[i][1]);
  }
  assert.equal(result.patchSha256,'e51e568d35dbcfffb39d1ac722975ceed29edb60006257b5ab8c7e1d5115fb95');
  assert.notEqual(fit.patchSha256,result.patchSha256);
  const {plan,supportIds,heights,gapM} = fit.supportConflict;
  assert.deepEqual(supportIds,['bi-sr905-west-0','bi-i5-905-ramp-0']);
  const objects = JSON.parse(execFileSync('git',['show',world+':avenlab-server/src/assets/blocks/binational_practice_colliders.json'],{maxBuffer:32*1024*1024})).authored_layout.objects;
  supportIds.forEach((id,i)=>close(objectHeight(objects.find(o=>o.id===id),plan),heights[i]));
  assert.ok(Number.isFinite(objectHeight(fit.patch,plan)));
  close(gapM,0.062926151,1e-8);
  close(fit.overlaps['bi-sr905-west-0'].lowest.deltaM,-0.040137006,1e-8);
  close(fit.overlaps['bi-i5-0-1'].highest.deltaM,0.445369033,1e-8);
  close(fit.grades.along.grade,0.166363185,1e-8);
  close(fit.grades.across.grade,-0.186717245,1e-8);
  assert.equal(fit.status,'inactive-pending-overlap-and-clearance-review');
});

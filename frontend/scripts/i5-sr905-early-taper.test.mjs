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

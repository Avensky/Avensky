import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import test from 'node:test';
import {profiledNavigation} from './i5-sr905-profiled-navigation.mjs';
import {receiverFit} from './i5-sr905-receiver-fit.mjs';
import {terrainIndices} from '../src/worldBuilder/document/terrainGrid.ts';

const world='f786ff72879b2acc134aae3755ae703cfd0e4f34';
const nav=JSON.parse(execFileSync('git',['show',world+':avenlab-server/src/assets/navigation/binational_practice.json'],{maxBuffer:32*1024*1024}));
const result=profiledNavigation(world);
const {replaceLanes,appendLanes,appendJunctions}=result.overlay;
const lanes=[...nav.lanes,...appendLanes];
for (const {laneIndex,lane} of replaceLanes) lanes[laneIndex]=lane;

test('profile chains preserve both directed interchange movements and all original entry indices',()=>{
  assert.deepEqual(result.chains.map(c=>c.sourceLane),[4158,4159,4160,4161,4290,4291]);
  assert.equal(appendLanes.length,6);
  assert.equal(appendJunctions.length,6);
  const used=new Set();
  for (const {sourceLane,laneIndices} of result.chains) {
    const original=nav.lanes[sourceLane], first=lanes[sourceLane], last=lanes[laneIndices.at(-1)];
    assert.equal(laneIndices[0],sourceLane);
    assert.equal(first.from,original.from);
    assert.equal(last.to,original.to);
    for(const axis of ['x','z']){
      assert.ok(Math.abs(first.start[axis]-original.start[axis])<1e-9);
      assert.ok(Math.abs(last.end[axis]-original.end[axis])<1e-9);
    }
    assert.deepEqual(last.next,original.next);
    for (let i=0;i<laneIndices.length;i++) {
      const index=laneIndices[i], lane=lanes[index];
      assert.ok(!used.has(index)); used.add(index);
      assert.equal(lane.road,original.road); assert.equal(lane.mode,original.mode);
      if(i===0) continue;
      const previous=lanes[laneIndices[i-1]];
      assert.deepEqual(previous.next,[index]);
      assert.equal(previous.to,lane.from);
      assert.deepEqual(previous.end,lane.start);
      assert.deepEqual(appendJunctions[lane.from-nav.junctions.length],lane.start);
    }
  }
});

test('each entire directed segment stays on one assigned fitted pavement face',t=>{
  const fit=receiverFit(world);
  let worst=0;
  for (const {road,laneIndices} of result.chains) {
    const object=fit.replacements.find(o=>o.id===road);
    assert.equal(object.yaw,0);
    const points=object.terrain.points.map(p=>p.map((v,i)=>v*object.size[i]+object.position[i]));
    const indices=terrainIndices(object.terrain);
    for (const index of laneIndices) {
      const lane=lanes[index];
      let best=Infinity;
      for(let j=0;j<indices.length;j+=3){
        const [a,b,c]=indices.slice(j,j+3).map(k=>points[k]);
        const bx=b[0]-a[0], bz=b[2]-a[2], cx=c[0]-a[0], cz=c[2]-a[2];
        const det=bx*cz-cx*bz;
        const errors=[lane.start,lane.end].map(p=>{
          const dx=p.x-a[0], dz=p.z-a[2];
          const u=(dx*cz-dz*cx)/det, v=(bx*dz-bz*dx)/det;
          if(Math.min(u,v,1-u-v)<-1e-8) return Infinity;
          return Math.abs(p.y-(a[1]+u*(b[1]-a[1])+v*(c[1]-a[1])));
        });
        best=Math.min(best,Math.max(...errors));
      }
      worst=Math.max(best,worst);
      assert.ok(best<1e-8,'unsupported chord at '+index);
    }
  }
  t.diagnostic('Maximum assigned-face height error across twelve segments (m): '+worst);
});

test('external successor elevation remains an independent hold',()=>{
  assert.equal(result.handoffs.length,32);
  const row=result.handoffs.find(h=>h.from===3600 && h.to===4290);
  assert.ok(row.planDistanceM>0);
  assert.ok(Math.abs(row.controlM-.170242387)<1e-8);
  assert.ok(Math.abs(row.candidateM-.272144393)<1e-8);
  assert.equal(result.status,'blocked-successor-height-review');
});

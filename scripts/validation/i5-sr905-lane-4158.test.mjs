// Offline elevation of a directed GPS chord against its assigned terrain ribbon.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const main = 'f786ff72879b2acc134aae3755ae703cfd0e4f34';
const road = '82d10a7486f7d68ab8e28fb2cb4b9675c7c43eff';
const owner = 'bi-sr905-0';
const hash = data => createHash('sha256').update(data).digest('hex');
const git = (...args) => execFileSync('git', args, {maxBuffer:64*1024*1024});
const lerp = (a,b,t) => a + (b-a)*t;
const cross = (a,b,c) => (b.x-a.x)*(c.z-a.z) - (b.z-a.z)*(c.x-a.x);

function weights(face, point) {
  const [a,b,c] = face;
  const area = cross(a,b,c);
  assert.ok(Math.abs(area)>1e-10, 'degenerate support face');
  return [cross(point,b,c)/area,cross(a,point,c)/area,cross(a,b,point)/area];
}

function measure(lane, faces) {
  const intervals = [];
  for (const [index,face] of faces.entries()) {
    const start = weights(face,lane.start), end = weights(face,lane.end);
    let lo=0, hi=1;
    // Each barycentric weight varies linearly. Clip the chord to the three half-planes.
    for (let i=0;i<3;i++) {
      if (start[i]<0 && end[i]<0) { hi=-1; break; }
      if (start[i]<0) lo=Math.max(lo,start[i]/(start[i]-end[i]));
      if (end[i]<0) hi=Math.min(hi,start[i]/(start[i]-end[i]));
    }
    if (hi<=lo) continue;
    const endpoints = [lo,hi].map(t => {
      const y=lerp(lane.start.y,lane.end.y,t);
      const surfaceY=face.reduce((sum,v,i)=>sum+v.y*lerp(start[i],end[i],t),0);
      return {fraction:t,x:lerp(lane.start.x,lane.end.x,t),z:lerp(lane.start.z,lane.end.z,t),
        gpsY:y,surfaceY,residualM:y-surfaceY,face:index};
    });
    intervals.push({lo,hi,endpoints});
  }
  intervals.sort((a,b)=>a.lo-b.lo);
  let covered=0, witness;
  for (const {lo,hi,endpoints} of intervals) {
    assert.ok(Math.abs(lo-covered)<1e-8,'support gap or overlapping face interiors');
    covered=hi;
    // On a single planar face the maximum absolute height difference is at an endpoint.
    for (const point of endpoints) {
      if (!witness || Math.abs(point.residualM)>Math.abs(witness.residualM)) witness=point;
    }
  }
  assert.ok(Math.abs(covered-1)<1e-8,'incomplete owner support');
  return witness;
}

function ribbonFaces(object) {
  assert.equal(object.id,owner);
  assert.equal(object.yaw,0);
  assert.equal(object.terrain.columns,2);
  const vertices=object.terrain.points.map(p=>{
    const [x,y,z]=p.map((v,i)=>object.position[i]+v*object.size[i]);
    return {x,y,z};
  });
  const faces=[];
  for(let i=0;i+3<vertices.length;i+=2){
    const [a,b,c,d]=vertices.slice(i,i+4);
    faces.push([a,c,b],[b,c,d]);
  }
  return faces;
}

test('a triangular crest between samples has an interior height witness', () => {
  const a={x:0,y:0,z:0}, b={x:1,y:1,z:0}, c={x:0,y:1,z:1}, d={x:1,y:0,z:1};
  const lane={start:{x:0,y:0,z:.25},end:{x:1,y:0,z:.25}};
  const peak=measure(lane,[[a,b,c],[b,c,d]]);
  assert.equal(peak.fraction,.75);
  assert.equal(peak.residualM,-1);
  assert.throws(()=>measure(lane,[[a,b,c]]),/incomplete owner support/);
});

test('pin the lane 4158 interior residual on the inactive fitted mouth', t=>{
  const scratch=mkdtempSync(join(tmpdir(),'avensky-4158-'));
  t.after(()=>rmSync(scratch,{recursive:true,force:true}));
  const generator='frontend/scripts/i5-sr905-receiver-fit.mjs';
  execFileSync('tar',['-xf','-','-C',scratch],{input:git('archive',road,'--',generator,
    'frontend/scripts/i5-sr905-support-footprint.mjs','frontend/src/worldBuilder/document',
    'frontend/tests/fixtures/i5-sr905-road-release.json')});
  const fit=JSON.parse(execFileSync(process.execPath,[join(scratch,generator),main]));
  const bytes=path=>git('show',main+':avenlab-server/src/assets/'+path);
  const nav=bytes('navigation/binational_practice.json'), map=bytes('blocks/binational_practice_colliders.json');
  assert.equal(hash(map),'afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9');
  assert.equal(hash(nav),'361d9424ddedd0cefd751174e4da857a7dc44049a6857aa694e585ee6a32c99f');
  assert.equal(hash(JSON.stringify(fit.replacements)),'09c56630774320a0aaeaee809fdc0ecb1e0ecf05619e0a7b4fc32d20e071c7aa');
  assert.equal(hash(JSON.stringify(fit.navigationReplacements)),'bbab57df873a7ea83f2a4d66e0aee4ea04729941cd6aecda43b9a9c0ed8b32ae');
  const lane=JSON.parse(nav).lanes[4158];
  const revised=fit.navigationReplacements.find(r=>r.laneIndex===4158).lane;
  assert.equal(lane.road,owner);
  assert.deepEqual({...revised,start:{...revised.start,y:lane.start.y},end:{...revised.end,y:lane.end.y}},lane);
  const control=measure(lane,ribbonFaces(JSON.parse(map).authored_layout.objects.find(o=>o.id===owner)));
  const candidate=measure(revised,ribbonFaces(fit.replacements.find(o=>o.id===owner)));
  t.diagnostic(JSON.stringify({main,road,owner,laneIndex:4158,control,candidate}));
  assert.ok(Math.abs(candidate.fraction-.616704953)<1e-8);
  assert.ok(Math.abs(candidate.residualM+.033046654)<1e-8);
  assert.ok(Math.abs(control.residualM+.007709949)<1e-8);
  assert.ok(Math.abs(candidate.residualM)-Math.abs(control.residualM)>.024);
});

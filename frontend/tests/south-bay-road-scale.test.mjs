import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {geographicFrame} from '../src/worldBuilder/generation/geographicFrame.ts';
import {minimumGradeRun,measureCorridor} from '../src/worldBuilder/generation/roadScale.mjs';
const frame=JSON.parse(readFileSync(new URL('../src/worldBuilder/generation/binationalFrame.json',import.meta.url)));
const project=input=>measureCorridor(frame,geographicFrame(frame),input);
const [x,y]=frame.origin;
const points=[[x,y,10],[x,y-1000/110574,10],[x+.01,y-.02,12]];

test('automatic region fit keeps the road bearing, vehicle width and source distance',()=>{
  const a=project({points,auxiliary:2});
  assert.ok(Math.abs(a.spans[0].run-125)<1e-7);
  assert.equal(a.section.width,27.9);
  const b=project({points,fit:[a.world.width*.5,a.world.depth],auxiliary:2});
  assert.equal(b.world.depth,a.world.depth/2);
  assert.equal(b.sourceMetres,a.sourceMetres);
  assert.deepEqual(b.projected,a.projected.map(([u,h,v])=>[u*.5,h,v*.5]));
  assert.deepEqual(b.section,a.section);
});
test('compressed rises and descents reserve grade transitions before placing a deck',()=>{
  const a=project({points:[[x,y,0],[x,y-.001,24],[x,y-.002,0]]});
  assert.ok(a.spans[0].addRun>79);
  assert.ok(Math.abs(a.spans[0].addRun-a.spans[1].addRun)<1e-7);
  assert.ok(minimumGradeRun(6.85)>95 && minimumGradeRun(6.85)<96);
  assert.throws(()=>project({points:[points[0],points[0]]}),/Coincident/);
  assert.throws(()=>project({points,fit:[-2,4]}),/positive/);
  assert.throws(()=>project({points:[[x,y],[y,x]]}),/inside/);
  assert.throws(()=>project({points,maxGrade:0}),/grade/);
});

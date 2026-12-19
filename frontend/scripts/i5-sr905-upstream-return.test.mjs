import assert from 'node:assert/strict';
import test from 'node:test';
import {upstreamReturn} from './i5-sr905-upstream-return.mjs';

const world='f786ff72879b2acc134aae3755ae703cfd0e4f34';
const near=(value,expected)=>assert.ok(Math.abs(value-expected)<1e-7,`${value} vs ${expected}`);

test('upstream return joins the full mixed end and terminates on both source planes',()=>{
  const result=upstreamReturn(world);
  assert.equal(result.worldId,'binational_practice');
  assert.deepEqual(result.sourceAdjacency,[3602,4290]);
  assert.equal(result.protectedLaneId,4155);
  assert.equal(result.collisionSha256,'afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9');
  assert.equal(result.navigationSha256,'361d9424ddedd0cefd751174e4da857a7dc44049a6857aa694e585ee6a32c99f');
  const [a,b]=result.parentEnd, [c,d]=result.tie;
  assert.deepEqual(result.surface,[[a,d,b],[b,d,c]]);
  for (const [p,q,r] of result.surface) {
    const normalY=(q[2]-p[2])*(r[0]-p[0])-(q[0]-p[0])*(r[2]-p[2]);
    assert.ok(normalY>0,'faces must point upward');
  }
  for (const name of ['west','freeway','tieWest','tieFreeway']) near(result.edgeErrorsM[name],0);
  near(result.maxRunM,19.158388193);
  near(result.areaM2,53.988653826);
  near(result.faceGradesPct[0],8.885277578);
  near(result.faceGradesPct[1],0.154906833);
  near(result.rampOverlapM2,0);
  assert.equal(result.geometrySha256,'3f7136127c82eebbfd85d006696b177103196b1a3abee2c269f1744113c1619e');
  assert.equal(result.status,'inactive-source-study');
});

test('downstream section reaches 10% only after leaving the original end',()=>{
  const {downstreamTrial:trial}=upstreamReturn(world);
  const [x,y,z]=trial.relocatedLow;
  near(x,1080.373720230);
  near(y,4.604495504);
  near(z,2086.769876071);
  near(trial.originalGradePct,15.675235502);
  near(trial.runM,5.886690188);
  near(trial.extensionM,2.110064535);
  near((trial.high[1]-y)*100/Math.hypot(x-trial.high[0],z-trial.high[2]),trial.limitPct);
  assert.equal(trial.westAtTie,false);
  assert.equal(trial.rampAtTie,false);
});

test('inboard strip fits both pavement edges and identifies the overlapping parent faces',()=>{
  const {downstreamTrial,downstreamStrip:strip,status}=upstreamReturn(world);
  const [[a,d,b],[sharedB,sharedD,c]]=strip.faces;
  assert.deepEqual([b,d],[sharedB,sharedD]);
  assert.deepEqual(a,downstreamTrial.high);
  const run=Math.hypot(b[0]-a[0],b[2]-a[2]);
  const width=p=>((b[0]-a[0])*(p[2]-a[2])-(b[2]-a[2])*(p[0]-a[0]))/run;
  near(run,downstreamTrial.runM+4);
  near(width(c),1.6);
  near(width(d),1.6);
  for (const [p,q,r] of strip.faces) {
    assert.ok((q[2]-p[2])*(r[0]-p[0])-(q[0]-p[0])*(r[2]-p[2])>0);
  }
  near(strip.faceGradesPct[0],8.217446438);
  near(strip.faceGradesPct[1],5.036978057);
  assert.ok(strip.faceGradesPct.every(grade=>grade<downstreamTrial.limitPct));
  near(strip.boundaryErrorsM.west,0);
  near(strip.boundaryErrorsM.freeway,0);
  near(strip.rampOverlapM2,0);
  near(strip.parentOverlapM2,6.042603673);
  assert.equal(status,'inactive-source-study');
});

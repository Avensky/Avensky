import assert from 'node:assert/strict';
import test from 'node:test';
import {firstPavementEntry, overlapHeights} from './i5-sr905-receiver-fit.mjs';
import {exitGrade} from './i5-sr905-exit-grade.mjs';

test('signed overlay distinguishes an intersection from separated and disjoint decks',()=>{
  const deck=(heights,x=0)=>({position:[x,0,0],size:[1,1,1],yaw:0,solid:true,parts:[],
    terrain:{surface:'firm',columns:2,points:[[0,heights[0],0],[1,heights[0],0],[0,heights[1],1],[1,heights[1],1]]}});
  const floor=deck([0,0]);
  const crossing=overlapHeights(deck([-1,1]),floor);
  assert.equal(crossing.overlapM2,1);
  assert.equal(crossing.lowest.deltaM,-1);
  assert.equal(crossing.highest.deltaM,1);
  assert.ok(crossing.crosses);
  assert.equal(overlapHeights(deck([-2,-1]),floor).crosses,false);
  assert.deepEqual(overlapHeights(deck([0,0],2),floor),{overlapM2:0,lowest:null,highest:null,crosses:false});
  const path={start:{x:2,z:.5},end:{x:0,z:.5}};
  assert.equal(firstPavementEntry(floor,path).fraction,.5);
  assert.equal(firstPavementEntry(floor,{start:{x:2,z:.5},end:{x:1,z:.5}}),null);
});

test('I-5 exit 3600 to 4290 has no equal-height tie within the fitted ramp overlap',()=>{
  const result=exitGrade('f786ff72879b2acc134aae3755ae703cfd0e4f34');
  const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-6,actual+' versus '+expected);
  assert.equal(result.navigationOverlaySha256,'bfdf291f13e739fc34660d3c0f8d4f81560fac94b408ee4b7bb1d32c4ca167e0');
  assert.deepEqual(result.movement,[3600,4290]);
  near(result.gpsChordGradePct,9.464216);
  for (const [surface,pct] of [[result.freeway,-.081267],[result.ramp,.906034],[result.west,.888124]]) {
    assert.equal(surface.gradesPct.length,1);
    near(surface.gradesPct[0],pct);
  }
  assert.equal(result.controlRampMinusFreeway.crosses,true);
  const fit=result.rampMinusFreeway;
  near(fit.overlapM2,164.874913);
  near(fit.lowest.deltaM,.104803);
  near(fit.highest.deltaM,.581968);
  const [westEntry,rampEntry]=result.approachEntries;
  near(westEntry.distanceToLaneEndM,6.282318);
  near(westEntry.aboveFreewayM,.324080);
  near(rampEntry.distanceToLaneEndM,.925961);
  near(rampEntry.aboveFreewayM,.258005);
  assert.equal(result.status,'blocked-no-equal-height-tie');
});

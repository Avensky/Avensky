import assert from "node:assert/strict";
import test from "node:test";
import grid from "../src/worldBuilder/roads/coronadoStreetGrid.json" with {type:"json"};
import survey from "../src/worldBuilder/roads/caysNorthSurvey.json" with {type:"json"};
import {buildCaysAlignment} from "../src/worldBuilder/roads/caysNorthAlignment.ts";

const road=buildCaysAlignment(grid);
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);

test("registered SR 75 replacement remains inside both observed pavement boundaries",()=>{
  assert.ok(road);
  assert.equal(road.points.length,survey.sourceSections.length);
  assert.ok(road.points.length>=200);
  let length=0;
  const measurements=survey.sourceSections.slice().reverse();
  road.points.forEach(([x,z],i)=>{
    const [sourceZ,left,right]=measurements[i], [inner,outer]=[road.innerLane[i],road.outerLane[i]];
    assert.equal(z,sourceZ);
    assert.ok(left<inner[0] && inner[0]<x && x<outer[0] && outer[0]<right);
    assert.ok(Math.abs((left+right)/2-x)<.12);
    if(!i)return;
    const prev=road.points[i-1];
    assert.equal(prev[1]-z,2);
    const step=dist(prev,[x,z]);length+=step;
    // Horizontal cross-sections are slightly wider than the true road normal.
    const width=(right-left)*2/step;
    assert.ok(width>7.05 && width<7.4);
    if(i>1) {
      const old=road.points[i-2], first=Math.atan2(prev[0]-old[0],prev[1]-old[1]);
      const second=Math.atan2(x-prev[0],z-prev[1]);
      assert.ok(Math.abs(first-second)<.006);
    }
  });
  assert.ok(length>419 && length<420);
  assert.ok(survey.paintSurvey.intervals9To16M>=10);
});

test("source stations retain their original direction and the offset ties remain held",()=>{
  assert.ok(road);
  assert.equal(road.from,636005456);assert.equal(road.to,-195709648);
  assert.ok(Math.abs(road.fromStationM-22.4436604)<1e-5);
  assert.ok(Math.abs(road.toStationM-34.6804703)<1e-5);
  assert.equal(road.attachments.from.status,"adjacent-pavement-unverified");
  assert.equal(road.attachments.to.status,"adjacent-pavement-unverified");
  assert.ok(Math.abs(dist(road.attachments.from.reference,road.points[0])-4.177)<.002);
  assert.ok(Math.abs(dist(road.attachments.to.reference,road.points.at(-1))-7.572)<.002);
});

test("missing, reversed and stale source digitization cannot release the registered trace",()=>{
  const roads=grid.roads.filter(r=>[road.from,-road.to].includes(r.tlid));
  assert.equal(buildCaysAlignment({roads:roads.slice(0,1)}),undefined);
  const altered=(id,fn)=>({roads:roads.map(r=>r.tlid===id?fn(r):r)});
  assert.equal(buildCaysAlignment(altered(-road.to,r=>({...r,points:r.points.slice().reverse()}))),undefined);
  assert.equal(buildCaysAlignment(altered(road.from,r=>({...r,points:r.points.map(([x,z])=>[x+1,z])}))),undefined);
  assert.equal(buildCaysAlignment(altered(road.from,r=>({...r,to:0}))),undefined);
});

import test from "node:test";
import assert from "node:assert/strict";
import { buildStrandCorridor } from "../src/worldBuilder/roads/strandCorridor.ts";
import { caysCrossings, crossingLaneAt } from "../src/worldBuilder/roads/caysCrossings.ts";
import { strandEntry } from "../src/worldBuilder/roads/strandEntry.ts";
import north from "../src/worldBuilder/roads/strandNorth.json" with {type:"json"};
import south from "../src/worldBuilder/roads/strandTrace.json" with {type:"json"};
import grid from "../src/worldBuilder/roads/palmGridTrace.json" with {type:"json"};

const {approach,sections,lengthM}=buildStrandCorridor();

test("9th to Orange uses the through lane and exactly joins all five northbound guides",()=>{
  assert.equal(approach,"northbound");
  assert.equal(sections.length,5);
  assert.deepEqual(sections[0].guide,strandEntry(1));
  let length=0, angle;
  for(const [i,{guide,startM,lengthM:leg}] of sections.entries()) {
    if(i>0) assert.deepEqual(guide[0],sections[i-1].guide.at(-1));
    assert.equal(startM,length);
    for(let j=1;j<guide.length;j++) {
      const [x,y,z]=guide[j],[u,h,v]=guide[j-1];
      const ds=Math.hypot(x-u,z-v), heading=Math.atan2(z-v,x-u);
      assert.ok(ds>1 && ds<14 && Math.abs(y-h)<.02*ds);
      if(i>0)assert.ok(z<v);
      if(angle!==undefined)assert.ok(Math.cos(heading-angle)>Math.cos(.105));
      length+=ds;
      angle=heading;
    }
    assert.equal(length-startM,leg);
  }
  assert.equal(length,lengthM);
  assert.ok(length>12600 && length<12650);
  const [x,,z]=sections.at(-1).guide.at(-1);
  assert.deepEqual([x,z],north.at(-1));
});

test("Public northbound trace meets the Palm survey and keeps the Cays drive on the eastern branch",()=>{
  assert.deepEqual(north.slice(0,grid.strandCurve.length),grid.strandCurve);
  for(let i=1;i<north.length;i++)assert.ok(north[i][1]<north[i-1][1]);
  const [x,y,z]=sections[2].guide.find(p=>p[2]===10100);
  function atZ(points) {
    const i=points.findIndex((p,i)=>i && (p[1]-z)*(points[i-1][1]-z)<=0);
    const [a,b]=points[i-1],[c,d]=points[i];
    return a+(c-a)*(z-b)/(d-b);
  }
  // The aerial fit is east of the TIGER hint. The bridge is on the other carriageway.
  assert.deepEqual([x,y,z],crossingLaneAt(z,"inner"));
  assert.ok(x-atZ(north)>5.5 && x-atZ(north)<6.5);
  assert.ok(x>caysCrossings.westDeck.boundsXZ[2]+30);
  assert.ok(x-atZ(south)>65 && x-atZ(south)<80);
  assert.ok(y>3.1 && y<3.25);
});

test("The Cays merge keeps both BRZ wheel tracks inside the measured lane",()=>{
  const merge=sections[2].guide.filter(p=>p[2]>=9650 && p[2]<=9730);
  let previous,checked=0;
  for(let i=1;i<merge.length;i++) {
    const [a,,b]=merge[i-1], [x,,z]=merge[i];
    const heading=Math.atan2(a-x,b-z);
    if(previous!==undefined) assert.ok(Math.abs(heading-previous)<.04,"abrupt change of heading");
    previous=heading;
    if(z<9684 || z>9696) continue;
    // Project the 1.78 m rear track plus 70 cm of clearance on each side.
    const [,west,,divider]=caysCrossings.rows.find(r=>r[0]===z);
    const half=(.89+.70)/Math.cos(heading);
    assert.ok(x-half>west && x+half<divider,"wheel track left the median-side lane");
    checked++;
  }
  assert.equal(checked,4);
});

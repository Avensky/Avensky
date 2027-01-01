import test from "node:test";
import assert from "node:assert/strict";
import {i5NorthGrade,i5NorthNavd88} from "../src/worldBuilder/roads/i5NorthGrade.ts";
import {i5NorthX} from "../src/worldBuilder/roads/i5NorthAlignment.ts";
import measured from "../src/worldBuilder/roads/i5NorthNavd88.json" with {type:"json"};
import crossing from "../../avenlab-server/src/world/palmCrossing.json" with {type:"json"};
import north from "../../avenlab-server/src/world/palmNorth.json" with {type:"json"};
import loop from "../../avenlab-server/src/world/palmLoop.json" with {type:"json"};
import {samplePalm} from "../src/world/palmAvenue.ts";
import {elevation} from "../src/world/palmNorthGarden.ts";

test("D24 roadbed keeps the crest, sag and underpass separate from the Coronado deck",()=>{
  for(const [z,h] of measured) {
    assert.equal(i5NorthNavd88(z),h);
    if(z>=14796)assert.ok(Math.abs(i5NorthGrade(z)+.765-h)<1e-8);
  }
  assert.ok(measured.every(([z])=>z<=15460 || z>=15490));
  assert.ok(i5NorthGrade(15475)>8.5 && i5NorthGrade(15475)<8.8);
  assert.ok(i5NorthGrade(15250)-i5NorthGrade(15400)>1.3);
  for(const z of [14608,15593,NaN])assert.throws(()=>i5NorthNavd88(z),RangeError);
  let y=i5NorthGrade(14609);
  for(let z=14610;z<=15592;z++) {
    const h=i5NorthGrade(z);
    assert.ok(Math.abs(h-y)<.025,"grade jump at "+z);
    y=h;
  }
});

test("Palm's northbound pavement, fill and driver path follow the regraded bend",()=>{
  const road=crossing.north;
  for(const [z,x,y] of road) {
    if(z>=14884)assert.ok(Math.abs(i5NorthX(z)-x)<.0001);
    if(z>=14609)assert.ok(Math.abs(i5NorthGrade(z)-y)<.0001);
  }
  // Independent USGS probes on the former alignment measured a 1.87 m
  // drop here. Allow for the shift to the re-aligned lane at the south end.
  const drop=samplePalm(road,14950)[2]-samplePalm(road,14796)[2];
  assert.ok(Math.abs(drop-1.87)<.07);
  for(const [x,y,z] of north.routes.diverge) {
    const [,cx,h]=samplePalm(road,z);
    if(z>=14950)assert.ok(Math.abs(x-cx-5.475)<.001);
    if(z>=14884)assert.ok(Math.abs(h-y)<.001);
  }
  for(const [rows,faces,start] of [[road,north.banks,14610],[crossing.south,loop.soil,14795]]) {
    for(let z=start;z<rows.at(-1)[0];z+=2) {
      const [,x,y]=samplePalm(rows,z);
      for(const dx of [-8,0,8]) {
        const gap=y-elevation(faces,x+dx,z);
        assert.ok(gap>.2 && gap<.6,"fill below pavement at "+[x+dx,z,gap]);
      }
    }
  }
});

test("Coronado preserves the lower return and the separate surveyed crown above I-5",async()=>{
  const {default:exit}=await import("../../avenlab-server/src/world/palmExit4.json",{with:{type:"json"}});
  // Independent ground medians at the published NAIP path, including
  // points between controls. Keep the island and the acceleration lane
  // fixed at the two joins, where a vertical transition is necessary.
  for(const [x,z,h,limit=.05] of [
    [7706,15497,11.78,.27],[7706.7627,15511.5371,11.20],
    [7705.8419,15526.0634,10.67],[7700.9355,15539.713,10.395],
    [7691.8781,15551.1111,10.135],[7679.8085,15559.1862,10.005],
    [7665.74,15562.8192,10.19],[7651.3626,15560.6422,10.30],
    [7638.9915,15553.1587,10.38],[7628.9102,15542.6414,10.43],
    [7619.5275,15531.519,10.49],[7610.0687,15520.4584,10.47],
    [7600.7687,15509.2666,10.41,.08],[7591.4426,15498.0953,10.27,.25],
  ])assert.ok(Math.abs(elevation(exit.road,x,z)+.765-h)<limit,"loop control "+[x,z]);
  for(const [x,h] of [[7500,15.63],[7520,16.39],[7540,16.89],[7560,17.10],[7580,17.02]])
    assert.ok(Math.abs(elevation(exit.road,x,15477.49)+.765-h)<.03,"deck at "+x);
});

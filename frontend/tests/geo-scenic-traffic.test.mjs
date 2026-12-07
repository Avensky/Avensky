import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {streetControls} from "../src/worldBuilder/roads/streetControls.ts";
import {advanceCruise,startCruise} from "../previews/scenicTraffic.ts";
import {scenicRoutes,scenicCourse} from "../previews/scenicDrive.ts";
const doc=JSON.parse(fs.readFileSync(new URL("../../avenlab-server/src/assets/blocks/mini_san_diego_colliders.json",import.meta.url))).authored_layout;
const controls=doc.objects.flatMap(streetControls);
const road=scenicCourse(scenicRoutes(doc.objects).get("sd-valley-parkway").pieces,undefined,3.35);
function drive(clock){
  const motion=startCruise(),stops=new Set();let metres=0,first;
  for(let frame=0;frame<60*160 && metres<road.length;frame++){
    const {eye,target}=road.station(metres);
    const tick=advanceCruise(motion,controls,eye,target,clock(frame/60),1/60);
    if(tick.held){stops.add(Math.round(metres));first??=eye;}
    metres+=tick.step;
  }
  return {metres,stops,first};
}
test("the cruise holds ahead of a red parkway stop bar and crosses both terminals on live green",()=>{
  const held=drive(()=>30);
  assert.equal(held.stops.size,1);assert.ok(held.metres>40 && held.metres<110);
  const eastbound=controls.filter(c=>c.inbound[0]>.99).sort((a,b)=>a.stopLine[0]-b.stopLine[0]);
  assert.equal(eastbound.length,2);
  assert.ok(Math.abs(eastbound[0].stopLine[0]-held.first[0]-2)<.06);
  const live=drive(t=>30+t);assert.ok(live.metres>=road.length && live.stops.size>=1);
});
test("a full stop dwells at the line, then releases the same car onto its street",()=>{
  const motion=startCruise(),stop={anchor:[0,2,0],facing:0,group:0,rule:"stop",stopLine:[0,0,0],inbound:[0,-1]};
  let z=6,wait=0;
  for(let frame=0;frame<600;frame++){
    const run=advanceCruise(motion,[stop],[0,1.4,z],[0,1.4,z-8],frame/60,1/60);
    if(run.held){assert.ok(z>=1.99);wait+=1/60;}
    z-=run.step;
  }
  assert.ok(wait>=1 && wait<1.4 && z<-12);
});

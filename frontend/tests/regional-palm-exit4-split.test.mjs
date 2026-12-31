import assert from "node:assert/strict";
import test from "node:test";
import road from "../../avenlab-server/src/world/palmExit4.json" with {type:"json"};
import details from "../../avenlab-server/src/world/palmExit4Paint.json" with {type:"json"};
import {elevation} from "../src/world/palmNorthGarden.ts";
import {exit4PlantHeight,exit4KeyAt} from "../src/world/palmExit4Surface.ts";
import {outerJunction as junction,splitRampIntersection} from "../src/worldBuilder/roads/splitRampIntersection.ts";
import {buildPalmGrid} from "../src/worldBuilder/roads/palmGrid.ts";

test("Split ramp mouths fit independently of approach counts and a signed offset",()=>{
  const base={exitCenter:12,exitLanes:2,entranceLanes:1,approachLanes:2,
    receivingLanes:1,offset:-1,separator:1.4,shoulder:.5,laneWidth:3.5};
  for(const [entranceLanes,exitLanes] of [[1,2],[2,1],[2,2],[3,2]]){
    const s=splitRampIntersection({...base,entranceLanes,exitLanes});
    assert.equal(s.exit.center,12);
    assert.equal(s.entrance.lanes.length,entranceLanes);
    assert.equal(s.exit.lanes.length,exitLanes);
    assert.ok(Math.abs(s.exit.min-s.entrance.max-1.4)<.001);
    assert.equal(s.doubles,s.island-1);
    assert.ok(s.rampCrossing[0]>s.entrance.min && s.rampCrossing.at(-1)<s.exit.max);
  }
  for(const bad of [{separator:0},{offset:NaN},{exitLanes:0},{entranceLanes:2.5},{laneWidth:2}])
    assert.throws(()=>splitRampIntersection({...base,...bad}));
  const outer=buildPalmGrid().segments.find(s=>s.id==="outer");
  assert.deepEqual(outer.splitRamp,junction);
  assert.equal(outer.lanes.forward,1);
});

test("Outer Road faces two entry arrows and two separately queued exit turns, with a raised island",()=>{
  const {exit,entrance,island,rampCrossing,streetCrossing}=junction;
  const white=details.paint.filter(([k])=>k===3).map(([, ...face])=>face);
  const has=(x,z)=>elevation(white,x,z)>10.75;
  const lip=15489.615;
  assert.equal(entrance.lanes.length,2);
  assert.equal(exit.lanes.length,2);
  for(const x of rampCrossing)assert.ok(has(x,lip-1.45));
  for(const x of streetCrossing)assert.ok(has(x,15459.765));
  for(const x of entrance.lanes){
    assert.ok(has(x,lip+12) && has(x,lip+14));
    assert.ok(!has(x,15494.4));
  }
  for(const x of exit.lanes)assert.ok(has(x,15494.4) && has(x,15504));
  assert.ok(exit4KeyAt(island,lip-.1));
  for(let z=lip+1;z<lip+18;z++){
    assert.equal(exit4KeyAt(island,z),null);
    assert.ok(Math.abs(exit4PlantHeight(island,z)-10.88)<.001);
  }
});

test("Both paths enter distinct lanes with unobstructed tire clearance before their shared merge",()=>{
  const {outerToNorth,coronadoLoopNorth}=road.routes;
  for(const [i,path] of [coronadoLoopNorth,outerToNorth].entries()){
    assert.ok(path.some(([x,,z])=>z>15502 && z<15514 && Math.abs(x-junction.entrance.lanes[i])<.002));
    for(let k=1;k<path.length;k++){
      const [x,y,z]=path[k-1],[u,h,v]=path[k];
      if(x<7638 || z<15490)continue;
      const len=Math.hypot(u-x,v-z),dx=(u-x)/len,dz=(v-z)/len;
      for(let s=0;s<len;s+=.5)for(const w of [-1,0,1]){
        const a=x+dx*s-w*dz,b=z+dz*s+w*dx,level=elevation(road.road,a,b);
        assert.ok(Math.abs(level-y-(h-y)*s/len)<.1,"lane surface at "+[a,b]);
        assert.ok(elevation(road.soil,a,b)<level,"terrain above ramp at "+[a,b]);
      }
    }
  }
  assert.deepEqual(outerToNorth.slice(-20),coronadoLoopNorth.slice(-20));
});

import test from "node:test";
import assert from "node:assert/strict";
import RAPIER from "@dimforge/rapier3d-compat";
import {makeWorld} from "./fixtures/threeCityCollisionWorld.mjs";
import {parseLayout,updatePiece} from "../src/worldBuilder/document/layoutDocument.ts";
import {districtRoads} from "../src/worldBuilder/generation/binationalDistricts.ts";
import {atGradeCrossings,lerp,lengthXZ,trackRuns} from "../src/worldBuilder/generation/railCrossings.ts";
import {trolleyService,gatePhase,isAutomaticGate} from "../src/worldBuilder/scene/trolleyService.ts";
import mts from "../src/worldBuilder/generation/regionalTransit.json" with {type:"json"};
import doc from "../../avenlab-server/src/assets/blocks/binational_practice_colliders.json" with {type:"json"};
import graph from "../../avenlab-server/src/assets/navigation/binational_practice.json" with {type:"json"};

const layout=doc.authored_layout,{objects}=layout,find=id=>objects.find(o=>o.id===id);
const service=trolleyService(objects);
const rail=trackRuns(objects);
const near=(a,b,delta=.002)=>assert.ok(Math.abs(a-b)<delta,a+" vs "+b);
const road=districtRoads().find(r=>r.id==="bin-barrio-approach");

test("the two Palm Avenue pairs face the roadway on their actual travel side",()=>{
  assert.equal(mts.bus.length,4);
  for(const stop of mts.bus){
    const shelter=find("mts-bus-"+stop.id),pad=find("mts-pad-"+stop.id);
    assert.equal(shelter.piece,"stage-prop-139");
    assert.equal(find("mts-seat-"+stop.id).piece,"stage-prop-166");
    assert.ok(shelter.name.startsWith(stop.eastbound?"934":"933"));
    assert.equal(stop.eastbound,shelter.position[2]>1829);
    assert.equal(stop.eastbound,Math.cos(shelter.yaw*Math.PI/180)<0);
    near(shelter.position[1],pad.position[1]+pad.size[1]);
    assert.ok(lengthXZ(shelter.position,pad.position)<1.4);
  }
});
test("at-grade detection ignores grade separation, highways, missing arms and duplicate vertices",()=>{
  const points=[[-25,2,0],[25,2,0]],street={id:"test",points,width:10};
  const line=[[0,2,-20],[0,2,0],[0,2,20]];
  assert.equal(atGradeCrossings(line,[street]).length,1);
  for(const change of [{elevated:true},{tunnel:true},{freeway:true},{points:[[0,2,0],[25,2,0]]},
    {points:[[-25,6,0],[25,6,0]]},{points:[[0,2,-15],[0,2,15]]}]){
    assert.deepEqual(atGradeCrossings(line,[{...street,...change}]),[]);
  }
  const hits=atGradeCrossings([rail[0].a,...rail.map(r=>r.b)],districtRoads());
  assert.equal(hits.length,1);
  assert.equal(hits[0].road,road.id);
  assert.equal(service.gates.size,2);
  for(const o of objects.filter(isAutomaticGate)){
    assert.equal(o.parts.length,1);
    near(service.gates.get(o.id).along,hits[0].along);
    near(service.gates.get(o.id).reach,road.width/2+1.3);
  }
});
test("two-way train graph stays separate from car traffic and disconnected edits cancel the shuttle",()=>{
  const tracks=graph.lanes.filter(l=>l.mode==="trolley");
  assert.equal(tracks.length,rail.length*2);
  assert.equal(tracks.filter(t=>!t.next.length).length,2);
  for(const l of graph.lanes)for(const n of l.next)assert.equal(l.mode,graph.lanes[n].mode);
  assert.equal(trolleyService(objects.filter(o=>o.id!=="mts-track-04")),undefined);
  for(const id of ["mts-bench-w","mts-bench-e","mts-rack","mts-drive","mts-path","mts-parking"])assert.ok(find(id).solid);
});
test("both approaches flash before lowering, stay down until the entire 39T clears, and reset on both passes",()=>{
  const [a,b]=service.gates.values();
  const passes=new Set(),warnings=new Set(),raised=new Set();
  for(let i=0;i<service.period*60;i++){
    const t=i/60,train=service.state(t),phase=gatePhase(t,a.along,train);
    assert.deepEqual(phase,gatePhase(t,b.along,train));
    assert.ok(train.position>14.56&&train.position+11.89<service.segments.at(-1).end);
    if(Math.abs(train.position-a.along)<24){
      passes.add(train.direction);
      near(phase.angle,0);
      assert.equal(phase.lamp,Math.floor(t*2)%2);
    }
    if(phase.lamp!==-1&&phase.angle>1.5&&(a.along-train.position)*train.direction>0)warnings.add(train.direction);
    if(train.stopped){raised.add(train.direction);assert.equal(phase.lamp,-1);assert.ok(phase.angle>1.5);}
  }
  for(const set of [passes,warnings,raised])assert.equal(set.size,2);
  assert.deepEqual(service.state(service.period),service.state(0));
});
test("trolley paint and wraps survive native saves without changing paving or collision",()=>{
  const original=find("mts-platform");
  assert.deepEqual(original.trolley,{paint:"#c91c29",wrap:"plain"});
  for(const wrap of ["coast","stripe","plain"]){
    const trolley={paint:"#0399af",wrap};
    const saved=parseLayout(JSON.parse(JSON.stringify(updatePiece(layout,original.id,{trolley}))));
    assert.deepEqual(trolleyService(saved.objects).livery,trolley);
    assert.deepEqual(saved.objects.find(o=>o.id===original.id),{...original,trolley});
  }
  for(const trolley of [{paint:"#ffffff",wrap:"url"},{paint:"red",wrap:"plain"}])
    assert.throws(()=>updatePiece(layout,original.id,{trolley}),/livery/);
});
test("Rapier leaves both running lanes clear across the rail bed and supports the station driveway",async()=>{
  await RAPIER.init();
  const world=makeWorld(layout);
  const baseline=makeWorld({...layout,objects:objects.filter(o=>!o.id.startsWith("mts-"))});
  try{
    const sample=([x,y,z],scene=world)=>{
      const hit=scene.castRay(new RAPIER.Ray({x,y:y+2,z},{x:0,y:-1,z:0}),4,true);
      assert.ok(hit,"missing surface "+[x,z]);
      return y+2-hit.toi;
    };
    const [a,b]=road.points.slice(1,3),len=lengthXZ(a,b);
    for(const offset of [-3,-1,1,3])for(let i=4;i<140;i++){
      const [x,y,z]=lerp(a,b,i/144);
      const point=[x+offset*(b[2]-a[2])/len,y,z-offset*(b[0]-a[0])/len];
      // Include the adjoining ramp seam. The added ballast must never lift a wheel.
      near(sample(point),sample(point,baseline),.002);
      near(sample(point),y,.02);
    }
    const drive=find("mts-drive"),angle=drive.yaw*Math.PI/180;
    const [x,y,z]=drive.position;
    for(const side of [-.9,.9])for(let d=-4;d<6;d+=.1)
      near(sample([x+side*Math.cos(angle)+d*Math.sin(angle),y+4,z-side*Math.sin(angle)+d*Math.cos(angle)]),y+4,.035);
  }finally{world.free();baseline.free();}
});

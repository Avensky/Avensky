import test from "node:test";
import assert from "node:assert/strict";
import RAPIER from "@dimforge/rapier3d-compat";
import {makeWorld} from "./fixtures/threeCityCollisionWorld.mjs";
import {parseLayout,updatePiece} from "../src/worldBuilder/document/layoutDocument.ts";
import {districtRoads} from "../src/worldBuilder/generation/binationalDistricts.ts";
import {atGradeCrossings,lerp,lengthXZ,trackRuns,wireSupports} from "../src/worldBuilder/generation/railCrossings.ts";
import {trolleyService,trainHalfLength,isAutomaticGate} from "../src/worldBuilder/scene/trolleyService.ts";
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
  const shuttle = tracks.filter(l=>l.road.startsWith("mts-track-"));
  const riverOwners = objects.filter(o=>o.piece==="trolley-track" && /^south-bay-river-trolley-\d+$/.test(o.id));
  const river = tracks.filter(l=>riverOwners.some(o=>o.id===l.road));
  assert.equal(tracks.length,shuttle.length+river.length);
  assert.equal(shuttle.length,rail.length*2);
  assert.equal(shuttle.filter(t=>!t.next.length).length,2);
  assert.ok(riverOwners.length>1);
  assert.equal(river.length,riverOwners.length*2);
  assert.equal(river.filter(l=>!l.next.length).length,2);
  const incoming = new Set(river.flatMap(l=>l.next).map(i=>graph.lanes[i]));
  const departures = river.filter(l=>!incoming.has(l));
  assert.equal(departures.length,2);
  for(const first of departures){
    const visited = new Set();
    let current = first;
    while(current){
      assert.ok(!visited.has(current.road),"A river track must reach the other end");
      visited.add(current.road);
      assert.ok(current.next.length<=1,"The parallel rails never branch");
      current = graph.lanes[current.next[0]];
    }
    assert.equal(visited.size,riverOwners.length);
  }
  for(const l of graph.lanes)for(const n of l.next)assert.equal(l.mode,graph.lanes[n].mode);
  assert.equal(trolleyService(objects.filter(o=>o.id!=="mts-track-04")),undefined);
  for(const id of ["mts-bench-w","mts-bench-e","mts-rack","mts-drive","mts-path","mts-parking"])assert.ok(find(id).solid);
});
test("two opposing three-car trains fit their platforms and leave the terminal walkway clear",()=>{
  assert.equal(service.tracks.length,2);
  assert.equal(service.cars.length,3);
  near(trainHalfLength*2,81.05);
  const lot=find("mts-parking"), main=find("mts-platform");
  near(main.yaw,lot.yaw);
  near(lot.size[0],57);
  near(lot.size[2],16.4);
  const a=lot.yaw*Math.PI/180;
  const lateral=o=>(o.position[0]-main.position[0])*Math.sin(a)+(o.position[2]-main.position[2])*Math.cos(a);
  near(lateral(lot)+lot.size[2]/2+find("mts-path").size[2],-main.size[2]/2);
  for(const [i,platform] of [main,find("mts-platform-opposite")].entries()){
    const benches=objects.filter(o=>o.id.startsWith("mts-bench-")&&o.yaw===platform.yaw);
    assert.equal(benches.length,6);
    for(const b of benches)near(b.position[1],platform.position[1]+platform.size[1]);
    const time=service.period/2*i,train=service.state(time,i);
    near(train.position,service.from);
    near(lengthXZ(platform.position,service.sample(train.position,i).p),4.35);
    assert.ok(platform.size[0]/2-trainHalfLength>4);
    near(lengthXZ(service.sample(train.position,i).p,service.sample(train.position-trainHalfLength,i).p),trainHalfLength);
  }
  assert.equal(service.state(20,0).direction,-service.state(20,1).direction);
  assert.ok(find("mts-transfer").solid);
});
test("both booms protect both tracks through rear-car clearance and reset between passes",()=>{
  const [a,b]=service.gates.values();
  const hits=service.tracks.map(track=>atGradeCrossings([track[0].a,...track.map(s=>s.b)],[road])[0]);
  const passes=new Set(),warnings=new Set(),raised=new Set();
  for(let i=0;i<service.period*60;i++){
    const t=i/60,phase=service.crossing(t,a.along);
    assert.deepEqual(phase,service.crossing(t,b.along));
    for(const [line,hit] of hits.entries()){
      const train=service.state(t,line);
      assert.ok(train.position>trainHalfLength);
      if(Math.abs(train.position-hit.along)<trainHalfLength+7){
        passes.add(line+"/"+train.direction);
        near(phase.angle,0);
        assert.equal(phase.lamp,Math.floor(t*2)%2);
      }
      if(phase.lamp!==-1&&phase.angle>1.5)warnings.add(train.direction);
      if(train.wait>=2){raised.add(train.direction);assert.equal(phase.lamp,-1);assert.ok(phase.angle>1.5);}
    }
  }
  assert.equal(passes.size,4);
  for(const set of [warnings,raised])assert.equal(set.size,2);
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
    for(let j=0;j<road.points.length-1;j++){
      const [a,b]=road.points.slice(j,j+2),len=lengthXZ(a,b);
      for(const offset of [-3,-1,1,3])for(let i=4;i<140;i++){
        const [x,y,z]=lerp(a,b,i/144);
        const point=[x+offset*(b[2]-a[2])/len,y,z-offset*(b[0]-a[0])/len];
        // Include the adjoining ramp seam. The added ballast must never lift a wheel.
        near(sample(point),sample(point,baseline),.002);
        if(j===1)near(sample(point),y,.02);
      }
    }
    const drive=find("mts-drive"),angle=drive.yaw*Math.PI/180;
    const [x,y,z]=drive.position;
    for(const side of [-.9,.9])for(let d=-4;d<6;d+=.1)
      near(sample([x+side*Math.cos(angle)+d*Math.sin(angle),y+4,z-side*Math.sin(angle)+d*Math.cos(angle)]),y+4,.035);
  }finally{world.free();baseline.free();}
});

test("articulated cab overhang clears the next car, opposing train and catenary masts",()=>{
  const crossings=Array.from(service.gates.values(),g=>g.along);
  const poles=wireSupports(service.segments,crossings);
  assert.ok(poles.length>4);
  for(const p of poles)for(const d of crossings)assert.ok(Math.abs(p.along-d)>=14);
  // The fitted mesh is 2.60 m wide. Project each half onto both boxes'
  // axes. At least one axis must separate every pair of independent cars.
  function gap(a,b){
    const axes=[...a.axes,...b.axes];
    return Math.max(...axes.map(([u,v])=>Math.abs((a.x-b.x)*u+(a.z-b.z)*v)
      -axes.reduce((sum,[x,z,len])=>sum+Math.abs(x*u+z*v)*len,0)));
  }
  for(let t=0;t<service.period;t+=.05){
    const boxes=service.tracks.flatMap((_,line)=>service.cars.flatMap(offset=>{
      const {joint,front,rear}=service.carPose(t,line,offset);
      return [front,rear].map(({tip,yaw})=>{
        const [x,,z]=lerp(joint.p,tip,.5),u=Math.sin(yaw),v=Math.cos(yaw);
        return {line,offset,x,z,axes:[[u,v,lengthXZ(joint.p,tip)/2],[-v,u,1.30]]};
      });
    }));
    for(const [index,a] of boxes.entries()){
      for(const b of boxes.slice(index+1)){
        if(a.line!==b.line || a.offset!==b.offset)assert.ok(gap(a,b)>.05,"cab conflict at "+t);
      }
      for(const {p:[x,,z]} of poles){
        if(Math.hypot(x-a.x,z-a.z)>9)continue;
        assert.ok(gap(a,{x,z,axes:[]})>.13,"mast conflict at "+[x,z,t]);
      }
    }
  }
});

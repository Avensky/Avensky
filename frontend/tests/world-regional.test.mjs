import test from "node:test";
import assert from "node:assert/strict";
import { regionalMap,regionalDrive,blockAt } from "../src/worldBuilder/generation/regionalDrive.ts";
import { detailInRange,districtDetail,paintedParts } from "../src/worldBuilder/generation/regionDetail.ts";
import { mapExport,parseMapText } from "../src/worldBuilder/document/mapDocument.ts";
import { liveDrivingMap,liveCircuit,parkingBays } from "../src/navigation/lanes/liveDrivingMap.ts";
import { drivingDirections } from "../src/navigation/lanes/drivingDirections.ts";
import { driveLane,pilotCourse,startPilot,previewStep } from "../src/navigation/lanes/lanePilot.ts";
import { bindCircuit,layoutCircuit } from "../src/navigation/lanes/quayCircuit.ts";
import { landSurvey } from "../src/worldBuilder/generation/landSurvey.ts";
import { railObjects } from "../src/worldBuilder/fences/railRuns.ts";
import { legacyRegional } from "./fixtures/legacyRegional.mjs";
import { rebuildRegional, regionalRebuildCandidate } from "../src/worldBuilder/generation/rebuildRegional.ts";
import { rebuildRails } from "../src/worldBuilder/fences/rebuildRails.ts";
import { exchangeFile } from "../src/worldBuilder/scene/exchangeFile.ts";

const world=(start)=>parseMapText(mapExport(regionalMap(regionalDrive(start))));
const doc=world("downtown"), layout=doc.authored_layout, objects=layout.objects;
const graph=liveDrivingMap(doc,"",0,0), track=liveCircuit(graph).track;
const cities=[["downtown",50,-119.84],["airfield",-44,-640.16],["alpine",-682.5,140]];

test("All three starts reach the other two circuits with a single server map",()=>{
  for(const [start] of cities){
    const map=start==="downtown"?doc:world(start), lanes=liveDrivingMap(map,"",0,0);
    assert.ok(Buffer.byteLength(JSON.stringify({action:"editor_apply",document:map}))<1024*1024);
    assert.ok(map.authored_layout.objects.length<=2048,"Live editor admission");
    assert.equal(map.authored_layout.repeat,false);
    assert.equal(map.authored_layout.ground,false);
    assert.equal(map.authored_layout.groups.length,5);
    assert.equal(parkingBays(lanes).length,192);
    assert.equal(liveCircuit(lanes).track.metres,track.metres);
    for(const {position:[x,y,z],yaw} of map.authored_layout.spawns){
      for(const [name,u,v] of cities){
        if(name===start)continue;
        const path=drivingDirections(lanes,{x,y,z},yaw*Math.PI/180,{x:u,y:0,z:v});
        assert.ok(path && Math.hypot(path.at(-1).x-u,path.at(-1).z-v)<4,start+" to "+name);
      }
    }
  }
  assert.throws(()=>regionalDrive("missing"));
});

test("The tour uses each link once and GPS detours around a single closure",()=>{
  assert.equal(track.name,"Regional Drive");
  assert.ok(track.metres>7140 && track.metres<7150);
  assert.deepEqual(track.points.at(-1),track.points[0]);
  const itinerary=track.lanes.map(i=>graph.lanes[i].road);
  for(const id of ["regional-airport","regional-ridge","skyway-road-42"]){
    assert.equal(itinerary.filter((road,i)=>road===id && itinerary[i-1]!==id).length,1);
  }
  for(const id of ["regional-airport","regional-ridge","skyway-road-42","airfield-road-12","downtown-road-44","viaduct"]){
    assert.ok(itinerary.includes(id));
    const lanes=liveDrivingMap(doc,id,0,0);
    assert.equal(liveCircuit(lanes).track,null);
    if(id.startsWith("regional-") || id.startsWith("skyway-")){
      const [,x,z]=cities[id==="regional-airport"?1:2];
      const route=drivingDirections(lanes,{x:-30,y:0,z:-119.84},Math.PI/2,{x,y:0,z});
      assert.ok(route && Math.hypot(route.at(-1).x-x,route.at(-1).z-z)<4,id);
    }
    const changed={...doc,authored_layout:{...layout,objects:objects.filter(o=>o.id!==id)}};
    assert.equal(liveCircuit(liveDrivingMap(changed,"",0,0)).track,null);
  }
});

test("The west crossing clears the mountain, has individual rails and works in reverse",()=>{
  const course=layoutCircuit(layout);
  const reverse=objects.map(o=>o.id===course.start?{...o,yaw:o.yaw+180}:o);
  assert.ok(bindCircuit(graph,reverse,{...course,roads:course.roads.toReversed()})?.metres>7100);
  const ground=landSurvey(objects);
  for(let z=-206;z<56;z++)for(let x=-674;x<=-662;x++)assert.ok(ground(x,z)<0);
  assert.ok(ground(-260,-350)>0 && ground(-400,-165)<0);
  const grove=districtDetail("sound",objects);
  assert.ok(grove.length>90);
  for(const {position:[x,y,z]} of grove) {
    assert.ok(Math.abs(ground(x,z)-y-.28)<.01);
    assert.ok(Math.hypot(x+248,z+206)<405);
  }
  assert.deepEqual(districtDetail("sound",objects.filter(o=>o.id!=="regional-land-sound")),[]);
  const rails=railObjects(objects);
  assert.ok(rails.some(o=>o.id.startsWith("@viaduct:")));
  assert.ok(!rails.some(o=>o.id.startsWith("@regional-bridge-")));
  const panels=rails.filter(o=>o.id.startsWith("@sky-rail-"));
  assert.ok(panels.length>600 && panels.every(o=>o.destruction?.enabled && o.size[0]<3.601));
});

test("All three garages support reserved returns and departure from both floors",()=>{
  const rows=objects.filter(o=>o.piece==="bay-stripe" && o.id.endsWith("-line"));
  assert.equal(rows.length,12);
  for(const row of rows){
    assert.equal(row.parts.length,17);
    assert.equal(row.parts[2].color,"#e3b353");
    assert.equal(row.yaw,row.id.startsWith("ridge-")?90:0);
    for(let i=1;i<row.parts.length;i++){
      const gap=(row.parts[i].position[2]-row.parts[i-1].position[2])*row.size[2];
      assert.ok(Math.abs(gap-2.7432)<.001,row.id);
    }
  }
  assert.equal(objects.find(o=>o.id==="median").parts.length,30);
  const street={x:-30,y:0,z:-119.84};
  for(const b of parkingBays(graph)){
    const [x,y,z]=b.position, bay={x,y:y-.003,z,parkingBayId:b.id};
    const entry=drivingDirections(graph,street,Math.PI/2,bay);
    const exit=drivingDirections(graph,bay,undefined,street);
    assert.ok(entry && exit,b.id);
    assert.ok(Math.abs(entry.at(-1).y-bay.y)<.05 && Math.abs(exit[0].y-bay.y)<.05,b.id);
  }
});

test("Earlier regional saves retain the original out-and-back itinerary",()=>{
  const old=objects.filter(o=>!o.id.startsWith("skyway-") && !["regional-summit","regional-terminal"].includes(o.id));
  const {roads}=layoutCircuit({...layout,objects:old});
  for(const id of ["regional-airport","regional-ridge"])assert.equal(roads.filter(road=>road===id).length,2);
  assert.ok(roads.includes("downtown-road-152"));
});

test("The preview driver negotiates the entire tour at both pace settings",()=>{
  for(const paced of [false,true]){
    const course=pilotCourse(track,paced),car=startPilot(course);
    let metres=0,done=false;
    for(let i=0;i<60*850;i++){
      const ctrl=driveLane(course,car,metres);metres=ctrl.metres;
      if(ctrl.finished){done=true;break;}
      previewStep(car,ctrl,1/60);
      const p=course.sample(metres);
      assert.ok(Math.hypot(p.x-car.x,p.z-car.z)<1);
    }
    assert.ok(done && metres>course.length-1);
  }
});

test("Streamed dressing stays visual, follows edited parents and unloads beyond the exit band",()=>{
  const original=JSON.stringify(objects);
  for(const area of ["city","port","ridge"]){
    const details=districtDetail(area,objects);
    assert.ok(details.length>10 && details.every(o=>!o.solid));
    if(area==="ridge")continue;
    const first=details[0];
    assert.ok(!districtDetail(area,objects.filter(o=>o.id!==first.id)).some(o=>o.id===first.id));
    const edited=objects.map(o=>o.id===first.id?{...o,position:[49,5,46],yaw:32}:o);
    const moved=districtDetail(area,edited).find(o=>o.id===first.id);
    assert.deepEqual(moved.position,[49,5,46]);assert.equal(moved.yaw,32);
  }
  const [x,,z]=blockAt;
  assert.ok(detailInRange("block",0,z,false,blockAt));
  assert.ok(!detailInRange("block",x+305,z,false,blockAt));
  assert.ok(detailInRange("block",x+305,z,true,blockAt));
  assert.ok(!detailInRange("block",x+405,z,true,blockAt));
  const site=objects.find(o=>o.id==="regional-block");
  assert.ok(site.parts.every(p=>Math.abs(site.position[0]+p.position[0]*site.size[0])-p.size[0]*site.size[0]/2>=9));
  for(const o of objects.filter(o=>o.piece==="excavated-road" && !o.id.startsWith("park-"))){
    const parts=paintedParts(o);assert.equal(parts.length,5);assert.equal(parts[0],o.parts[0]);
    assert.ok(parts.slice(1).every(p=>!p.solid && p.position.every(Number.isFinite)));
  }
  assert.equal(JSON.stringify(objects),original);
});

test("Reject oversized or mismatched local blocks before handing any data to the loader",async()=>{
  await assert.rejects(exchangeFile({size:123456789,arrayBuffer:()=>assert.fail()}),/prepared/);
  await assert.rejects(exchangeFile({size:68040508,arrayBuffer:async()=>new ArrayBuffer(5)}),/does not match/);
});

test("Rebuild released Regional Drives with either original rails or the stock rail upgrade", async () => {
  for (const [start] of cities) {
    const legacy = legacyRegional(start);
    const expected = regionalDrive(start);
    const trimmed = rebuildRails(legacy).doc;
    assert.ok(trimmed.objects.length < legacy.objects.length);
    for (const source of [legacy, trimmed]) {
      source.title = "Evening mountain tour";
      const reordered = JSON.parse(JSON.stringify(source, (_key, value) =>
        value && typeof value === "object" && !Array.isArray(value)
          ? Object.fromEntries(Object.entries(value).reverse()) : value));
      const upgraded = await rebuildRegional(reordered);
      assert.deepEqual(upgraded, {...expected, title: source.title});
      assert.deepEqual(reordered, source);
      assert.equal(regionalRebuildCandidate(upgraded), false);
      await assert.rejects(rebuildRegional(upgraded), /before the coastal trails/);
    }
  }
});

test("A Regional rebuild protects custom geometry, groups, settings and spawn points", async () => {
  for (const edit of [
    doc => { doc.objects[0].position[0] += .001; },
    doc => { doc.objects[0].locked = true; },
    doc => { doc.groups[0].name = "My city"; },
    doc => { doc.spawns[0].yaw += 1; },
    doc => { doc.repeat = true; },
    doc => { doc.objects.pop(); },
  ]) {
    const edited = legacyRegional();
    edit(edited);
    const before = JSON.stringify(edited);
    await assert.rejects(rebuildRegional(edited), /custom edits/);
    assert.equal(JSON.stringify(edited), before);
  }
});

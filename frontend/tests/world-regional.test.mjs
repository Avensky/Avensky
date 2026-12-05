import test from "node:test";
import assert from "node:assert/strict";
import { regionalMap,regionalDrive,blockAt } from "../src/worldBuilder/generation/regionalDrive.ts";
import { detailInRange,districtDetail,paintedParts } from "../src/worldBuilder/generation/regionDetail.ts";
import { mapExport,parseMapText } from "../src/worldBuilder/document/mapDocument.ts";
import { liveDrivingMap,liveCircuit,parkingBays } from "../src/navigation/lanes/liveDrivingMap.ts";
import { drivingDirections } from "../src/navigation/lanes/drivingDirections.ts";
import { driveLane,pilotCourse,startPilot,previewStep } from "../src/navigation/lanes/lanePilot.ts";
import { exchangeFile } from "../src/worldBuilder/scene/exchangeFile.ts";

const world=(start)=>parseMapText(mapExport(regionalMap(regionalDrive(start))));
const doc=world("downtown"), layout=doc.authored_layout, objects=layout.objects;
const graph=liveDrivingMap(doc,"",0,0), track=liveCircuit(graph).track;
const cities=[["downtown",50,-119.84],["airfield",-44,-640.16],["alpine",-682.5,140]];

test("All three starts reach the other two circuits with a single server map",()=>{
  for(const [start] of cities){
    const map=start==="downtown"?doc:world(start), lanes=liveDrivingMap(map,"",0,0);
    assert.ok(Buffer.byteLength(JSON.stringify({action:"editor_apply",document:map}))<1024*1024);
    assert.equal(map.authored_layout.repeat,false);
    assert.equal(map.authored_layout.ground,false);
    assert.equal(map.authored_layout.groups.length,4);
    assert.equal(parkingBays(lanes).length,64);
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

test("Both links are traversed in both directions and every district is mandatory",()=>{
  assert.equal(track.name,"Regional Drive");
  assert.ok(track.metres>7300 && track.metres<7310);
  assert.deepEqual(track.points.at(-1),track.points[0]);
  const itinerary=track.lanes.map(i=>graph.lanes[i].road);
  for(const id of ["regional-airport","regional-ridge"]){
    assert.equal(itinerary.filter((road,i)=>road===id && itinerary[i-1]!==id).length,2);
  }
  for(const id of ["regional-airport","regional-ridge","airfield-road-12","downtown-road-44","viaduct"]){
    assert.ok(itinerary.includes(id));
    const lanes=liveDrivingMap(doc,id,0,0);
    assert.equal(liveCircuit(lanes).track,null);
    if(id.startsWith("regional-")){
      const [,x,z]=cities[id==="regional-airport"?1:2];
      assert.equal(drivingDirections(lanes,{x:-30,y:0,z:-119.84},Math.PI/2,{x,y:0,z}),null);
    }
    const changed={...doc,authored_layout:{...layout,objects:objects.filter(o=>o.id!==id)}};
    assert.equal(liveCircuit(liveDrivingMap(changed,"",0,0)).track,null);
  }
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

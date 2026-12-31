import test from "node:test";
import assert from "node:assert/strict";
import { airfieldAlignment, airfieldCircuit } from "../src/worldBuilder/generation/airfieldCircuit.ts";
import { lakeMap } from "../src/worldBuilder/generation/lakeAster.ts";
import { grassPatches } from "../src/worldBuilder/generation/grass.ts";
import { waterSurfaceAt } from "../src/worldBuilder/generation/waterRegions.ts";
import { landSurvey } from "../src/worldBuilder/generation/landSurvey.ts";
import { excavationRun } from "../src/worldBuilder/generation/excavationProfile.ts";
import { mapExport, parseMapText } from "../src/worldBuilder/document/mapDocument.ts";
import { drivingDirections } from "../src/navigation/lanes/drivingDirections.ts";
import { liveDrivingMap, liveCircuit, parkingBays } from "../src/navigation/lanes/liveDrivingMap.ts";
import { driveLane, pilotCourse, previewStep, startPilot } from "../src/navigation/lanes/lanePilot.ts";
import { archPoint, bridgePath, nearbyTransit, structureDistance, transitSlots } from "../src/worldBuilder/scene/transitFit.ts";
import { unpackTransit, verifiedTransit } from "../src/worldBuilder/scene/transitPack.ts";
import { streetFinish } from "../src/worldBuilder/scene/streetSurface.ts";
import { regionalDrive } from "../src/worldBuilder/generation/regionalDrive.ts";
import { parkingStructure } from "../src/worldBuilder/generation/parkingStructure.ts";
import { passParking } from "../src/worldBuilder/generation/passParking.ts";
import { summitSpine } from "../src/worldBuilder/generation/mountainPass.ts";

const world=(options)=>parseMapText(mapExport(lakeMap(airfieldCircuit(options))));
const airport=world();
const objects=airport.authored_layout.objects;
const graph=liveDrivingMap(airport,"",0,0);
const track=liveCircuit(graph).track;

test("Airfield exports both starts and garage heights with connected access to every level",()=>{
  for (const levels of [3,5]) for(const start of ["roof","grid"]) {
    const doc=world({levels,start}), layout=doc.authored_layout;
    assert.ok(!layout.repeat && !layout.ground && layout.objects.length<=2048);
    assert.ok(Buffer.byteLength(JSON.stringify({action:"editor_apply",document:doc}))<1024*1024);
    const lanes=liveDrivingMap(doc,"",0,0), lap=liveCircuit(lanes).track;
    assert.equal(lap.name,"Airfield Circuit");
    assert.equal(parkingBays(lanes).length,levels*32);
    assert.deepEqual(lap.points[0],lap.points.at(-1));
    assert.ok(lap.metres>1500 && lap.metres<1510);
    assert.ok(lap.lanes.every(i=>lanes.lanes[i].road.startsWith("airfield-")));
    const roof=start==="roof";
    for (const {team,position:[x,y,z],yaw} of layout.spawns) {
      assert.equal(y,roof?(levels-1)*4:0);
      assert.equal(doc.team_spawns[team][0].surface_y,y);
      const route=drivingDirections(lanes,{x,y,z},yaw*Math.PI/180,lap.points[0]);
      assert.ok(route && route[0].y===y && route.at(-1).y===0);
      assert.ok(route.every(p=>Math.abs(p.x)<35+Math.abs(x)),"No detour around the track");
    }
    for(const bay of parkingBays(lanes)) {
      const [x,y,z]=bay.position;
      const place={x,y:y-.003,z,parkingBayId:bay.id};
      const to=drivingDirections(lanes,{x:-40,z:-119.84,y:0},Math.PI/2,place);
      const from=drivingDirections(lanes,place,undefined,lap.points[0]);
      assert.ok(to && from,bay.id);
      assert.ok(Math.abs(to.at(-1).y-place.y)<.01 && Math.abs(from[0].y-place.y)<.01);
    }
  }
  assert.throws(()=>airfieldCircuit({levels:4,start:"roof"}));
  assert.throws(()=>airfieldCircuit({levels:3,start:"side"}));
});

test("A broken circuit stays closed and the garage spur stays outside the itinerary",()=>{
  const edited={...airport,authored_layout:{...airport.authored_layout,title:"Renamed",objects:objects.toReversed()}};
  assert.ok(Math.abs(liveCircuit(liveDrivingMap(edited,"",0,0)).track.metres-track.metres)<.001);
  for(const id of ["airfield-road-10","airfield-junction"]) {
    assert.equal(liveCircuit(liveDrivingMap(airport,id,0,0)).track,null);
  }
  for(const id of ["airfield-start","airfield-road-48"]) {
    const missing={...airport,authored_layout:{...airport.authored_layout,objects:objects.filter(o=>o.id!==id)}};
    assert.equal(liveCircuit(liveDrivingMap(missing,"",0,0)).track,null);
  }
  assert.equal(liveCircuit(liveDrivingMap(airport,"park-drive",0,0)).track.metres,track.metres);
});

test("Road joins match the preview, with supported verges and an open channel below the crest",()=>{
  const {path,metres}=airfieldAlignment();
  assert.equal((metres/1000).toFixed(2),"1.52");
  const ground=landSurvey(objects);
  assert.equal(ground(-19,138),undefined);
  assert.ok(waterSurfaceAt(objects,-19,138)<0 && waterSurfaceAt(objects,285,0)<0);
  assert.equal(waterSurfaceAt(objects,0,-122),null);
  assert.ok(track.points.some(p=>p.x> -36 && p.x< -2 && p.y>8));
  for(let i=0;i<path.length-1;i++) {
    const {a,b}=excavationRun(objects.find(o=>o.id==="airfield-road-"+i));
    for(const k of [0,1,2]) {
      assert.ok(Math.abs(a[k]-path[i][k])<.001);
      assert.ok(Math.abs(b[k]-path[i+1][k])<.001);
    }
    assert.ok(Math.abs(b[1]-a[1])/Math.hypot(b[0]-a[0],b[2]-a[2])<.065);
  }
  const patches=grassPatches(objects);
  assert.equal(patches.length,15);
  assert.ok(patches.every(p=>p.tufts.length>0 && p.tufts.every(t=>Math.abs(t.y+.12)<.01)));
  assert.ok(patches.reduce((n,p)=>n+p.tufts.length,0)<=24576);
});

test("The editor driver finishes the waterfront lap with both speed profiles",()=>{
  for(const paced of [false,true]) {
    const course=pilotCourse(track,paced), car=startPilot(course);
    let metres=0,finished=false;
    for(let i=0;i<240*60;i++) {
      const ctrl=driveLane(course,car,metres);
      metres=ctrl.metres;
      if(ctrl.finished) {finished=true;break;}
      previewStep(car,ctrl,1/60);
      const p=course.sample(metres);
      assert.ok(Math.hypot(car.x-p.x,car.z-p.z)<2);
    }
    assert.ok(finished && metres>course.length-1);
  }
});

test("Airfield and Regional Drive keep the same anchors for private scenery",()=>{
  for(const {objects} of [airfieldCircuit(),regionalDrive("airfield")]){
    const before=JSON.stringify(objects),slots=transitSlots(objects);
    const planes=slots.filter(s=>s.family==="Airliner");
    assert.equal(planes.length,3);
    assert.equal(slots.filter(s=>s.family==="Yacht").length,12);
    for(const plane of planes){
      assert.ok(Math.abs(plane.at[1]-.34454*plane.size[1]+.03)<.001);
      assert.equal(plane.yaw,plane.item.yaw+180);
    }
    const path=bridgePath(objects);
    assert.equal(path.length,11);
    path.forEach((point,i)=>{
      const at=archPoint(path,i/10-.5,0,0);
      const edge=archPoint(path,i/10-.5,6.42,5.42);
      assert.ok(Math.hypot(...point.map((x,j)=>x-at[j]))<.001);
      assert.ok(Math.hypot(edge[0]-at[0],edge[2]-at[2])>5.4);
      assert.ok(edge[1]-point[1]>6.4);
    });
    const piece=objects.find(o=>o.id==="airfield-road-71");
    assert.equal(streetFinish(piece),"asphalt");
    assert.deepEqual(bridgePath(objects.filter(o=>o!==piece)),[]);
    assert.deepEqual(bridgePath(objects.map(o=>o===piece?{...o,position:[0,0,0]}:o)),[]);
    assert.equal(JSON.stringify(objects),before);
  }
});

test("Fitted garage keeps the spiral, stall markers, and open roof clear",()=>{
  const {objects}=parkingStructure({above:5,below:2});
  const slots=transitSlots(objects);
  assert.equal(objects.filter(o=>o.piece==="parking-bay").length,224);
  assert.equal(slots.filter(s=>s.node==="Aisle").length,7);
  assert.equal(slots.filter(s=>s.node==="Ducts").length,6);
  assert.equal(slots.filter(s=>s.node==="Bays").length,14);
  assert.ok(!slots.some(s=>/ramp|parking-bay|bay-stripe/.test(s.item.piece)));
  assert.ok(!slots.some(s=>s.item.id==="park-p5-aisle" && s.node==="Ceiling"));
  assert.deepEqual([1,2].map(n=>transitSlots(passParking(0,n)).filter(s=>s.node==="Ducts").length),[0,1]);
});

test("Six tunnel sections meet under the original 96 metre lid",()=>{
  const {objects}=regionalDrive();
  const slots=transitSlots(objects).filter(s=>s.family==="Bore");
  assert.equal(slots.length,24);
  assert.ok(slots.every(s=>!s.replace && s.size[2]===16 && Math.abs(s.at[1]+7.6)<.001));
  assert.deepEqual(slots.filter(s=>s.node==="Vault").map(s=>s.at[2]),[46,62,78,94,110,126]);
});

test("Transit rejects short archives and altered geometry before parsing",async()=>{
  await assert.rejects(unpackTransit(new Blob(["bad"])),/original Avensky-Transit/);
  await assert.rejects(verifiedTransit("Airliner",new Blob([new Uint8Array(1905508)])),/does not match/);
});

test("The inlet never needs all the airport textures just to draw the bridge",()=>{
  const {objects}=airfieldCircuit(),slots=transitSlots(objects),path=bridgePath(objects);
  const visible=(point,active=new Set())=>nearbyTransit(slots,path,point,active);
  const gate=visible([56,4,-33]);
  assert.ok(gate.has("Airliner") && !gate.has("Yacht"));
  assert.deepEqual([...visible([6,10,142],gate)],["Bridge"]);
  const dock=visible([270,2,-32]);
  assert.ok(dock.has("Yacht") && !dock.has("Garage"));
  assert.equal(visible([270,500,-32],dock).size,0);
  assert.ok(visible([56,155,-33],gate).has("Airliner"));
  assert.ok(!visible([56,155,-33]).has("Airliner"));
});

test("Long transport pieces get close detail at their entrances",()=>{
  const {route}=summitSpine(false);
  const start={x:0,y:1.65,z:-207};
  const bridge=route.find(o=>o.id==="viaduct");
  const pillars=passParking(-215,2).filter(o=>o.model);
  assert.equal(structureDistance(bridge,start),0);
  assert.ok(pillars.length && pillars.every(o=>structureDistance(o,start)>5));
  assert.ok(structureDistance(bridge,{...start,x:62})>49);
  assert.ok(structureDistance(bridge,{...start,y:350})>330);
});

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

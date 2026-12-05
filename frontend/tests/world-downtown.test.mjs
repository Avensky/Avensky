import test from "node:test";
import assert from "node:assert/strict";
import { downtownCircuit, downtownDefault } from "../src/worldBuilder/generation/downtownCircuit.ts";
import { downtownLots } from "../src/worldBuilder/generation/downtownBlocks.ts";
import { downtownPlan } from "../src/worldBuilder/generation/downtownRoads.ts";
import { lakeMap } from "../src/worldBuilder/generation/lakeAster.ts";
import { grassPatches } from "../src/worldBuilder/generation/grass.ts";
import { landSurvey } from "../src/worldBuilder/generation/landSurvey.ts";
import { excavationRun } from "../src/worldBuilder/generation/excavationProfile.ts";
import { mapExport, parseMapText } from "../src/worldBuilder/document/mapDocument.ts";
import { fixturePlan } from "../src/worldBuilder/scene/fixtureLighting.ts";
import { rainShelter } from "../src/world/rainCover.ts";
import { drivingDirections } from "../src/navigation/lanes/drivingDirections.ts";
import { liveDrivingMap, liveCircuit, parkingBays } from "../src/navigation/lanes/liveDrivingMap.ts";
import { driveLane, pilotCourse, previewStep, startPilot } from "../src/navigation/lanes/lanePilot.ts";

const world=options=>parseMapText(mapExport(lakeMap(downtownCircuit(options))));
const city=world(), objects=city.authored_layout.objects;
const graph=liveDrivingMap(city,"",0,0), track=liveCircuit(graph).track;

test("Both starts and both basement depths fit the editor and connect every bay to the lap",()=>{
  for(const below of [1,2]) for(const start of ["garage","grid"]) {
    const doc=world({below,start,seed:start==="garage"?0:0xffffffff}), layout=doc.authored_layout;
    assert.ok(!layout.repeat && !layout.ground && layout.objects.length<=2048);
    assert.ok(Buffer.byteLength(JSON.stringify({action:"editor_apply",document:doc}))<1024*1024);
    const lanes=liveDrivingMap(doc,"",0,0), lap=liveCircuit(lanes).track;
    assert.equal(lap.name,"Downtown Circuit");
    assert.deepEqual(lap.points[0],lap.points.at(-1));
    assert.ok(lap.metres>1620 && lap.metres<1630);
    assert.ok(lap.lanes.every(i=>lanes.lanes[i].road.startsWith("downtown-")));
    assert.equal(parkingBays(lanes).length,32*(below+1));
    for(const {team,position:[x,y,z],yaw} of layout.spawns) {
      assert.equal(y,start==="garage"?-4*below:0);
      assert.equal(doc.team_spawns[team][0].surface_y,y);
      const route=drivingDirections(lanes,{x,y,z},yaw*Math.PI/180,lap.points[0]);
      assert.ok(route && route[0].y===y && route.at(-1).y===0);
      assert.ok(route.every(p=>Math.abs(p.x)<55),"Direct access to the gantry");
    }
    for(const bay of parkingBays(lanes)) {
      const [x,y,z]=bay.position, place={x,y:y-.003,z,parkingBayId:bay.id};
      const to=drivingDirections(lanes,{x:-40,z:-119.84,y:0},Math.PI/2,place);
      const from=drivingDirections(lanes,place,undefined,lap.points[0]);
      assert.ok(to && from,bay.id);
      assert.ok(Math.abs(to.at(-1).y-place.y)<.01 && Math.abs(from[0].y-place.y)<.01);
    }
  }
  for(const bad of [{below:0},{below:3},{start:"roof"},{seed:-1},{seed:.5},{seed:2**32}])
    assert.throws(()=>downtownCircuit({...downtownDefault,...bad}));
});

test("A closed tunnel reroutes GPS without awarding laps or linking to either overlying street",()=>{
  const id=objects.find(o=>o.id.startsWith("downtown-road-") && o.position[1]<-6 && o.position[2]>70).id;
  const closed=liveDrivingMap(city,id,0,0);
  const trip=g=>drivingDirections(g,{x:130,y:0,z:-119.84},Math.PI/2,{x:130,y:0,z:291.84});
  assert.ok(trip(graph).some(p=>p.y< -7.5));
  assert.ok(trip(closed).every(p=>Math.abs(p.y)<.01));
  assert.equal(liveCircuit(closed).track,null);
  for(const g of [graph,closed]) {
    const over=drivingDirections(g,{x:173,y:0,z:64.16},Math.PI/2,{x:173,y:0,z:107.84});
    assert.ok(over.some(p=>p.x>310) && over.every(p=>Math.abs(p.y)<.01));
  }
  for(const key of ["downtown-junction","downtown-start",id]) {
    const edited={...city,authored_layout:{...city.authored_layout,objects:objects.filter(o=>o.id!==key)}};
    assert.equal(liveCircuit(liveDrivingMap(edited,"",0,0)).track,null);
  }
  assert.equal(liveCircuit(liveDrivingMap(city,"park-drive",0,0)).track.metres,track.metres);
});

test("Preview, road grades, rain cover and paired ceiling feeds follow the same cut",()=>{
  const {sections,metres}=downtownPlan();
  assert.equal((metres/1000).toFixed(2),"1.64");
  let index=0;
  for(const {path} of sections) {
    for(let j=1;j<path.length;j++) {
      const {a,b}=excavationRun(objects.find(o=>o.id==="downtown-road-"+index));
      index++;
      for(const k of [0,1,2]) {
        assert.ok(Math.abs(a[k]-path[j-1][k])<.001);
        assert.ok(Math.abs(b[k]-path[j][k])<.001);
      }
      assert.ok(Math.abs(b[1]-a[1])/Math.hypot(b[0]-a[0],b[2]-a[2])<.08);
    }
    index++; // Each section ends with a flat intersection.
  }
  const shelter=rainShelter(city), ground=landSurvey(objects);
  assert.equal(ground(216,10),undefined);
  assert.equal(shelter(216,-4,10),"street");
  for(const z of [62,110]) {
    assert.equal(shelter(216,-6,z),"tunnel");
    assert.equal(shelter(216,1,z),"street");
  }
  assert.equal(shelter(0,-6,-45),"roof");
  assert.equal(shelter(0,1,-45),"roof");
  const strips=fixturePlan(objects).filter(f=>f.id.startsWith("metro-bore-light-"));
  assert.equal(strips.length,24);
  assert.equal(new Set(strips.map(f=>f.source)).size,12);
  assert.ok(strips.every(f=>f.source.startsWith("metro-feed-") && f.maxHp===6));
  const grass=grassPatches(objects);
  assert.equal(grass.length,2);
  assert.ok(grass.every(p=>p.tufts.length>0 && p.tufts.every(t=>Math.abs(t.y+.12)<.01)));
});

test("Neighborhood mixes preserve roads, lot identities and setbacks around the spiral and tunnel",()=>{
  const initial=downtownLots(41);
  assert.deepEqual(initial,downtownLots(41));
  assert.notDeepEqual(initial,downtownLots(42));
  assert.equal(new Set(initial.map(l=>l.block)).size,12);
  for(let seed=30;seed<52;seed++) {
    const lots=downtownLots(seed);
    assert.deepEqual(lots.map(l=>l.id),initial.map(l=>l.id));
    for(const [i,a] of lots.entries()) {
      assert.ok(Math.abs(a.x-216)>a.width/2+8);
      assert.ok(Math.abs(a.x)>a.width/2+34 || a.z-a.depth/2>35 || a.z+a.depth/2< -116);
      for(const b of lots.slice(i+1)) assert.ok(Math.abs(a.x-b.x)>(a.width+b.width)/2+2 ||
        Math.abs(a.z-b.z)>(a.depth+b.depth)/2+2,a.id+" intersects "+b.id);
    }
  }
  const fixed=os=>os.filter(o=>!o.id.startsWith("lot-"));
  assert.deepEqual(fixed(objects),fixed(world({...downtownDefault,seed:42}).authored_layout.objects));
});
test("The editor driver finishes the downtown lap with both speed profiles",()=>{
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

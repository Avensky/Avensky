import test from "node:test";
import assert from "node:assert/strict";
import { crossingDefault, crossingProfile, waterCrossings } from "../src/worldBuilder/generation/waterCrossings.ts";
import { excavationRun } from "../src/worldBuilder/generation/excavationProfile.ts";
import { lakeMap } from "../src/worldBuilder/generation/lakeAster.ts";
import { cameraWater, waterSurfaceAt } from "../src/worldBuilder/generation/waterRegions.ts";
import { cameraGround } from "../src/utils/cameraGround.ts";
import { mapExport, parseMapText } from "../src/worldBuilder/document/mapDocument.ts";
import { bridgePath, transitSlots } from "../src/worldBuilder/scene/transitFit.ts";
import { liveDrivingMap, roadClosures } from "../src/navigation/lanes/liveDrivingMap.ts";
import { drivingDirections } from "../src/navigation/lanes/drivingDirections.ts";

const world=recipe=>parseMapText(mapExport(lakeMap(waterCrossings(recipe))));
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-6,`${x} vs ${y}`);

test("every grade fits the saved bed, girder, bank and lane geometry in one editor request",()=>{
  for(const depth of [54,72])for(const airDraft of [41,60])for(const grade of [6,8,10]){
    const recipe={...crossingDefault,depth,airDraft,grade};
    const map=world(recipe), {objects,repeat,ground}=map.authored_layout;
    assert.ok(!repeat && !ground);
    assert.ok(Buffer.byteLength(JSON.stringify({action:"editor_apply",document:map}))<1024*1024);
    const p=crossingProfile(recipe), at=id=>objects.find(o=>o.id===id);
    const lid=at("crossing-cover"), bed=objects.filter(o=>o.piece==="harbor-seabed");
    const sea=waterSurfaceAt(objects,0,420);
    near(sea-Math.min(...bed.map(o=>o.position[1]+o.size[1])),depth);
    near(Math.min(...bed.map(o=>o.position[1]))-lid.position[1]-lid.size[1],3);
    near(lid.position[1]-excavationRun(at("crossing-bore")).a[1],5.95);
    near(at("crossing-girder-1").position[1]-sea,airDraft+4);
    assert.equal(bridgePath(objects).length,11);
    assert.equal(transitSlots(objects).filter(s=>s.family==="Bore").length,24);
    assert.deepEqual(transitSlots(objects).filter(s=>s.node==="Pier").map(s=>s.item.id),
      objects.filter(o=>o.piece==="viaduct-pier").map(o=>o.id));
    for(const side of [-1,1]){
      for(const z of [-620,620])for(const end of [-94,94])near(waterSurfaceAt(objects,side*18.34,z+end),sea);
      assert.ok(objects.filter(o=>o.piece==="viaduct-pier").every(o=>Math.abs(o.position[0])-o.size[0]/2>32));
    }
    for(const z of [-420,420]){
      const slabs=objects.filter(o=>o.position[2]===z && o.piece==="excavated-road").map(excavationRun).sort((a,b)=>a.a[0]-b.a[0]);
      let [x,y]=[-p.half+6,0];
      for(const {a,b} of slabs){
        near(a[0],x); near(a[1],y);
        assert.ok(Math.abs(b[1]-a[1])/(b[0]-a[0])<=grade/100+1e-8);
        [x,y]=b;
      }
      near(x,p.half-6); near(y,0);
    }
  }
  assert.throws(()=>waterCrossings({...crossingDefault,grade:0}));
  assert.throws(()=>waterCrossings({...crossingDefault,airDraft:NaN}));
});

test("the camera follows the dry bore below the bed and still submerges in the channel above",()=>{
  const map=world(), p=crossingProfile(crossingDefault), water=cameraWater(map);
  for(const x of [-59,-32,-15,0,32,59]){
    assert.equal(water.submergedAt(x,p.floor+2,420),false);
    assert.ok(cameraGround(map,x,420,p.floor+2)<p.floor+2);
  }
  assert.equal(water.submergedAt(0,p.sea-2,420),true);
  assert.equal(water.submergedAt(0,p.floor+2,450),true);
});

test("an approaching driver can turn back before the signals and detour on either crossing",()=>{
  const map=world(), layout=map.authored_layout;
  const closed=roadClosures(layout,{tick:0,drawbridge:{start_angle:0,start_tick:60,target_angle:1}});
  assert.equal(closed.split("|").filter(Boolean).length,2);
  for(const {position:[x,y,z],yaw} of layout.spawns){
    const route=closure=>drivingDirections(liveDrivingMap(map,closure,0,0),{x,y,z},yaw*Math.PI/180,{x:-x,y,z});
    assert.ok(route("").every(p=>p.y===0));
    assert.ok(route(closed).every(p=>Math.abs(p.x)>32 || Math.abs(p.z)>400));
    assert.ok(route(closed+"|crossing-deck-4").some(p=>p.y< -73));
    assert.ok(route(closed+"|crossing-bore").some(p=>p.y>39));
  }
});

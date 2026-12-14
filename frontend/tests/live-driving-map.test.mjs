import { parkingStructure } from "../src/worldBuilder/generation/parkingStructure.ts";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { liveCircuit, liveDrivingMap, roadClosures } from "../src/navigation/lanes/liveDrivingMap.ts";
import { drivingDirections } from "../src/navigation/lanes/drivingDirections.ts";
import { locateLane } from "../src/navigation/lanes/laneRoute.ts";
import { createNativeConsoleNavigation } from "../src/vehicles/cockpit/nativeConsoleNavigation.ts";
import { harborRoads } from "../src/ui/Minimap/harborChartGeometry.ts";
import { alpineCircuit } from "../src/worldBuilder/generation/alpineCircuit.ts";
import { mountainPass } from "../src/worldBuilder/generation/mountainPass.ts";
import { colliderBox } from "../src/worldBuilder/generation/excavation.ts";

test("Harbor Gate GPS detours immediately and only reopens after the lift seats", () => {
  const world = JSON.parse(fs.readFileSync(new URL("../../avenlab-server/src/assets/blocks/harbor_gate_colliders.json", import.meta.url)));
  const layout = world.authored_layout;
  const nav = createNativeConsoleNavigation(), pose = { x: -100, z: 2.5, y: .5, yaw: 90 }, goal = { x: 100, z: 2.5, y: 0 };
  const key = (start_angle, target_angle, tick = 0, broken = null) =>
    roadClosures(layout, { tick, drawbridge: { start_angle, target_angle, start_tick: 0, broken } });
  const sample = closed => nav.sample(world, pose, goal, null, closed);
  const down = sample(key(0, 0));
  assert.equal(liveCircuit(liveDrivingMap(world,key(0,0),pose.x,pose.z)).track.name,"Quayside Circuit");
  assert.equal(down.metres, 200);
  const liftIds = layout.objects.filter(o => o.piece === "canal-lift").map(o => o.id);
  assert.deepEqual(harborRoads(layout).filter(b => liftIds.includes(b.id)).map(b => Math.round(b.center[0])).sort((a,b)=>a-b), [-16,16]);
  const raising = sample(key(0, 1));
  assert.ok(raising.metres > 500);
  assert.equal(raising.lanes.length, down.lanes.length - 4);
  for (const closed of [key(1,1), key(1,0,20), key(0,0,0,liftIds[0]), roadClosures(layout, null)]) {
    assert.equal(sample(closed), raising);
    assert.equal(harborRoads(layout,closed).some(b => liftIds.includes(b.id)), false);
  }
  assert.equal(sample(key(1,0,240)).metres, 200);
});

test("loaded repeated roads connect at seams, close per tile and respect fixed grid origins", () => {
  const road = colliderBox("via", "road", [0,-.2,0], [10,.2,80]);
  const layout = { base: "replace", objects: [road], repeat: true };
  const world = { cell: [80,80], authored_layout: layout, chunks: [0,1,3].map(z => ({x:0,z,origin:[0,0,z*80]})) };
  const map = liveDrivingMap(world, "", 0, 0);
  assert.equal(map.lanes.length, 4);
  assert.equal(map, liveDrivingMap(world, "", 10, 12));
  assert.ok(drivingDirections(map, {x:-2.4,z:-25}, 0, {x:-2.4,z:105}).length > 2);
  const closure = roadClosures(layout, {asset_health: {"0,1/via":0,"0,0/via":1}});
  assert.deepEqual(liveDrivingMap(world, closure, 0, 0).lanes.map(l=>l.road), ["0,0/via","0,0/via"]);
  const fixed = { ...world, authored_layout: {...layout,repeat:false}, layout:{kind:"fixed_grid",origin:[-1,1]} };
  assert.equal(liveDrivingMap(fixed, "", 0, 0).junctions[0].x,-80);
});

test("only legacy streets can fall back to collider routing", () => {
  const road = colliderBox("via","road",[0,-.2,0],[10,.2,80]);
  const world = { authored_layout: { base:"replace", repeat:false, objects:[road] },
    collider_chunks:[{boxes:[{kind:"road",id:"via",center:[0,0,0],half_extents:[5,.1,40]}]}] };
  const sample = w => createNativeConsoleNavigation().sample(w,{x:0,z:-20,y:.5,yaw:0},{x:0,z:20},null,"via");
  assert.equal(sample(world).route, null);
  assert.ok(sample({...world,authored_layout:{base:"overlay",objects:[{...road,piece:"coastal-ramp"}]}}).route);
  assert.ok(sample({...world,authored_layout:undefined}).route);
  const ground = { ...world.collider_chunks[0].boxes[0], id:"authored_ground" };
  assert.equal(sample({collider_chunks:[{boxes:[ground]}]}).route, null);
});

test("heading cannot pull a driver onto an opposite one-way deck above them", () => {
  const lane = (y,z) => ({mode:"road",start:{x:0,y,z},end:{x:0,y,z:-z}});
  const map = {lanes:[lane(4,-25),lane(0,25)]};
  assert.equal(locateLane(map,{x:0,y:.65,z:0},0).lane,1);
});

test("renamed Alpine circuits use world coordinates and close when any part of the lap is blocked", () => {
  const layout = alpineCircuit({seed:41,levels:2,biome:"forest",flicker:false});
  const world = {map_id:"custom", cell:[2000,2000], layout:{kind:"fixed_grid",origin:[-1,1]},
    authored_layout:{...layout,title:"The pass", map_id:"custom", objects:[...layout.objects].reverse()}};
  const course = closed => liveCircuit(liveDrivingMap(world,closed,-2000,1800));
  const open = course("");
  assert.equal(open.name,"Alpine Circuit");
  assert.equal(open.track.points[0].x,-2002.5);
  assert.equal(open.track.points[0].z,1800);
  for (const closed of ["viaduct","bore","alpine-road-2","alpine-junction"]) {
    assert.equal(course(closed).track,null,closed);
  }
  assert.equal(course("garage-ramp").track.metres,open.track.metres);
});

for (const [name,generate] of [["Summit Crossing",mountainPass],["Alpine Circuit",alpineCircuit]]) {
  test("each of the 64 "+name+" bays has a legal arrival and exit on its own level", () => {
    const layout = generate({ seed:41, levels:2, biome:"forest", flicker:false });
    const world = { authored_layout:layout, map_id:"coastal_district" }, nav = createNativeConsoleNavigation();
    const closedWorld = {...world};
    const map = liveDrivingMap(world,"",0,0);
    const src = map.lanes.find(l=>l.road==="ascent" && l.start.z>l.end.z);
    const pose = {...src.start,yaw:180}, exit = {...src.start,x:-src.start.x};
    const bays = layout.objects.filter(o=>o.piece==="parking-bay");
    assert.equal(bays.length,64);
    for (const bay of bays) {
      const [x,y,z] = bay.position;
      const dest = {x,y:y-.003,z,parkingBayId:bay.id};
      const arrival = nav.sample(world,pose,dest,null);
      assert.ok(arrival.metres > 450, bay.id);
      assert.ok(Math.abs(arrival.route.at(-1).y - y) < .01, bay.id);
      const depart = nav.sample(world,{...dest,yaw:bay.yaw},exit,null);
      assert.ok(depart.metres > 450, bay.id);
      assert.ok(Math.abs(depart.route[0].y - y) < .01, bay.id);
      assert.equal(nav.sample(world,pose,{...dest,y:y+4},null).route,null);
      assert.equal(Boolean(nav.sample(closedWorld,pose,dest,null,"garage-ramp").route),y < 1,bay.id);
    }
  });
}

test("all 224 spiral bays route both ways and a closed turn isolates only the floors beyond it", () => {
  const layout=parkingStructure({above:5,below:2});
  const world={map_id:layout.map_id,authored_layout:layout};
  const entry={x:-1.8,y:0,z:-90}, exit={x:1.8,y:0,z:-90};
  const graph=liveDrivingMap(world,"",0,0);
  const closed=liveDrivingMap({...world},"park-p2-ramp-9",0,0);
  const bays=layout.objects.filter(o=>o.piece==="parking-bay");
  assert.equal(bays.length,224);
  for (const bay of bays) {
    const [x,h,z]=bay.position,y=h-.003,dest={x,y,z,parkingBayId:bay.id};
    const inbound=drivingDirections(graph,entry,0,dest);
    const outbound=drivingDirections(graph,dest,bay.yaw,exit);
    assert.ok(inbound && outbound,bay.id);
    assert.ok(Math.abs(inbound.at(-1).y-y)<.01 && Math.abs(outbound[0].y-y)<.01,bay.id);
    assert.ok(Math.abs(outbound.at(-1).y)<.01,bay.id);
    assert.equal(Boolean(drivingDirections(closed,entry,0,dest)),y<8,bay.id);
    assert.equal(drivingDirections(graph,entry,0,{...dest,y:y+4}),null);
  }
});

import { railGaps, nearbyGaps } from "../src/navigation/lanes/railGaps.ts";
import { guardrail } from "../src/worldBuilder/generation/harborPieces.ts";

test("GPS locates fitted gaps on the right deck without invalidating the lane graph", () => {
  const rail = guardrail("span", -1.75, 15, 1.75, 15, 12);
  rail.size[0] = 10.5;
  rail.yaw = 90;
  const layout = { repeat:false, objects:[rail] };
  const world = { map_id:"harbor_gate", cell:[100,200], layout:{kind:"fixed_grid",origin:[-1,2]}, authored_layout:layout };
  const initial = liveDrivingMap(world, "", 0, 0);
  const closed = roadClosures(layout, {asset_health:{"@span:0":0,"@span:1":2}});
  assert.equal(closed, "");
  assert.equal(liveDrivingMap(world, closed, 0, 0), initial);
  const gaps = railGaps(world, "@span:0|@span:1|@span:lamp1|unrelated");
  assert.equal(gaps.length, 2);
  assert.deepEqual(nearbyGaps(gaps,-100,13,421,600), [{id:"@span:0", x:-100,y:12,z:418.5}]);
  assert.deepEqual(nearbyGaps(gaps,-100,1,421,600), []);
  assert.deepEqual(nearbyGaps(gaps,-100,13,0,600), []);
  assert.deepEqual(railGaps(world, ""), []);
});

test("streamed guardrail damage stays tile-local and authored obstacles still affect routes", () => {
  const rail = guardrail("edge", -1, 4, 1, 4, 0);
  const layout = { repeat:true, objects:[rail] };
  const world = { authored_layout:layout, chunks:[{x:-1,z:0,origin:[-100,0,0]}, {x:0,z:0,origin:[0,0,0]}] };
  assert.deepEqual(railGaps(world,"-1,0/edge|1,1/edge"), [{id:"-1,0/edge",x:-100,y:0,z:4}]);
  assert.equal(railGaps(world,"edge").length,2);
  assert.equal(roadClosures(layout,{asset_health:{"-1,0/@panel:3":0,"-1,0/edge":0}}),"-1,0/edge");
});

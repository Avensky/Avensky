import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { buildDrivingMap, distance } from "../src/navigation/lanes/drivingLanes.ts";
import { locateLane, lanePath } from "../src/navigation/lanes/laneRoute.ts";
import { bindCircuit, layoutCircuit, quayCircuit } from "../src/navigation/lanes/quayCircuit.ts";
import { driveLane, pilotCourse, previewStep, startPilot } from "../src/navigation/lanes/lanePilot.ts";
import { colliderBox, excavateRoute, presetPath } from "../src/worldBuilder/generation/excavation.ts";
import { alpineCircuit } from "../src/worldBuilder/generation/alpineCircuit.ts";
import { mountainPass } from "../src/worldBuilder/generation/mountainPass.ts";
import { streetFrontage } from "../src/worldBuilder/generation/streetFrontage.ts";
import { emptyLayout } from "../src/worldBuilder/document/layoutDocument.ts";
import { roadAsset, newRoad } from "../src/worldBuilder/roads/roadCatalog.ts";
import { kitAsset } from "../src/worldBuilder/mapKit/catalog.ts";
import { worldSocket } from "../src/worldBuilder/mapKit/sockets.ts";

const installed = id => JSON.parse(fs.readFileSync(new URL(
  "../../avenlab-server/src/assets/blocks/" + id + "_colliders.json", import.meta.url))).authored_layout;
const slab = (id, top, yaw) => colliderBox(id, "road", [0, top - .2, 0], [10, .2, 80], "#555555", yaw);
function canTurn(graph, first, second) {
  return graph.lanes.some(l => l.road === first && l.next.some(i => graph.lanes[i].road === second));
}
test("roads join at grade and retain different levels after an edit", () => {
  const street = slab("quay", 0, 0), crossing = slab("flyover", 0, 90);
  assert(canTurn(buildDrivingMap([street, crossing]), street.id, crossing.id));
  crossing.position[1] += 10;
  const stacked = buildDrivingMap([street, crossing]);
  assert(!canTurn(stacked, street.id, crossing.id));
  for (const [y, id] of [[0, street.id], [10, crossing.id]]) {
    assert.equal(stacked.lanes[locateLane(stacked, {x:0,z:0,y}).lane].road, id);
  }
});
test("moving or removing a rotated barrier reopens only the affected lane", () => {
  const pavement=slab("street",0,0);
  const barrier=colliderBox("closure","barrier",[2.4,0,0],[1.8,1.1,.4],"#555555",35);
  assert.equal(buildDrivingMap([pavement,barrier]).lanes.length,1);
  assert.equal(buildDrivingMap([pavement,barrier],new Set([barrier.id])).lanes.length,2);
  barrier.position[1]=6;
  assert.equal(buildDrivingMap([pavement,barrier]).lanes.length,2);
});
test("native one-way asphalt rotates with the placement and obeys the editor override", () => {
  const asset = roadAsset("road_narrow");
  const o = colliderBox("oneway", "road-kit", [4, 2, 3], asset.size, "#555555", 90);
  o.road = newRoad(asset);
  for (const [flow, sign] of [["source", -1], ["one-way-reverse", 1]]) {
    o.road.variant.flow = flow;
    const g = buildDrivingMap([o]);
    assert.equal(g.lanes.length, 1);
    const lane = g.lanes[0];
    assert.equal(Math.sign(lane.end.x - lane.start.x), sign);
    assert.equal(lanePath(g, {lane:0,t:.8}, {lane:0,t:.2}), null);
  }
  o.road.variant.flow = "two-way";
  assert.equal(buildDrivingMap([o]).lanes.length, 2);
  o.road.collision.surface = false;
  assert.equal(buildDrivingMap([o]).lanes.length, 0);
});
test("a rotated rising highway bend follows both sockets and the curved deck", () => {
  const id = "kit-highway_43_ramp_bend89_rise20", asset = kitAsset(id);
  const o = colliderBox("viaduct", id, [12, 20, -7], asset.size.map(n => n*1.2), "#555555", 38);
  const graph = buildDrivingMap([o]);
  const ends = asset.sockets.map(s => worldSocket(o,asset,s).position);
  for (const [x,y,z] of ends) assert(graph.junctions.some(p => distance(p,{x,y,z}) < .06));
  assert(graph.junctions.length > 4);
  const [a,b] = ends;
  const horizontal = Math.hypot(b[0]-a[0],b[2]-a[2]);
  assert(graph.junctions.some(p => Math.abs((p.x-a[0])*(b[2]-a[2])-(p.z-a[2])*(b[0]-a[0]))/horizontal > 4));
  assert(Math.abs(b[1]-a[1]) > 10);
});
test("trolley track stays continuous around a graded underground curve and separate from streets", () => {
  const points = presetPath(48, 45, [0,-7,0], 0, 8);
  const doc = excavateRoute(emptyLayout("tunnel"), {kind:"trolley-tunnel", points, width:4,
    height:5, depth:3, resolution:2, rails:true, waterfall:false}).doc;
  const beds = doc.objects.filter(o => o.piece === "trolley-track");
  assert.equal(beds.length, points.length - 1);
  assert(doc.objects.some(o => o.piece === "excavated-tunnel-roof" && o.solid));
  assert(doc.objects.filter(o => o.piece === "trolley-rail").every(o => !o.solid));
  const start = {lane:0,t:0}, end = {lane:(beds.length-1)*2,t:1};
  assert.equal(lanePath(buildDrivingMap(beds), start, end).length, beds.length);
  beds[2].position[1] += 5;
  assert.equal(lanePath(buildDrivingMap(beds), start, end), null);
  const exchange = buildDrivingMap(installed("harbor_exchange").objects);
  assert(exchange.lanes.some(l => l.mode === "trolley"));
  assert(exchange.lanes.every(l => l.next.every(i => exchange.lanes[i].mode === l.mode)));
  const street = slab("street", -7, 90);
  const mixed = buildDrivingMap([beds[0], street]);
  assert(!canTurn(mixed, beds[0].id, street.id));
});
test("the harbor pilot steers through a complete lap and rejects a missing span", () => {
  const doc = installed("harbor_gate"), map = buildDrivingMap(doc.objects);
  assert.equal(layoutCircuit(doc), quayCircuit);
  const circuit = bindCircuit(map, doc.objects, quayCircuit);
  assert(circuit && circuit.metres > 1000);
  assert.deepEqual(circuit.points.at(-1), circuit.points[0]);
  assert.equal(bindCircuit(buildDrivingMap(doc.objects,new Set(["kit-east-span"])),doc.objects,quayCircuit),null);
  assertPilotLap(circuit);
  assertPilotLap(circuit,true);
});
function assertPilotLap(circuit, paced=false) {
  const course = pilotCourse(circuit,paced), car = startPilot(course);
  let peak=0, braking=false;
  let metres=0, maxError=0, finished=false;
  // Allow the inspection driver to cover longer generated routes at 10 m/s.
  const seconds = Math.max(180,Math.ceil(course.length/10));
  for (let frame=0; frame<60*seconds; frame++) {
    const input=driveLane(course,car,metres);
    peak=Math.max(peak,car.speed);
    braking ||= input.brake>0;
    metres=input.metres;
    const lane=course.sample(metres);
    maxError=Math.max(maxError,Math.hypot(car.x-lane.x,car.z-lane.z));
    if (input.finished) { finished=true; break; }
    previewStep(car,input,1/60);
  }
  assert(finished);
  if (paced) {
    assert(peak>28 && braking && course.pace.braking.length>0);
  } else {
    assert(peak<=13 && course.pace===null);
  }
  assert(maxError<1.2, "tracking error in metres: " + maxError);
}
test("the Alpine pilot follows the complete crossing and every ridge bend back to the grid", () => {
  for (const [seed,biome,levels] of [[0,"hills",1],[41,"forest",2],[0xffffffff,"desert",2]]) {
    const doc = alpineCircuit({seed,biome,levels,flicker:true});
    const graph = buildDrivingMap(doc.objects), course = layoutCircuit(doc);
    const track = bindCircuit(graph, doc.objects, course);
    assert(track && track.metres > 2150, String(seed));
    assert.deepEqual(track.points.at(-1), track.points[0]);
    const roads = track.lanes.map(i => graph.lanes[i].road);
    const bends = doc.objects.map(o => o.id).filter(id => id.startsWith("alpine-road-"));
    assert.deepEqual(roads.filter((r,i) => r !== roads[i-1]), [
      "viaduct","descent","bore","evacuation","ascent",...bends,"alpine-junction","viaduct",
    ]);
    assertPilotLap(track);
    assertPilotLap(track,true);
  }
});
test("Summit Ridge Loop drives every trail segment and the garage turn in both directions", () => {
  for (const [seed,biome,levels] of [[0,"hills",1],[41,"forest",2],[0xffffffff,"desert",2]]) {
    const doc = mountainPass({seed,biome,levels,flicker:true,ridgeLoop:true});
    const graph = buildDrivingMap(doc.objects), course = layoutCircuit(doc);
    assert.equal(course.name, "Summit Ridge Loop");
    const roads = ["viaduct","descent","bore","evacuation","ascent","city-crossing",
      "summit-bend","summit-ridge","summit-runout","garage-0-turn-E","viaduct"];
    assert.deepEqual(course.roads, roads);
    for (const reverse of [false,true]) {
      const objects = reverse ? doc.objects.map(o => o.id === course.start ? {...o,yaw:o.yaw+180} : o) : doc.objects;
      const order = reverse ? roads.toReversed() : roads;
      const track = bindCircuit(graph, objects, {...course,roads:order});
      assert(track && track.metres > 1600, biome);
      if (!reverse) {
        assert.equal(doc.spawns.length, 2);
        for (const {position:[x,,z],yaw} of doc.spawns) {
          assert.equal(yaw, 0);
          assert(z < track.points[0].z);
          assert(Math.abs(track.points[0].x - x) < 1, "garage exit must stay on the GPS side of the divider");
        }
        const turn = track.points.filter(p => p.x >= -7 && p.z < -210);
        assert(turn.length >= 4);
        assert(turn.every((p,i) => p.x <= -1.5 && (!i || p.z >= turn[i-1].z - .001)),
          "garage return must turn forward on the outbound side of the bridge divider");
      }
      assert.deepEqual(track.points.at(-1), track.points[0]);
      const route = track.lanes.map(i => graph.lanes[i].road);
      assert.deepEqual(route.filter((r,i) => r !== route[i-1]), order);
      for (const o of objects.filter(o => o.terrain?.trail)) {
        assert.equal(route.filter(r => r === o.id).length, o.terrain.points.length/3-1);
      }
      assertPilotLap(track,true);
    }
  }
});
test("Summit Crossing stays open-ended without a return and a damaged loop cannot take a shortcut", () => {
  const recipe = {seed:41,biome:"forest",levels:2,flicker:false};
  assert.equal(layoutCircuit(mountainPass(recipe)), null);
  const doc = mountainPass({...recipe,ridgeLoop:true});
  for (const id of ["viaduct","bore","city-crossing","summit-ridge","garage-0-turn-E"]) {
    const graph = buildDrivingMap(doc.objects, new Set([id]));
    assert.equal(bindCircuit(graph, doc.objects, layoutCircuit(doc)), null, id);
  }
  for (const id of ["summit-bend","summit-start"]) {
    const objects = doc.objects.filter(o => o.id !== id);
    assert.equal(bindCircuit(buildDrivingMap(objects), objects, layoutCircuit({...doc,objects})), null, id);
  }
});
test("fast laps carry speed over the eased shoulder and brake before the bottom of the descent", () => {
  const doc = alpineCircuit({seed:41,biome:"forest",levels:2,flicker:true});
  const track = bindCircuit(buildDrivingMap(doc.objects),doc.objects,layoutCircuit(doc));
  const course = pilotCourse(track,true);
  const flat = pilotCourse({...track, points:track.points.map(p=>({...p,y:0}))},true);
  // The first 225 m are level. The gentler descent moves braking into the approach.
  const target = course.pace.target;
  assert.equal(target(225),40);
  assert(target(225)>target(295) && target(295)>target(330));
  assert(target(330)<37 && flat.pace.target(330)===40);
  assert.equal(target(0),target(course.length));
  const car = {...course.sample(295),yaw:0,speed:39};
  assert(driveLane(course,car,295).brake>0);
  assert.equal(driveLane(flat,car,295).brake,0);
  // Move the stripe forward so the same approach spans the lap boundary.
  const cut=track.points.findIndex(p=>p.z>120);
  const rotated=pilotCourse({...track,points:[...track.points.slice(cut),...track.points.slice(1,cut+1)]},true);
  assert(Math.abs(rotated.pace.target(rotated.length-(track.points[cut].z+200-295))-target(295))<.5);
});
test("removing a bend cannot shorten the Alpine circuit", () => {
  const doc = alpineCircuit({seed:41,biome:"forest",levels:1,flicker:false});
  doc.objects = doc.objects.filter(o => o.id !== "alpine-road-12");
  assert.equal(bindCircuit(buildDrivingMap(doc.objects),doc.objects,layoutCircuit(doc)),null);
});
test("frontage respects supported land, existing reservations and spawn clearances", () => {
  const doc=installed("harbor_gate"), lots=streetFrontage(doc,true);
  assert(lots.length>1);
  assert.deepEqual(streetFrontage(doc,true),lots);
  assert.equal(lots.filter(o=>o.piece==="housing-plot").length,1);
  const next=streetFrontage({...doc,objects:[...doc.objects,...lots]},true);
  assert(!next.some(o=>o.piece==="housing-plot" || lots.some(p=>p.id===o.id)));
  assert.deepEqual(streetFrontage({...doc,objects:doc.objects.filter(o=>o.piece!=="coastal-land")},false),[]);
  const occupied={...doc,spawns:[{id:"home",position:lots[0].position,yaw:0,team:"red"}]};
  assert(!streetFrontage(occupied,true).some(o=>o.id===lots[0].id));
});

import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { setTimeout as pause } from "node:timers/promises";
import { districtPlaces } from "../../frontend/src/navigation/lanes/districtPlaces.ts";
import { drivingDirections } from "../../frontend/src/navigation/lanes/drivingDirections.ts";
import { driveLane, pilotCourse } from "../../frontend/src/navigation/lanes/lanePilot.ts";
import { liveDrivingMap } from "../../frontend/src/navigation/lanes/liveDrivingMap.ts";
import { parseLayout } from "../../frontend/src/worldBuilder/document/layoutDocument.ts";
import { colliderBox } from "../../frontend/src/worldBuilder/generation/excavation.ts";
import { excavationRun } from "../../frontend/src/worldBuilder/generation/excavationProfile.ts";
import { mapExport, parseMapText } from "../../frontend/src/worldBuilder/document/mapDocument.ts";
import { geoDefault, geographicDistrict } from "../../frontend/src/worldBuilder/generation/geoDistrict.ts";
import { previewWestRidge, westRidgeId } from "../../frontend/src/worldBuilder/generation/westRidge.ts";
import { lakeMap } from "../../frontend/src/worldBuilder/generation/lakeAster.ts";
import { binary, observedVehicle, spawnGroundedPair, withDrivers } from "./driver-fixture.mjs";

function pose(car) {
  const [x,y,z] = car.position;
  const [i,j,k,w] = car.rotation;
  return {x,y,z,yaw:Math.atan2(2*(i*k+j*w),1-2*(i*i+j*j)),speed:car.speed};
}

// Use the actual solid boxes so a grounded tire on the surrounding dirt or
// sidewalk cannot satisfy the replay's pavement check.
function streetFootprints(layout) {
  const pavement = layout.objects.filter(o => o.piece === "excavated-road" || o.id.startsWith("geo-junction-") || o.id.startsWith("west-ridge-junction-"));
  return pavement.map(o => {
    const part = o.parts[0], a = o.yaw*Math.PI/180;
    const c = Math.cos(a), s = Math.sin(a);
    return ([x,,z]) => {
      const dx = x-o.position[0], dz = z-o.position[2];
      return Math.abs(dx*c-dz*s - part.position[0]*o.size[0]) <= part.size[0]*o.size[0]/2 + .03
        && Math.abs(dx*s+dz*c - part.position[2]*o.size[2]) <= part.size[2]*o.size[2]/2 + .03;
    };
  });
}

function gpsLeg(map, car, destination) {
  const p = pose(car);
  const points = drivingDirections(map, p, p.yaw, destination);
  assert.ok(points && points.length > 1, "GPS must find a legal approach to " + destination.name);
  const course = pilotCourse({points});
  assert.ok(course.length > 100, destination.name + " must be in the other district");
  return {course, metres:0, checkpoint:0, lastAdvance:Date.now(), name:destination.name};
}

async function saveAndReopen(owner, world_id, document) {
  const map = document.map_id;
  await owner.ok("mode_join", {mode:"editor", hero:"brz", map});
  await owner.ok("editor_apply", {world_id, document});
  await owner.ok("mode_leave");
  await owner.ok("mode_join", {mode:"editor", hero:"brz", map});
  const saved = await owner.ok("editor_document_get", {world_id, map});
  assert.deepEqual(saved.document.authored_layout, document.authored_layout, "Reopening the saved world must preserve the layout");
  await owner.ok("mode_leave");
  return saved.document;
}

async function reviseAndReopen(owner, world_id, saved, layout) {
  // A full leave/reopen cycle sends six commands. Let the previous save clear
  // the live socket's twelve-command, ten-second window before saving again.
  await pause(10000);
  return saveAndReopen(owner, world_id, JSON.parse(mapExport({...saved, authored_layout:layout})));
}

function gpsDestination(graph, id) {
  const place = districtPlaces(graph).find(p => p.placeId === id);
  assert.ok(place, "Missing saved GPS destination: " + id);
  return place;
}

async function driveStops(t, drivers, world_id, document, stopIds, crossings = []) {
  const graph = liveDrivingMap(document, "", null, null);
  const streets = streetFootprints(document.authored_layout);
  const stops = stopIds.map(id => gpsDestination(graph, id));
  const ridgeEntranceZ = crossings.length ? crossingGeometry(document.authored_layout, pacificCrossing).mid[2] : -Infinity;
  let ridgePeakSpeed = 0;
  await spawnGroundedPair(drivers, world_id, document.map_id);
  const itineraries = drivers.map(driver => [gpsLeg(graph, driver.vehicle(), stops[0])]);
  const crossingViews = drivers.map(() => [new Set(), new Set()]);
  const ticks = drivers.map(() => new Set());
  let maxOffset = 0, minClearance = Infinity, maxClearance = -Infinity;
  let lowRoad = Infinity, highRoad = -Infinity;
  const returned = new Set();
  const observed = drivers.map(() => [new Set(),new Set()]);
  let sequence = 0;
  const deadline = Date.now() + (crossings.length ? 155000 : 125000) * stops.length;
  while (Date.now() < deadline && returned.size < drivers.length) {
    sequence++;
    for (const [i, driver] of drivers.entries()) {
      const legs = itineraries[i], leg = legs.at(-1);
      if (returned.has(i)) continue;
      for (const [j, observer] of drivers.entries()) {
        const car = observedVehicle(observer, driver), p = pose(car);
        const progress = driveLane(leg.course, p, Math.max(0, leg.metres - 5));
        const center = leg.course.sample(progress.metres);
        const at = driver.self() + " towards " + leg.name + " at " + JSON.stringify(car.position)
          + ", path " + leg.metres.toFixed(1) + "/" + leg.course.length.toFixed(1) + ", speed " + p.speed.toFixed(1);
        // The through lane is 4.5 m wide. A physical BRZ can swing past its
        // center when making a right angle on the square junction apron.
        const offset = Math.hypot(p.x-center.x,p.z-center.z);
        maxOffset = Math.max(maxOffset, offset);
        if (p.z < ridgeEntranceZ) ridgePeakSpeed = Math.max(ridgePeakSpeed, p.speed);
        lowRoad = Math.min(lowRoad, center.y);
        highRoad = Math.max(highRoad, center.y);
        minClearance = Math.min(minClearance, p.y-center.y);
        maxClearance = Math.max(maxClearance, p.y-center.y);
        ticks[j].add(observer.latest.get("snapshot").data.tick);
        if (crossings[legs.length-1]?.(p)) crossingViews[j][i].add(legs.length);
        assert.ok(offset < 4.5, "Left GPS route: " + at);
        for (const wheel of car.wheels) {
          assert.ok(streets.some(contains => contains(wheel.position)), "Tire left street pavement: " + at);
        }
        assert.ok(p.y-center.y > .5 && p.y-center.y < 1.25, "Incorrect chassis clearance: " + at);
        assert.equal(car.wheels.filter(wheel => wheel.grounded).length, 4, "Lost contact: " + at);
        if (Math.hypot(p.x-leg.course.spans.at(-1).b.x,p.z-leg.course.spans.at(-1).b.z) < 3) {
          observed[j][i].add(legs.length);
        }
      }
      const car = driver.vehicle(), p = pose(car), c = driveLane(leg.course, p, leg.metres);
      leg.metres = c.metres;
      if (leg.metres - leg.checkpoint > 1) {
        leg.checkpoint = leg.metres;
        leg.lastAdvance = Date.now();
      }
      assert.ok(Date.now() - leg.lastAdvance < 20000, "BRZ stalled towards " + leg.name
        + " at " + JSON.stringify(car.position) + ", progress " + leg.metres.toFixed(1)
        + "/" + leg.course.length.toFixed(1) + ", speed " + car.speed.toFixed(1));
      const remaining = leg.course.length - leg.metres;
      // Pull up to the curb before requesting the trip back. The outbound
      // GPS leg ends just before a junction, so its pilot cannot see the return turn.
      // Approach the steep residential streets and pedestrian square at 20 km/h.
      // Begin braking on the existing street before reaching the entrance slab.
      const localLimit = p.z < ridgeEntranceZ+25 ? 20/3.6 : Infinity;
      const approachSpeed = Math.min(localLimit, Math.sqrt(4 * Math.max(.2,remaining)));
      let throttle = c.throttle, brake = c.brake;
      if (car.speed > approachSpeed) { throttle = 0; brake = Math.max(brake,Math.min(1,(car.speed-approachSpeed)*.55)); }
      if (c.finished) {
        if (legs.length < stops.length) legs.push(gpsLeg(graph, car, stops[legs.length]));
        else returned.add(i);
      }
      driver.send({type:"input", seq:sequence, dt:1/30, throttle, brake,
        steer:Math.max(-1, Math.min(1, -c.steering*.68/.6)), handbrake:0, vehicleMask:1, playerMask:0});
    }
    await pause(33);
  }
  assert.equal(returned.size, 2, "Round trip timed out: " + JSON.stringify(itineraries.map(legs => {
    const leg = legs.at(-1); return [leg.name, Math.round(leg.metres), Math.round(leg.course.length)];
  })));
  for (const views of observed) for (const visits of views) {
    assert.deepEqual([...visits], stops.map((_, i) => i+1), "Each observer must see each car reach every stop in order");
  }
  if (crossings.length) for (const views of crossingViews) for (const visits of views) {
    const expected = crossings.flatMap((crossing, i) => crossing ? [i+1] : []);
    assert.deepEqual([...visits], expected, "Each client must see both cars traverse the expected crossing on each library leg");
  }
  if (crossings.length) t.diagnostic(`Residential speed target 20 km/h, peak observed beyond the entrance ${(ridgePeakSpeed*3.6).toFixed(1)} km/h`);
  t.diagnostic(`Observed ${ticks.map(set => set.size).join("/")} distinct physics snapshots per socket, max GPS offset ${maxOffset.toFixed(2)} m, chassis clearance ${minClearance.toFixed(2)}–${maxClearance.toFixed(2)} m, road elevations ${lowRoad.toFixed(2)}–${highRoad.toFixed(2)} m`);
  for (const [i,legs] of itineraries.entries()) t.diagnostic("BRZ " + (i+1) + " GPS legs: "
    + legs.map(leg => Math.round(leg.course.length) + " m to " + leg.name).join(", "));
}

const skip = !binary && "Set AVENSKY_TEST_GAME_BIN to the built staging-capable server";
const shipId = "waterfront-big-e", depotId = "geo-block-2-landmark", libraryId = "west-ridge-library";

async function savedWaterfront(connect, document) {
  const layout = document.authored_layout;
  const drivers = [await connect("DepotDriver","female"), await connect("PierDriver","male")];
  const owner = drivers[0];
  const {world_id} = await owner.ok("world_create", {name:layout.title, map:layout.map_id, listed:true});
  const saved = await saveAndReopen(owner, world_id, document);
  return {drivers, owner, world_id, saved};
}

test("Two BRZs follow GPS from the saved Depot Quarter to the museum ship and back", {
  skip, timeout: 280000,
}, async t => withDrivers(async connect => {
  const {layout, description} = geographicDistrict({...geoDefault, waterfront:true});
  const {drivers, world_id, saved} = await savedWaterfront(connect, JSON.parse(mapExport(lakeMap(layout, description))));
  await driveStops(t, drivers, world_id, saved, [shipId, depotId]);
}));

const harborCrossing = "west-ridge-harbor-road-0", pacificCrossing = "west-ridge-pacific-road-0";

function crossingGeometry(layout, id) {
  const road = layout.objects.find(o => o.id === id);
  assert.ok(road, "Missing crossing " + id);
  const {a, b, width} = excavationRun(road);
  const mid = a.map((n, i) => (n+b[i])/2);
  const angle = Math.atan2(b[0]-a[0], b[2]-a[2]);
  const c = Math.cos(angle), s = Math.sin(angle);
  const atMidpoint = p => Math.abs((p.x-mid[0])*s + (p.z-mid[2])*c) < 2
    && Math.abs((p.x-mid[0])*c - (p.z-mid[2])*s) <= width/2;
  return {mid, width, angle, atMidpoint};
}

async function waterfrontSource() {
  const path = process.env.AVENSKY_TEST_WATERFRONT_LAYOUT;
  if (path) {
    const layout = parseLayout(JSON.parse(await readFile(path, "utf8")));
    return JSON.parse(mapExport(lakeMap(layout, "Saved Depot Quarter waterfront")));
  }
  const installed = new URL("../../avenlab-server/src/assets/blocks/west_ridge_waterfront_colliders.json", import.meta.url);
  return parseMapText(await readFile(installed, "utf8"), "west_ridge_waterfront");
}

test("Free Drive loads the installed West Ridge Waterfront spawns before any editor save", {
  skip, timeout: 45000,
}, async () => withDrivers(async connect => {
  const map = "west_ridge_waterfront";
  const source = new URL("../../avenlab-server/src/assets/blocks/west_ridge_waterfront_colliders.json", import.meta.url);
  const {authored_layout:layout} = parseMapText(await readFile(source, "utf8"), map);
  const drivers = [await connect("RidgeDriver", "female"), await connect("HarborDriver", "male")];
  const {world_id} = await drivers[0].ok("world_create", {map, name:layout.title, listed:true});
  await spawnGroundedPair(drivers, world_id, map);
  for (const observer of drivers) {
    const occupied = new Set();
    for (const driver of drivers) {
      const [x, y, z] = observedVehicle(observer, driver).position;
      const spawn = layout.spawns.find(({position:[sx, sy, sz]}) =>
        Math.hypot(sx - x, sz - z) < 3 && y - sy > .5 && y - sy < 1.25);
      assert.ok(spawn, "Both drivers must start on the installed waterfront pavement at " + JSON.stringify([x, y, z]));
      occupied.add(spawn.team);
    }
    assert.equal(occupied.size, 2, "Both clients must see the two distinct authored starts");
  }
}));

async function savedLibrarySquare(connect) {
  const fixture = await savedWaterfront(connect, await waterfrontSource());
  const base = fixture.saved.authored_layout;
  if (base.groups?.some(group => group.id === westRidgeId)) return fixture;
  const preview = previewWestRidge(base);
  assert.ok(preview.ok, preview.reason);
  const saved = await reviseAndReopen(fixture.owner, fixture.world_id, fixture.saved, preview.layout);
  return {...fixture, saved};
}

for (const closed of [false, true]) {
  test(`Two BRZs drive from the saved waterfront to West Ridge Library Square and back ${closed ? "with Harbor Ridge Drive barricaded" : "with both crossings open"}`, {
    skip, timeout: 510000,
  }, async t => withDrivers(async connect => {
    const {drivers, owner, world_id, saved} = await savedLibrarySquare(connect);
    let document = saved;
    const roadCount = (doc, id) => liveDrivingMap(doc, "", null, null).lanes.filter(lane => lane.road === id).length;
    assert.equal(roadCount(document, harborCrossing), 2);
    assert.equal(roadCount(document, pacificCrossing), 2);
    if (closed) {
      const {mid, width, angle} = crossingGeometry(document.authored_layout, harborCrossing);
      const barrier = colliderBox("test-harbor-barricade", "barrier", mid, [width+1, 1, 1], "#f58238", angle*180/Math.PI);
      const blocked = {...document.authored_layout, objects:[...document.authored_layout.objects, barrier]};
      document = await reviseAndReopen(owner, world_id, document, blocked);
      assert.equal(roadCount(document, harborCrossing), 0, "The saved barricade must close both lanes");
      assert.equal(roadCount(document, pacificCrossing), 2, "Both lanes on the alternate crossing must remain open");
    }
    const pacific = crossingGeometry(document.authored_layout, pacificCrossing).atMidpoint;
    const harbor = crossingGeometry(document.authored_layout, harborCrossing).atMidpoint;
    await driveStops(t, drivers, world_id, document, [shipId, libraryId, shipId], [null, pacific, closed ? pacific : harbor]);
  }));
}

test("A driver exits a parked BRZ and walks from the West Ridge GPS curb to the library doorstep", {
  skip, timeout: 110000,
}, async t => withDrivers(async connect => {
  const {drivers, owner, world_id, saved} = await savedLibrarySquare(connect);
  const layout = saved.authored_layout;
  const stop = gpsDestination(liveDrivingMap(saved, "", null, null), libraryId);
  const entry = layout.objects.find(o => o.id === "west-ridge-library-entrance");
  // Only this test fixture parks both cars by the curb before the real exit.
  // The two driving cases above use the world's original spawns.
  const spawns = layout.spawns.map((s, i) => ({...s, position:[stop.x + (i ? 16 : -8), stop.y, stop.z], yaw:90}));
  const document = await reviseAndReopen(owner, world_id, saved, {...layout, spawns});
  await spawnGroundedPair(drivers, world_id, document.map_id);
  const [driver, observer] = drivers;
  const reply = driver.wait(p => p.type === "hub_result" && p.request === 1);
  driver.send({type:"hub_interact", world_id, request:1});
  const ack = await reply;
  assert.equal(ack.walking, true, ack.message);
  await driver.wait(p => p.type === "hub_actors" && driver.feet()?.grounded && !driver.feet().transition, 45000);
  await driver.walkTo(world_id, stop.x, driver.feet().feet[2]);
  await driver.walkTo(world_id, stop.x, stop.z);
  await driver.walkTo(world_id, entry.position[0], entry.position[2]);
  const atDoor = actor => actor.id === driver.self() && actor.grounded && !actor.transition &&
    Math.hypot(actor.feet[0] - entry.position[0], actor.feet[2] - entry.position[2]) < .4 &&
    Math.abs(actor.feet[1] - entry.position[1] - entry.size[1]) < .1;
  const seen = await observer.wait(p => p.type === "hub_actors" && p.actors.some(atDoor));
  t.diagnostic(`Second client saw the walker grounded at the library doorstep on tick ${seen.tick}.`);
}));

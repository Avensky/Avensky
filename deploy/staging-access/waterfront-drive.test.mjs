import assert from "node:assert/strict";
import test from "node:test";
import { setTimeout as pause } from "node:timers/promises";
import { districtPlaces } from "../../frontend/src/navigation/lanes/districtPlaces.ts";
import { drivingDirections } from "../../frontend/src/navigation/lanes/drivingDirections.ts";
import { driveLane, pilotCourse } from "../../frontend/src/navigation/lanes/lanePilot.ts";
import { liveDrivingMap } from "../../frontend/src/navigation/lanes/liveDrivingMap.ts";
import { mapExport } from "../../frontend/src/worldBuilder/document/mapDocument.ts";
import { geoDefault, geographicDistrict } from "../../frontend/src/worldBuilder/generation/geoDistrict.ts";
import { lakeMap } from "../../frontend/src/worldBuilder/generation/lakeAster.ts";
import { binary, observedVehicle, spawnGroundedPair, withDrivers } from "./driver-fixture.mjs";

function pose(car) {
  const [x,y,z] = car.position;
  const [i,j,k,w] = car.rotation;
  return {x,y,z,yaw:Math.atan2(2*(i*k+j*w),1-2*(i*i+j*j)),speed:car.speed};
}

function gpsLeg(map, car, destination) {
  const p = pose(car);
  const points = drivingDirections(map, p, p.yaw, destination);
  assert.ok(points && points.length > 1, "GPS must find a legal approach to " + destination.name);
  const course = pilotCourse({points});
  assert.ok(course.length > 100, destination.name + " must be in the other district");
  return {course, metres:0, checkpoint:0, lastAdvance:Date.now(), name:destination.name};
}

test("Two BRZs follow GPS from the saved Depot Quarter to the museum ship and back", {
  skip: !binary && "Set AVENSKY_TEST_GAME_BIN to the built staging-capable server",
  timeout: 280000,
}, async t => withDrivers(async connect => {
  const {layout, description} = geographicDistrict({...geoDefault, waterfront:true});
  const map = layout.map_id;
  const document = JSON.parse(mapExport(lakeMap(layout, description)));
  const drivers = [await connect("DepotDriver","female"), await connect("PierDriver","male")];
  const owner = drivers[0];
  const {world_id} = await owner.ok("world_create", {name:"Depot and Waterfront", map, listed:true});
  await owner.ok("mode_join", {mode:"editor", hero:"brz", map});
  await owner.ok("editor_apply", {world_id, document});
  await owner.ok("mode_leave");
  await owner.ok("mode_join", {mode:"editor", hero:"brz", map});
  const saved = await owner.ok("editor_document_get", {world_id, map});
  assert.deepEqual(saved.document.authored_layout, document.authored_layout, "Reopening the saved world must preserve the layout");
  await owner.ok("mode_leave");

  const graph = liveDrivingMap(saved.document, "", null, null);
  const places = districtPlaces(graph);
  const ship = places.find(place => place.placeId === "waterfront-big-e");
  const depot = places.find(place => place.placeId === "geo-block-2-landmark");
  assert.ok(ship && depot, "Both districts need live GPS destinations on reopening");
  await spawnGroundedPair(drivers, world_id, map);
  const itineraries = drivers.map(driver => [gpsLeg(graph, driver.vehicle(), ship)]);
  const returned = new Set();
  const observed = drivers.map(() => [new Set(),new Set()]);
  let sequence = 0;
  const deadline = Date.now() + 245000;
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
        assert.ok(Math.hypot(p.x-center.x,p.z-center.z) < 3, "Left GPS lane: " + at);
        assert.ok(p.y-center.y > .5 && p.y-center.y < 1.25, "Incorrect chassis clearance: " + at);
        assert.equal(car.wheels.filter(wheel => wheel.grounded).length, 4, "Lost contact: " + at);
        if (Math.hypot(p.x-leg.course.spans.at(-1).b.x,p.z-leg.course.spans.at(-1).b.z) < 3) {
          observed[j][i].add(leg.name);
        }
      }
      const car = driver.vehicle(), c = driveLane(leg.course, pose(car), leg.metres);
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
      const approachSpeed = Math.sqrt(4 * Math.max(.2,remaining));
      let throttle = c.throttle, brake = c.brake;
      if (car.speed > approachSpeed) { throttle = 0; brake = Math.max(brake,Math.min(1,(car.speed-approachSpeed)*.55)); }
      if (c.finished) {
        if (legs.length === 1) legs.push(gpsLeg(graph, car, depot));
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
    assert.deepEqual([...visits], [ship.name,depot.name], "Each observer must see each car reach both destinations");
  }
  for (const [i,legs] of itineraries.entries()) t.diagnostic("BRZ " + (i+1) + " GPS legs: "
    + legs.map(leg => Math.round(leg.course.length) + " m to " + leg.name).join(", "));
}));

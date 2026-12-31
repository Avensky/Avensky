import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { setTimeout as pause } from "node:timers/promises";
import { districtPlaces } from "../../frontend/src/navigation/lanes/districtPlaces.ts";
import { drivingDirections } from "../../frontend/src/navigation/lanes/drivingDirections.ts";
import { driveLane, pilotCourse } from "../../frontend/src/navigation/lanes/lanePilot.ts";
import { liveDrivingMap } from "../../frontend/src/navigation/lanes/liveDrivingMap.ts";
import { binary, observedVehicle, spawnGroundedPair, withDrivers } from "./driver-fixture.mjs";

function pose(car) {
  const [x, y, z] = car.position, [i, j, k, w] = car.rotation;
  return {x, y, z, yaw:Math.atan2(2*(i*k+j*w), 1-2*(i*i+j*j)), speed:car.speed};
}

test("Drive the installed Lake Aster GPS route and park at the overlook on both clients", {
  skip: !binary && "Set AVENSKY_TEST_GAME_BIN to the built game server", timeout: 195000,
}, async t => withDrivers(async connect => {
  const document = JSON.parse(await readFile(new URL("../../avenlab-server/src/assets/blocks/lake_aster_colliders.json", import.meta.url)));
  const graph = liveDrivingMap(document, "", null, null);
  const stop = districtPlaces(graph).find(p => p.placeId === "aster-overlook");
  assert.ok(stop?.parkingBayId, "Overlook must be a routable parking bay");
  const users = [await connect("LakeDriver", "female"), await connect("LakeObserver", "male")];
  const {world_id} = await users[0].ok("world_create", {map:document.map_id, name:"Lake Aster drive", listed:true});
  await spawnGroundedPair(users, world_id, document.map_id);

  // Take the lead car. The other BRZ stays at its original start as the
  // independent observer instead of blocking this single-lane approach.
  const starts = users.map(driver => {
    const p = pose(driver.vehicle());
    assert.ok(document.authored_layout.spawns.some(({position:[x,y,z]}) =>
      Math.hypot(p.x-x,p.z-z) < 3 && Math.abs(p.y-y-.85) < .4), "Actual installed start pad");
    const points = drivingDirections(graph, p, p.yaw, stop);
    assert.ok(points?.length > 2);
    return {driver, course:pilotCourse({points})};
  }).sort((a, b) => a.course.length - b.course.length);
  const [{driver, course}, {driver:observer}] = starts;
  assert.ok(course.length > 100);
  let metres = 0, seq = 0, parked = false, consecutive = 0, lastTick;
  const finish = Date.now() + 165000, sampleTicks = new Set();
  while (Date.now() < finish) {
    const p = pose(driver.vehicle()), control = driveLane(course, p, metres);
    metres = control.metres;
    const remaining = course.length - metres;
    // Slow before the final turn off the through lane. Braking at the
    // destination proves the BRZ can settle on the actual gravel surface.
    const speed = Math.min(remaining < 18 ? 3.4 : 8, Math.sqrt(2.3 * Math.max(.1, remaining)));
    parked ||= control.finished;
    const throttle = parked || p.speed > speed ? 0 : control.throttle;
    const brake = parked ? 1 : Math.max(control.brake, Math.min(1, (p.speed-speed)*.6));
    driver.send({type:"input", seq:++seq, dt:1/30, throttle, brake,
      steer:Math.max(-1, Math.min(1, -control.steering*.68/.6)), handbrake:0, vehicleMask:1, playerMask:0});
    const tick = observer.latest.get("snapshot").data.tick;
    const remote = observedVehicle(observer, driver), remotePose = pose(remote);
    sampleTicks.add(tick);
    const center = course.sample(metres);
    assert.ok(Math.hypot(remotePose.x-center.x,remotePose.z-center.z) < 4.8,
      `Left route at ${metres.toFixed(1)} m: ${remote.position}`);
    const arrived = parked && [driver.vehicle(), remote].every(car => {
      const p = pose(car);
      return p.speed < .35 && car.wheels.every(w => w.grounded)
        && drivingDirections(graph, p, p.yaw, stop)?.length === 1 && Math.hypot(p.x-stop.x,p.z-stop.z) < 1.8;
    });
    if (tick !== lastTick) { consecutive = arrived ? consecutive + 1 : 0; lastTick = tick; }
    if (consecutive >= 5) {
      assert.ok(sampleTicks.size > 30);
      t.diagnostic(`BRZ followed ${course.length.toFixed(1)} m of GPS and stopped at the lake with all four wheels grounded. Observer sampled ${sampleTicks.size} server ticks.`);
      return;
    }
    await pause(33);
  }
  assert.fail(`Overlook drive timed out at ${metres.toFixed(1)}/${course.length.toFixed(1)} m: ${JSON.stringify(pose(driver.vehicle()))}`);
}));

import assert from "node:assert/strict";
import { setTimeout as pause } from "node:timers/promises";
import test from "node:test";
import { driveLane, pilotCourse } from "../../frontend/src/navigation/lanes/lanePilot.ts";
import { emptyLayout } from "../../frontend/src/worldBuilder/document/layoutDocument.ts";
import { mapExport } from "../../frontend/src/worldBuilder/document/mapDocument.ts";
import { lakeMap } from "../../frontend/src/worldBuilder/generation/lakeAster.ts";
import { landSurvey } from "../../frontend/src/worldBuilder/generation/landSurvey.ts";
import { buildCaysAlignment } from "../../frontend/src/worldBuilder/roads/caysNorthAlignment.ts";
import { buildCaysNorthPavement } from "../../frontend/src/worldBuilder/roads/caysNorthPavement.ts";
import grid from "../../frontend/src/worldBuilder/roads/coronadoStreetGrid.json" with { type: "json" };
import { binary, spawnGroundedPair, withDrivers } from "./driver-fixture.mjs";

// Shift both lane meshes and spawn pads by one common horizontal offset to
// fit the ordinary one-district editor. Native Y, geometry and scales survive.
const patch = buildCaysNorthPavement(buildCaysAlignment(grid), 2);
const midpoint = patch.lanes[0].points[Math.floor(patch.lanes[0].points.length / 2)];
const local = ([x, y, z]) => [x - midpoint[0], y, z - midpoint[2]];
const map = "coastal_district";
const courses = patch.lanes.map(lane => pilotCourse({
  points: lane.points.map(point => {
    const [x, y, z] = local(point);
    return { x, y, z };
  }),
}));
const objects = patch.objects.map(object => ({ ...object, position: local(object.position) }));
// The ordinary spawn resolver requires 6 m separation from occupied bays.
const startStations = [3, 10];
const pads = courses.map((course, i) => {
  const start = course.sample(startStations[i]);
  const next = course.sample(startStations[i] + 2);
  return {
    id: i ? "spawn-east-pad" : "spawn-west-pad",
    team: i ? "blue" : "red",
    position: [start.x, start.y, start.z],
    yaw: Math.atan2(next.x - start.x, next.z - start.z) * 180 / Math.PI,
  };
});
const layout = { ...emptyLayout(map), title: "Cays northbound", ground: false, repeat: false, objects, spawns: pads };
const doc = JSON.parse(mapExport(lakeMap(layout, "Generated northbound Cays lane collision check")));
const atLane = doc.authored_layout.objects.map(object => landSurvey([object]));
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

test("both exact Cays lane ribbons survive ordinary editor map export", () => {
  assert.equal(doc.authored_layout.ground, false);
  assert.equal(doc.authored_layout.objects.length, 2);
  for (const [i, course] of courses.entries()) {
    const object = doc.authored_layout.objects[i];
    assert.ok(object.solid && object.terrain.traffic === "one-way" && object.terrain.surface === "firm");
    assert.ok(course.length > 414 && course.length < 425);
    for (let s = 1; s < course.length - 1; s++) {
      const point = course.sample(s);
      assert.ok(Math.abs(point.y - atLane[i](point.x, point.z)) < .04);
      assert.equal(atLane[1 - i](point.x, point.z), undefined);
    }
  }
});

test("two native BRZs drive and stop on the isolated Cays correction", {
  skip: !binary && "Set AVENSKY_TEST_GAME_BIN to the public integration binary",
  timeout: 150000,
}, async t => {
  await withDrivers(async connect => {
    const drivers = [await connect("CaysInner", "male"), await connect("CaysOuter", "female")];
    const { world_id } = await drivers[0].ok("world_create", { map, name: "Cays lane check", listed: true });
    await drivers[0].ok("mode_join", { mode: "editor", map, hero: "brz" });
    await drivers[0].ok("editor_apply", { world_id, document: doc });
    await drivers[0].ok("mode_leave");
    await spawnGroundedPair(drivers, world_id, map);
    const assignment = drivers.map(driver => {
      const [x, , z] = driver.vehicle().position;
      const errors = pads.map(pad => Math.hypot(x - pad.position[0], z - pad.position[2]));
      assert.ok(Math.min(...errors) < 1.5, "BRZ must start on an authored lane");
      return errors[0] < errors[1] ? 0 : 1;
    });
    assert.notEqual(assignment[0], assignment[1]);
    const stats = assignment.map(i => ({
      lane: patch.lanes[i].id, startStation: startStations[i], progress: startStations[i], peakSpeed: 0, maxDeviation: 0, maxWheelError: 0, frames: 0,
    }));
    const lastTick = [-1, -1];
    const deadline = Date.now() + 125000;
    let seq = 0, stoppedAt = 0;
    while (Date.now() < deadline) {
      let finished = true;
      for (const [i, driver] of drivers.entries()) {
        const car = driver.vehicle();
        const lane = assignment[i], course = courses[lane], stat = stats[i];
        assert.ok(car && car.room_id === world_id && car.vehicle_id === "brz");
        assert.equal(car.wheels.filter(w => w.grounded).length, 4, `Lost contact on ${stat.lane} at ${stat.progress} m`);
        for (const wheel of car.wheels) {
          const [x, y, z] = wheel.position;
          const error = Math.abs(y - wheel.radius - atLane[lane](x, z));
          assert.ok(error < .09, `Tire left its lane's triangles at ${stat.progress} m`);
          stat.maxWheelError = Math.max(stat.maxWheelError, error);
        }
        const [x, y, z] = car.position;
        const [qx, qy, qz, qw] = car.rotation;
        const yaw = Math.atan2(2 * (qx*qz + qy*qw), 1 - 2 * (qx*qx + qy*qy));
        const control = driveLane(course, { x, z, yaw, speed: car.speed }, stat.progress);
        assert.ok(control.metres >= stat.progress - 1 && control.metres - stat.progress < 8, "BRZ progress must be continuous");
        stat.progress = Math.max(stat.progress, control.metres);
        const sample = course.sample(stat.progress);
        const deviation = Math.hypot(x - sample.x, z - sample.z);
        assert.ok(deviation < 1.6 && y - sample.y > .45 && y - sample.y < 1.6,
          `Cays ${stat.lane}: chassis deviation ${deviation} at ${stat.progress} m`);
        stat.maxDeviation = Math.max(stat.maxDeviation, deviation);
        stat.peakSpeed = Math.max(stat.peakSpeed, car.speed);
        const tick = driver.latest.get("snapshot").data.tick;
        if (tick !== lastTick[i]) { stat.frames++; lastTick[i] = tick; }
        const remaining = course.length - stat.progress;
        const target = remaining < 5 ? 0 : Math.min(9, Math.sqrt(Math.max(0, remaining - 3) * 4));
        finished &&= remaining < 6 && car.speed < .55;
        driver.send({
          type: "input", seq: seq + 1, dt: 1/30, steer: clamp(-control.steering * .68/.6, -1, 1),
          throttle: car.speed < target ? control.throttle : 0,
          brake: Math.max(control.brake, clamp((car.speed - target) * .5, 0, 1), target === 0 ? 1 : 0),
          handbrake: 0, vehicleMask: 1, playerMask: 0,
        });
      }
      if (finished) {
        if (!stoppedAt) stoppedAt = Date.now();
        if (Date.now() - stoppedAt >= 1000) {
          assert.ok(stats.every(s => s.frames > 80 && s.progress - s.startStation > 400 && s.peakSpeed > 5));
          t.diagnostic(JSON.stringify(stats));
          return;
        }
      } else {
        stoppedAt = 0;
      }
      seq++;
      await pause(33);
    }
    assert.fail("Timed out driving the measured Cays lanes: " + JSON.stringify(stats));
  });
});

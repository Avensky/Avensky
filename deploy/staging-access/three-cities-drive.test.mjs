import assert from "node:assert/strict";
import test from "node:test";
import { setTimeout as pause } from "node:timers/promises";
import { binary, observedVehicle, spawnGroundedPair, withDrivers } from "./driver-fixture.mjs";

const map = "american_three_cities";
const simulationHz = 60;
const departureTicks = 25 * simulationHz;
const wallLimitMs = 60_000;
const districts = {
  red: { name: "West Ridge", startX: -1285, laneZ: 32.5, direction: 1 },
  blue: { name: "Eastbank", startX: 1505, laneZ: 27.5, direction: -1 },
};

async function driveDeparture(driver, observer, district) {
  let sequence = 0;
  const input = (throttle, brake) => driver.send({
    type: "input", seq: ++sequence, dt: 1 / 30, throttle, brake,
    steer: 0, handbrake: 0, vehicleMask: 1, playerMask: 0,
  });
  const initial = driver.vehicle();
  assert.ok(Math.abs(initial.position[0] - district.startX) < 1, district.name + " spawn X");
  assert.ok(Math.abs(initial.position[2] - district.laneZ) < 1, district.name + " spawn Z");
  const started = performance.now();
  const sockets = [driver, observer];
  const startTicks = sockets.map(socket => socket.latest.get("snapshot").data.tick);
  let peakSpeed = 0;
  const progress = (cars, ticks, elapsedMs) => {
    const views = cars.map((car, i) => {
      return {
        ticks: ticks[i],
        metres: +(district.direction * (car.position[0] - district.startX)).toFixed(2),
        speedMps: +car.speed.toFixed(2),
        position: car.position,
      };
    });
    return {
      district: district.name, wallSeconds: +(elapsedMs / 1000).toFixed(2),
      peakSpeedMps: +peakSpeed.toFixed(2), driver: views[0], observer: views[1],
    };
  };
  try {
    for (;;) {
      const cars = [driver.vehicle(), observedVehicle(observer, driver)];
      for (const car of cars) {
        const [x, y, z] = car.position;
        const where = district.name + " " + JSON.stringify([x, y, z]);
        assert.ok(Math.abs(z - district.laneZ) < 1.4, "Left the departure lane at " + where);
        assert.ok(y > .45 && y < 1.45, "Incorrect chassis clearance at " + where);
        assert.equal(car.wheels.filter(wheel => wheel.grounded).length, 4, "Lost tire support at " + where);
      }
      peakSpeed = Math.max(peakSpeed, cars[0].speed);
      const ticks = sockets.map((socket, i) => socket.latest.get("snapshot").data.tick - startTicks[i]);
      const elapsedMs = performance.now() - started;
      if (cars.every(car => (car.position[0] - district.startX) * district.direction >= 16)) {
        return progress(cars, ticks, elapsedMs);
      }
      // The scheduler skips missed wall-clock intervals and only simulates 1/60 s
      // per completed tick. Keep the physical travel budget and a separate hang guard.
      if (Math.max(...ticks) >= departureTicks || elapsedMs >= wallLimitMs) {
        assert.fail(district.name + " did not reach 16 m: " + JSON.stringify(progress(cars, ticks, elapsedMs)));
      }
      input(cars[0].speed < 6 ? .65 : 0, 0);
      await pause(40);
    }
  } finally {
    input(0, 1);
  }
}

test("stock Three Cities supports solo vehicle selection and both shared-world departures", {
  skip: !binary && "Set AVENSKY_TEST_GAME_BIN to the built staging-capable server",
  timeout: 120_000,
}, t => withDrivers(async connect => {
  const west = await connect("CityWest", "male");
  const east = await connect("CityEast", "female");

  // Follow the same map, hero and spawn requests as Explore → Sandbox.
  const seat = await west.ok("mode_join", { mode: "sandbox", hero: "", map });
  assert.equal(seat.status, "joined");
  assert.equal(seat.map, map);
  await west.ok("hero_select", { hero: "brz" });
  const response = west.wait(packet => ["spawn_ready", "spawn_error"].includes(packet.type));
  west.send({ type: "spawn_request", map, vehicle: "brz", mode: "sandbox" });
  const ready = await response;
  assert.equal(ready.type, "spawn_ready", ready.message);
  assert.equal(ready.vehicle, "brz");
  await west.wait(packet => packet.type === "snapshot" && west.vehicle()?.wheels.every(wheel => wheel.grounded));
  assert.ok(Math.abs(west.vehicle().position[0] - districts.red.startX) < 1);
  await west.ok("mode_leave");

  // A normal shared world admits the second driver on the other team's pad.
  // Use the installed document exactly as shipped; no editor_apply or teleport.
  const { world_id } = await west.ok("world_create", { name: "Three Cities departure", map, listed: true });
  const drivers = await spawnGroundedPair([west, east], world_id, map);
  assert.equal(west.latest.get("map_snapshot").data.map_id, map);
  assert.equal(east.latest.get("map_snapshot").data.map_id, map);
  const teams = drivers.map(driver => driver.latest.get("welcome").team);
  assert.deepEqual(new Set(teams), new Set(["red", "blue"]));
  await Promise.all(drivers.map(async (driver, index) => {
    const report = await driveDeparture(driver, drivers[1 - index], districts[teams[index]]);
    t.diagnostic(JSON.stringify(report));
  }));
}));

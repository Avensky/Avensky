import assert from "node:assert/strict";
import test from "node:test";
import { setTimeout as pause } from "node:timers/promises";
import { reviseCockpit } from "../src/store/input/protocol/cockpitMasks.ts";
import { createRegionalPayloadCache } from "../src/world/regionalPayloadCache.ts";
import { createRegionalPayloadTransport } from "../src/world/regionalPayloadTransport.ts";
import { createRegionalResidency } from "../src/world/regionalResidency.ts";
import { binary, observedVehicle, spawnGroundedPair, withDrivers } from "../../deploy/staging-access/driver-fixture.mjs";
import { createProjectIndexedDB } from "./helpers/projectIndexedDB.mjs";
import { deferred, regionalPayloadGateway } from "./helpers/regionalPayloadGateway.mjs";

const WEST = "u4-west", EAST = "u4-east";
const binding = ({ world_id, map_revision, source_hash, collision_index_digest, epoch }) =>
  ({ world_id, map_revision, source_hash, collision_index_digest, epoch });

function footprintMaxX(car) {
  const [qx, qy, qz, qw] = car.rotation;
  const { chassis_half_extents: half, chassis_offset: offset } = car.collider;
  const xs = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    const x = offset[0] + sx * half[0], y = offset[1] + sy * half[1], z = offset[2] + sz * half[2];
    const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
    xs.push(car.position[0] + x + qw * tx + qy * tz - qz * ty);
  }
  for (const wheel of car.wheels) {
    xs.push(wheel.position[0] - wheel.radius, wheel.position[0] + wheel.radius);
    if (wheel.tire_contact) xs.push(wheel.tire_contact[0]);
  }
  return Math.max(...xs);
}

/** Each authenticated socket gets its own loader, cache and production
 * residency controller. presented() represents the structural draw boundary;
 * the companion AuthoredWorld and WebGL tests cover the renderer itself. */
function streamDriver(driver, map, gateway, cache, draw = true) {
  const state = driver.latest.get("regional_state");
  assert.equal(state.world_id, map.combat_world_id);
  const scope = binding(state), reports = [];
  const transport = createRegionalPayloadTransport({ cache, fetch: gateway.fetch, resolveUrl: gateway.resolveUrl });
  const controller = createRegionalResidency({ manifest: map.regional_manifest,
    prepare: (sector, signal) => transport.load(map, sector, signal),
    options: { loadTimeoutMs: 500, maxAttempts: 3 },
  });
  let current = state, pending = null, sequence = 0, failure = null, previous = null, alive = true;
  const unsubscribe = driver.subscribe(packet => {
    if (!["regional_state", "regional_receipt"].includes(packet.type) ||
        JSON.stringify(binding(packet)) !== JSON.stringify(scope)) return;
    if (packet.type === "regional_state") current = packet;
    else if (pending && packet.request_epoch === scope.epoch && packet.seq === pending.wire) {
      current = packet;
      if (!packet.ok || !controller.acknowledge(pending.local, packet.ready))
        failure = new Error(packet.message ?? "Readiness receipt disagrees with the current mounted set");
      pending = null;
    }
  });
  const session = {
    controller, transport, scope, reports, draw,
    step() {
      if (failure) throw failure;
      if (!alive) return;
      const snapshot = driver.latest.get("snapshot")?.data, car = driver.vehicle();
      if (!snapshot || !car) return;
      let velocity = previous?.velocity ?? [0, 0, 0];
      if (snapshot.tick !== previous?.tick) {
        const elapsed = previous ? snapshot.simulation_time_s - previous.time : 0;
        velocity = previous && elapsed > 0 && elapsed < 1
          ? car.position.map((value, axis) => (value - previous.position[axis]) / elapsed) : [0, 0, 0];
        previous = { tick: snapshot.tick, time: snapshot.simulation_time_s, position: [...car.position], velocity };
      }
      controller.update({ position: car.position, velocity, required: current.required });
      if (session.draw) controller.presented(controller.snapshot().mountToken);
      if (pending) return;
      const publication = controller.nextPublication();
      if (!publication) return;
      const request = { type: "regional_ready", ...scope, seq: ++sequence, ready: publication.ready };
      pending = { wire: request.seq, local: publication.seq };
      reports.push(request);
      driver.send(request);
    },
    dispose() { alive = false; unsubscribe(); controller.dispose(); },
  };
  return session;
}

test("HTTP sector failure holds one supported driver while its peer crosses, then fetched draw and warm reconnect recover", {
  skip: !binary && "Set AVENSKY_TEST_GAME_BIN to the built staging-capable server",
  timeout: 120_000,
}, async t => {
  const stalled = deferred();
  let failing = true, eastAttempts = 0;
  const blockedGateway = await regionalPayloadGateway(({ sector, bytes, send }) => {
    if (sector.id !== EAST || !failing) return;
    eastAttempts++;
    if (eastAttempts === 1) return send(bytes, stalled.promise);
    const corrupt = Buffer.from(bytes); corrupt[corrupt.length - 2] ^= 1;
    return send(corrupt);
  });
  const readyGateway = await regionalPayloadGateway();
  const sessions = [];
  try {
    await withDrivers(async connect => {
      const first = await connect("PayloadWest", "male"), second = await connect("PayloadEast", "female");
      const document = blockedGateway.document, manifest = document.regional_manifest;
      const { world_id } = await first.ok("world_create", { name: "Remote regional readiness", map: document.map_id, listed: true });
      await first.ok("mode_join", { mode: "editor", hero: "brz", map: document.map_id });
      await first.ok("editor_apply", { world_id, document });
      await first.ok("mode_leave");
      await spawnGroundedPair([first, second], world_id, document.map_id);
      let [west, east] = [first, second].sort((a, b) => a.vehicle().position[0] - b.vehicle().position[0]);
      let drivers = [west, east];
      const mapFor = driver => {
        const packet = driver.latest.get("map_snapshot");
        assert.equal(packet.world_id, world_id);
        assert.equal(packet.data.authored_layout.objects.length, 8);
        assert.deepEqual(packet.data.regional_manifest, manifest);
        return { ...packet.data, schema_version: 2, roads: [], buildings: [], combat_world_id: world_id };
      };
      const map = mapFor(west);
      assert.equal(mapFor(east).map_revision, map.map_revision);
      const database = createProjectIndexedDB();
      const westCache = createRegionalPayloadCache({ database: database.factory, name: "regional-live-west" });
      const eastCache = createRegionalPayloadCache({ database: createProjectIndexedDB().factory, name: "regional-live-east" });
      let westStream = streamDriver(west, map, blockedGateway, westCache);
      const eastStream = streamDriver(east, map, readyGateway, eastCache);
      sessions.push(westStream, eastStream);
      let active = [westStream, eastStream];
      const sequences = new WeakMap();
      const input = (driver, throttle, brake = 0, cockpit_mask) => {
        const seq = (sequences.get(driver) ?? 0) + 1; sequences.set(driver, seq);
        driver.send({ type: "input", seq, dt: 1 / 30, throttle, brake, steer: 0,
          handbrake: 0, vehicleMask: 1, playerMask: 0, ...(cockpit_mask === undefined ? {} : { cockpit_mask }) });
      };
      const observe = () => drivers.map(observer => {
        assert.equal(observer.latest.get("snapshot").world_id, world_id);
        return drivers.map((driver, index) => {
          const car = observedVehicle(observer, driver), [x, y, z] = car.position;
          assert.equal(car.room_id, world_id);
          assert.ok(Math.abs(z - (index === 0 ? -2 : 2)) < .65, "The BRZ left its authored lane: " + car.position);
          const clearance = y - (6 + .04 * x);
          assert.ok(clearance > .65 && clearance < 1.15, "Road clearance: " + clearance + " at " + car.position);
          assert.equal(car.wheels.filter(wheel => wheel.grounded).length, 4, "Lost tire support at " + car.position);
          return car;
        });
      });
      const phase = async (label, seconds, done, control, inspect = () => {}) => {
        const startTick = Math.min(...drivers.map(driver => driver.latest.get("snapshot").data.tick));
        const started = performance.now();
        for (;;) {
          active.forEach(session => session.step());
          const views = observe();
          const ticks = Math.min(...drivers.map(driver => driver.latest.get("snapshot").data.tick)) - startTick;
          inspect(views, ticks);
          if (done(views, ticks)) return views;
          assert.ok(ticks < seconds * 60 && performance.now() - started < seconds * 1500 + 5000,
            label + " timed out: " + JSON.stringify({ ticks, positions: views.map(row => row.map(car => car.position)),
              readiness: drivers.map(driver => driver.latest.get("regional_state")),
              streams: active.map(session => session.controller.snapshot()) }));
          control(views);
          await pause(33);
        }
      };
      await phase("Cold spawn payloads", 5, () => drivers.every(driver => driver.latest.get("regional_state").ready.length),
        () => drivers.forEach(driver => input(driver, 0, 1)));
      assert.equal(blockedGateway.requests.filter(request => request.sectorId === WEST && request.completed).length, 1);
      assert.equal(readyGateway.requests.filter(request => request.sectorId === EAST && request.completed).length, 1);

      let heldAt, peerAtHold, peerStopped = false, furthestHeldFootprint = -Infinity;
      const heldViews = await phase("HTTP failure while peer crosses", 25,
        views => heldAt !== undefined && west.latest.get("snapshot").data.tick - heldAt >= 90
          && views.every(row => row[1].position[0] < -22 && Math.abs(row[1].speed) < .15)
          && westStream.controller.snapshot().error,
        views => {
          const a = views[0][0], b = views[1][1];
          peerStopped ||= b.position[0] < -24;
          input(west, a.speed < 9 ? .7 : 0, a.speed > 9.7 ? .2 : 0);
          input(east, !peerStopped && b.speed < 7 ? .65 : 0, peerStopped ? 1 : b.speed > 7.7 ? .2 : 0);
        }, views => {
          for (const row of views) {
            const extent = footprintMaxX(row[0]); furthestHeldFootprint = Math.max(furthestHeldFootprint, extent);
            assert.ok(extent <= .025, "An unavailable payload received part of the car footprint: " + extent);
          }
          const state = west.latest.get("regional_state");
          if (heldAt === undefined && state.held && state.required.includes(EAST)) {
            heldAt = west.latest.get("snapshot").data.tick;
            peerAtHold = Math.min(...views.map(row => row[1].position[0]));
          }
        });
      assert.ok(west.vehicle().position[0] > -5, "The transfer failure holds at the boundary, not the spawn pad");
      assert.ok(heldViews.every(row => row[1].position[0] < peerAtHold - 10), "The ready peer continues during the failed transfer");
      assert.equal(eastAttempts, 3, "The failed HTTP transfer stops at the controller's finite retry budget");
      assert.ok(blockedGateway.requests.some(request => request.sectorId === EAST && request.bytes > 0 && request.aborted),
        "The delayed request transmitted a partial HTTP body before cancellation");
      assert.deepEqual(westStream.controller.snapshot().acceptedSectorIds, [WEST]);
      assert.equal(westStream.controller.snapshot().residentObjects.length, 5);
      assert(westStream.reports.every(request => request.ready.every(sector => sector.id === WEST)),
        "A failed HTTP payload cannot use the admitted source snapshot as a rendering fallback");
      const holdTicks = west.latest.get("snapshot").data.tick - heldAt;
      const heldBody = west.vehicle();
      failing = false;
      westStream.draw = false;
      westStream.controller.retry();
      await phase("Verified HTTP retry awaits draw", 5,
        (_, ticks) => ticks >= 30 && westStream.controller.snapshot().preparedSectorIds.includes(EAST),
        () => { input(west, .7); input(east, 0, 1); }, views => {
          assert.equal(west.latest.get("regional_state").held, true);
          assert.deepEqual(west.latest.get("regional_state").ready, [WEST]);
          for (const row of views) assert.ok(footprintMaxX(row[0]) <= .025);
        });
      assert.equal(west.vehicle().vehicle_id, heldBody.vehicle_id);
      assert.equal(west.vehicle().id, heldBody.id);
      assert.equal(westStream.controller.snapshot().residentObjects.length, 8);
      assert.equal(blockedGateway.requests.filter(request => request.sectorId === EAST && request.completed).length, 3,
        "Two corrupt complete transfers and one valid retry reached the client");
      westStream.draw = true;
      let stopped = false;
      await phase("Fetched and presented retry crosses east", 10,
        views => views.every(row => row[0].position[0] > 22 && Math.abs(row[0].speed) < .15),
        views => {
          const car = views[0][0]; stopped ||= car.position[0] > 24;
          input(west, !stopped && car.speed < 8 ? .7 : 0, stopped ? 1 : car.speed > 8.7 ? .2 : 0);
          input(east, 0, 1);
        });

      const retained = west.vehicle(), oldEpoch = westStream.scope.epoch, reconnect = west.reconnect;
      const requestsBeforeWarm = blockedGateway.requests.length;
      westStream.dispose(); await west.close();
      west = await reconnect(); drivers = [west, east];
      const restored = west.latest.get("session_restored") ?? await west.wait(packet => packet.type === "session_restored");
      assert.equal(restored.preserved, true, restored.reason);
      assert.equal(restored.reason, "PRESERVED");
      await west.wait(packet => packet.type === "snapshot" && packet.world_id === world_id && west.vehicle());
      await east.wait(packet => packet.type === "snapshot" && packet.world_id === world_id
        && packet.data.entities.some(car => car.id === west.self()));
      const resumedMap = mapFor(west);
      assert.equal(resumedMap.map_revision, map.map_revision);
      westStream = streamDriver(west, resumedMap, blockedGateway, westCache, false);
      sessions.push(westStream); active = [westStream, eastStream];
      assert.notEqual(westStream.scope.epoch, oldEpoch);
      assert.deepEqual(west.latest.get("regional_state").ready, []);
      await phase("Warm reconnect still needs a fresh draw", 4,
        (_, ticks) => ticks >= 30 && westStream.controller.snapshot().preparedSectorIds.includes(EAST),
        () => { input(west, .7); input(east, 0, 1); }, views => {
          assert.equal(west.latest.get("regional_state").held, true);
          for (const row of views) {
            assert.equal(row[0].vehicle_id, retained.vehicle_id);
            assert.ok(Math.hypot(...row[0].position.map((value, axis) => value - retained.position[axis])) < .15,
              "Warm cache reuse retains the admitted stopped body");
          }
        });
      assert.equal(blockedGateway.requests.length, requestsBeforeWarm, "Warm verified bytes avoid another HTTP GET");
      assert.equal(westStream.reports.length, 0, "A cache hit does not inherit an earlier scene's readiness");
      westStream.draw = true;
      const reverse = reviseCockpit(west.vehicle().cockpit_mask, { automatic: true, gear: 7 }, 2);
      await phase("Select reverse after fresh readiness", 4,
        views => views.every(row => ((row[0].cockpit_mask >>> 7) & 15) === 7)
          && west.latest.get("regional_state").ready.includes(EAST),
        () => { input(west, 0, 1, reverse); input(east, 0, 1); });
      let returned = false;
      const finalViews = await phase("Warm reverse traversal", 15,
        views => views.every(row => row[0].position[0] < -16 && Math.abs(row[0].speed) < .15),
        views => {
          const car = views[0][0], speed = Math.abs(car.speed); returned ||= car.position[0] < -18;
          input(west, !returned && speed < 5 ? .6 : 0, returned ? 1 : speed > 5.7 ? .2 : 0);
          input(east, 0, 1);
        });
      assert.equal(blockedGateway.requests.length, requestsBeforeWarm, "The west return reuses its verified cached payload");
      assert.equal(finalViews[0][0].vehicle_id, retained.vehicle_id);
      t.diagnostic(JSON.stringify({ world_id, map_revision: map.map_revision, source_hash: manifest.source_hash,
        holdTicks, furthestHeldFootprint, peerMetresWhileHeld: peerAtHold - heldViews[0][1].position[0],
        coldRequests: requestsBeforeWarm, partialTransfers: blockedGateway.requests.filter(request => request.aborted).length,
        warmRequests: blockedGateway.requests.length - requestsBeforeWarm, restored: restored.reason,
        finalPositions: finalViews.map(row => row.map(car => car.position)) }));
    });
  } finally {
    sessions.forEach(session => session.dispose());
    stalled.resolve();
    await Promise.all([blockedGateway.close(), readyGateway.close()]);
  }
});

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { setTimeout as pause } from "node:timers/promises";
import { driveLane, pilotCourse } from "../../frontend/src/navigation/lanes/lanePilot.ts";
import { createRegionalPayloadCache } from "../../frontend/src/world/regionalPayloadCache.ts";
import { coastalRouteCourse } from "../../frontend/src/worldBuilder/generation/regionalCoastalRouteDocument.ts";
import { createProjectIndexedDB } from "../../frontend/tests/helpers/projectIndexedDB.mjs";
import { regionalDriverSession } from "../../frontend/tests/helpers/regionalDriverSession.mjs";
import { deferred, regionalPayloadGateway } from "../../frontend/tests/helpers/regionalPayloadGateway.mjs";
import { binary, observedVehicle, spawnGroundedPair, withDrivers } from "./driver-fixture.mjs";
import { measureCoastalSupport } from "./coastal-surface-measurement.mjs";

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const pose = car => {
  const [x, y, z] = car.position, [i, j, k, w] = car.rotation;
  return { x, y, z, yaw: Math.atan2(2 * (i * k + j * w), 1 - 2 * (i * i + j * j)), speed: car.speed };
};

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

function nearestStation(course, p) {
  let nearest = Infinity, metres = 0;
  for (const span of course.spans) {
    const dx = span.b.x - span.a.x, dz = span.b.z - span.a.z;
    const t = clamp(((p.x - span.a.x) * dx + (p.z - span.a.z) * dz) / (dx * dx + dz * dz), 0, 1);
    const gap = Math.hypot(p.x - span.a.x - t * dx, p.z - span.a.z - t * dz);
    if (gap < nearest) { nearest = gap; metres = span.start + t * span.length; }
  }
  return metres;
}

function courseAt(points, car, stops = []) {
  const course = pilotCourse({ points }), metres = nearestStation(course, pose(car));
  return { course, metres, initial: metres, travelled: 0, stopped: false, nextStop: 0,
    stops: stops.map(stop => ({ id: stop.id, point: stop.stopPoint, metres: nearestStation(course, stop.stopPoint), since: null })),
    completedStops: [],
  };
}

function withRestStops(points, stops) {
  let remaining = points, result = [];
  for (const stop of [...stops].sort((a, b) => a.entry.x - b.entry.x)) {
    result.push(...remaining.filter(point => point.x < stop.entry.x - .001), ...stop.path);
    remaining = remaining.filter(point => point.x > stop.exit.x + .001);
  }
  return [...result, ...remaining];
}

const joined = (...paths) => paths.flatMap((points, index) => index ? points.slice(1) : points);

// Real authenticated sockets, HTTP payloads, and Rapier bodies traverse the
// entire authored road and physical turnarounds. presented() is deliberately
// structural here; the Chromium route capture supplies production GLB/draw
// evidence. The optional private source enables exact model HTTP/hash/cache
// checks, without substituting public triangles or claiming a browser decode.
test("two BRZs use coastal rest stops, recover a failed sector, reconnect and physically return on warm bytes", {
  skip: !binary && "Set AVENSKY_TEST_GAME_BIN to the built staging-capable server",
  timeout: 240_000,
}, async t => {
  const document = JSON.parse(await readFile(new URL("../../frontend/tests/fixtures/regional-coastal-route.json", import.meta.url), "utf8"));
  const route = coastalRouteCourse(document), manifest = document.regional_manifest;
  assert.equal(route.restStops.length, 2);
  const scenicForward = withRestStops(route.forward, route.restStops);
  const scenicFromWestSpawn = withRestStops(route.fromWestSpawn, route.restStops);
  const expectedElevation = [...route.forward, ...route.reverse, ...route.restStops.flatMap(stop => stop.path)].map(point => point.y);
  const expectedRoadElevation = [Math.min(...expectedElevation), Math.max(...expectedElevation)];
  assert.equal(manifest.version, 3);
  assert.equal(route.sectors.length, 3);
  const [westSector, middleSector, eastSector] = [...route.sectors].sort((a, b) => a.bounds[0] - b.bounds[0]);
  const boundary = middleSector.bounds[0], stalled = deferred(), sessions = [];
  const modelSourceRoot = process.env.REGIONAL_MODEL_SOURCE_ROOT;
  const verifyModelBytes = Boolean(modelSourceRoot);
  let failing = true, attempts = 0;
  const blockedGateway = await regionalPayloadGateway(({ kind, sector, bytes, send }) => {
    if (kind !== "sector" || sector.id !== middleSector.id || !failing) return;
    attempts++;
    if (attempts === 1) return send(bytes, stalled.promise);
    const corrupt = Buffer.from(bytes); corrupt[corrupt.length - 2] ^= 1;
    return send(corrupt);
  }, { document, modelSourceRoot });
  const readyGateway = await regionalPayloadGateway(undefined, { document, modelSourceRoot });
  const started = performance.now();
  let progress = { phase: "Authenticated setup", elapsedMs: 0 };
  const trace = event => console.info("Coastal replay " + JSON.stringify({ event, ...progress }));
  const aborted = () => trace("aborted");
  t.signal.addEventListener("abort", aborted, { once: true });
  trace("started");
  try {
    const drive = async connect => {
      const first = await connect("CoastWest", "male"), second = await connect("CoastEast", "female");
      const { world_id } = await first.ok("world_create", { name: "Coastal route acceptance", map: document.map_id, listed: true });
      await first.ok("mode_join", { mode: "editor", hero: "brz", map: document.map_id });
      await first.ok("editor_apply", { world_id, document });
      await first.ok("mode_leave");
      await spawnGroundedPair([first, second], world_id, document.map_id);
      let [west, east] = [first, second].sort((a, b) => a.vehicle().position[0] - b.vehicle().position[0]);
      let drivers = [west, east];
      const originalModels = drivers.map(driver => driver.vehicle().vehicle_id);
      const mapFor = driver => {
        const packet = driver.latest.get("map_snapshot");
        assert.equal(packet.world_id, world_id);
        assert.deepEqual(packet.data.authored_layout, { ...document.authored_layout,
          objects: document.authored_layout.objects.map(item => ({ ...item,
            parts: item.parts.map(part => ({ ...part, solid: part.solid ?? true })),
          })),
          spawns: document.authored_layout.spawns.map(spawn => ({ ...spawn, position: spawn.position.map(Math.fround), yaw: Math.fround(spawn.yaw) })),
        }, "The admitted source preserves the route, with protocol f32 spawns and explicit default-solid parts");
        assert.deepEqual(packet.data.regional_manifest, manifest);
        return { ...packet.data, schema_version: 2, roads: [], buildings: [], combat_world_id: world_id };
      };
      const map = mapFor(west);
      assert.equal(mapFor(east).map_revision, map.map_revision);
      const caches = drivers.map((_, index) => createRegionalPayloadCache({
        database: createProjectIndexedDB().factory, name: "regional-coast-" + index,
      }));
      let westStream = regionalDriverSession(west, map, blockedGateway, caches[0], { verifyModelBytes });
      const eastStream = regionalDriverSession(east, map, readyGateway, caches[1], { verifyModelBytes });
      let active = [westStream, eastStream];
      sessions.push(...active);
      const sequences = new WeakMap();
      const input = (driver, throttle = 0, brake = 1, steer = 0) => {
        const seq = (sequences.get(driver) ?? 0) + 1; sequences.set(driver, seq);
        driver.send({ type: "input", seq, dt: 1 / 30, throttle, brake, steer,
          handbrake: 0, vehicleMask: 1, playerMask: 0 });
      };
      let legs = [courseAt(scenicFromWestSpawn, west.vehicle(), route.restStops), courseAt(route.fromEastSpawn, east.vehicle())];
      const stop = () => drivers.forEach(driver => input(driver));
      const steer = () => drivers.forEach((driver, index) => {
        const leg = legs[index], car = driver.vehicle(), p = pose(car);
        const control = driveLane(leg.course, p, leg.metres);
        leg.metres = control.metres; leg.travelled = leg.metres - leg.initial;
        const currentStop = leg.stops[leg.nextStop];
        if (currentStop && Math.hypot(p.x - currentStop.point.x, p.z - currentStop.point.z) < 2 && p.speed < .2) {
          const tick = driver.latest.get("snapshot").data.tick;
          currentStop.since ??= tick;
          if (tick - currentStop.since >= 30) { leg.completedStops.push(currentStop.id); leg.nextStop++; }
          input(driver); return;
        }
        if (currentStop) currentStop.since = null;
        const remaining = (currentStop?.metres ?? leg.course.length) - leg.metres;
        const last = leg.course.spans.at(-1).b;
        const atEnd = !currentStop && remaining < 1.5 && Math.hypot(p.x - last.x, p.z - last.z) < 2;
        leg.stopped ||= atEnd && p.speed < .2;
        if (leg.stopped || control.finished || remaining < .65) { input(driver); return; }
        const target = Math.min(12, Math.sqrt(4 * Math.max(.2, remaining)));
        const throttle = p.speed > target ? 0 : control.throttle;
        const brake = p.speed > target ? Math.max(control.brake, clamp((p.speed - target) * .55, 0, 1)) : control.brake;
        input(driver, throttle, brake, clamp(-control.steering * .68 / .6, -1, 1));
      });
      const ticks = [new Set(), new Set()];
      const surfaces = drivers.map(() => drivers.map(() => new Set()));
      const crossingViews = drivers.map(() => drivers.map(() => [new Set(), new Set()]));
      const stoppedViews = drivers.map(() => drivers.map(() => new Map()));
      const roadElevationByDriver = drivers.map(() => [Infinity, -Infinity]);
      let minClearance = Infinity, maxClearance = -Infinity, maxWheelError = 0, minRoad = Infinity, maxRoad = -Infinity;
      let direction = 0;
      const observe = () => drivers.map((observer, observerIndex) => {
        const snapshot = observer.latest.get("snapshot");
        assert.equal(snapshot.world_id, world_id);
        ticks[observerIndex].add(snapshot.data.tick);
        return drivers.map((driver, index) => {
          const car = observedVehicle(observer, driver), [x, y, z] = car.position;
          const at = `${observerIndex}/${index} at ${JSON.stringify(car.position)}, speed ${car.speed.toFixed(2)}`;
          assert.equal(car.room_id, world_id);
          assert.equal(car.id, driver.self(), "Each connection observes the current authenticated driver: " + at);
          assert.equal(car.vehicle_id, originalModels[index], "Driving/reconnect retains the BRZ model: " + at);
          const surfaceProbe = measureCoastalSupport(route.supportAt, x, z), support = surfaceProbe.support;
          assert(support, "Chassis left the authored road/apron: " + at + ", surface probe " + JSON.stringify(surfaceProbe));
          const clearance = y - support.y;
          minClearance = Math.min(minClearance, clearance); maxClearance = Math.max(maxClearance, clearance);
          minRoad = Math.min(minRoad, support.y); maxRoad = Math.max(maxRoad, support.y);
          roadElevationByDriver[index][0] = Math.min(roadElevationByDriver[index][0], support.y);
          roadElevationByDriver[index][1] = Math.max(roadElevationByDriver[index][1], support.y);
          assert.ok(clearance > .55 && clearance < 1.3, "Road clearance " + clearance + ": " + at);
          const grounded = car.wheels.filter(wheel => wheel.grounded).length;
          if (grounded !== 4) {
            console.error("Coastal wheel contact", JSON.stringify({
              tick: snapshot.data.tick, observerIndex, index, position: car.position, rotation: car.rotation,
              wheels: car.wheels.map((wheel, mount) => ({
                mount, grounded: wheel.grounded, position: wheel.position, radius: wheel.radius,
                compression: wheel.compression, tireContact: wheel.tire_contact,
                support: measureCoastalSupport(route.supportAt, wheel.position[0], wheel.position[2]),
              })),
            }));
          }
          assert.equal(grounded, 4, "Lost four-wheel contact: " + at);
          for (const [wheelIndex, wheel] of car.wheels.entries()) {
            const wheelAt = `wheel ${wheelIndex} at ${JSON.stringify(wheel.position)}: ${at}`;
            const surfaceProbe = measureCoastalSupport(route.supportAt, wheel.position[0], wheel.position[2]), road = surfaceProbe.support;
            assert(road, "A tire left the measured road or firm ribbon: " + wheelAt + ", surface probe " + JSON.stringify(surfaceProbe));
            surfaces[observerIndex][index].add(road.surfaceId);
            const error = Math.abs(wheel.position[1] - wheel.radius - road.y);
            maxWheelError = Math.max(maxWheelError, error);
            assert.ok(error < .09, "Tire support disagrees with the authored surface by " + error + ": " + wheelAt
              + ", surface probe " + JSON.stringify(surfaceProbe));
            // tire_contact is a skid-mark sample; ordinary rolling snapshots
            // need not contain it. Grounded wheel centers remain authoritative.
          }
          for (const sector of [middleSector, eastSector]) {
            const seam = sector.bounds[0];
            const towardsEast = (index === 0) !== Boolean(direction);
            if (towardsEast ? x > seam + 5 : x < seam - 5) crossingViews[observerIndex][index][direction].add(seam);
          }
          for (const stop of route.restStops) if (car.speed < .2 && Math.hypot(x - stop.stopPoint.x, z - stop.stopPoint.z) < 2) {
            const recorded = stoppedViews[observerIndex][index].get(stop.id) ?? { firstTick: snapshot.data.tick, lastTick: snapshot.data.tick };
            recorded.lastTick = snapshot.data.tick; stoppedViews[observerIndex][index].set(stop.id, recorded);
          }
          return car;
        });
      });
      const phaseTiming = [];
      const phase = async (label, seconds, done, controls = steer, inspect = () => {}) => {
        const startTick = Math.min(...drivers.map(driver => driver.latest.get("snapshot").data.tick));
        const began = performance.now();
        let lastTrace = began - 10_000;
        const advancing = legs.map(leg => ({ metres: leg.metres, tick: startTick }));
        for (;;) {
          t.signal.throwIfAborted();
          active.forEach(session => session.step());
          const views = observe();
          const elapsedTicks = Math.min(...drivers.map(driver => driver.latest.get("snapshot").data.tick)) - startTick;
          progress = { phase: label, elapsedMs: Math.round(performance.now() - started),
            phaseMs: Math.round(performance.now() - began), elapsedTicks,
            cars: drivers.map((driver, index) => {
              const leg = legs[index], car = driver.vehicle(), stop = leg.stops[leg.nextStop];
              const state = driver.latest.get("regional_state");
              return { position: car.position, speed: car.speed, metres: leg.metres, length: leg.course.length,
                stopped: leg.stopped, completedStops: leg.completedStops,
                nextStop: stop && { id: stop.id, remaining: stop.metres - leg.metres, since: stop.since,
                  distance: Math.hypot(car.position[0] - stop.point.x, car.position[2] - stop.point.z) },
                held: state.held, ready: state.ready, required: state.required };
            }) };
          if (performance.now() - lastTrace >= 10_000) { trace("progress"); lastTrace = performance.now(); }
          inspect(views, elapsedTicks);
          if (done(views, elapsedTicks)) {
            phaseTiming.push({ phase: label, wallMs: progress.phaseMs, simulationTicks: elapsedTicks });
            trace("completed"); return views;
          }
          assert.ok(elapsedTicks < seconds * 60 && performance.now() - began < seconds * 1500 + 5000,
            label + " timed out: " + JSON.stringify({ ...progress, streams: active.map(session => session.controller.snapshot()) }));
          if (controls === steer) drivers.forEach((driver, index) => {
            const leg = legs[index], tick = driver.latest.get("snapshot").data.tick, state = driver.latest.get("regional_state");
            const checkpoint = advancing[index], stop = leg.stops[leg.nextStop];
            if (leg.stopped || state.held || (stop && stop.since !== null) || leg.metres - checkpoint.metres >= .5) {
              checkpoint.metres = leg.metres; checkpoint.tick = tick;
            }
            assert.ok(tick - checkpoint.tick < 600,
              "A ready BRZ made no physical route progress for ten simulation seconds: " + JSON.stringify(progress));
          });
          controls();
          await pause(33);
        }
      };
      await phase("Cold spawn payloads", 7, () => drivers.every(driver => driver.latest.get("regional_state").ready.length), stop);
      assert.equal(blockedGateway.requests.filter(request => request.sectorId === westSector.id && request.completed).length, 1);
      assert.equal(readyGateway.requests.filter(request => request.sectorId === eastSector.id && request.completed).length, 1);
      let heldTick, peerAtHold, furthestHeldFootprint = -Infinity;
      const heldViews = await phase("Failed middle-sector transfer while the peer drives", 35,
        views => heldTick !== undefined && west.latest.get("snapshot").data.tick - heldTick >= 90
          && views.every(row => row[1].position[0] < peerAtHold - 12) && westStream.controller.snapshot().error,
        steer, views => {
          for (const row of views) {
            const edge = footprintMaxX(row[0]); furthestHeldFootprint = Math.max(furthestHeldFootprint, edge);
            assert.ok(edge <= boundary + .025, "An unavailable sector received the car footprint: " + edge);
          }
          const state = west.latest.get("regional_state");
          if (heldTick === undefined && state.held && state.required.includes(middleSector.id)) {
            heldTick = west.latest.get("snapshot").data.tick;
            peerAtHold = Math.min(...views.map(row => row[1].position[0]));
          }
        });
      assert.ok(west.vehicle().position[0] > boundary - 6, "Readiness holds at the sector boundary rather than the spawn");
      assert.equal(attempts, 3, "A failed transfer exhausts one finite retry budget");
      assert.ok(blockedGateway.requests.some(request => request.sectorId === middleSector.id && request.bytes > 0 && request.aborted));
      assert(westStream.reports.every(request => request.ready.every(sector => sector.id === westSector.id)),
        "A failed transfer cannot fall back to the complete source snapshot");
      const holdTicks = west.latest.get("snapshot").data.tick - heldTick;
      failing = false; westStream.presented = false; westStream.controller.retry();
      await phase("Valid retry still awaits presentation", 6,
        (_, elapsed) => elapsed >= 30 && westStream.controller.snapshot().preparedSectorIds.includes(middleSector.id),
        steer, views => {
          assert.equal(west.latest.get("regional_state").held, true);
          for (const row of views) assert.ok(footprintMaxX(row[0]) <= boundary + .025);
        });
      westStream.presented = true;
      await phase("Both BRZs reach the opposite end", 85, () => legs.every(leg => leg.stopped));
      assert.deepEqual(legs[0].completedStops, route.restStops.map(stop => stop.id), "The first BRZ stops on both physical pull-offs before rejoining");
      assert.ok(drivers.every((driver, index) => index === 0 ? driver.vehicle().position[0] > 315 : driver.vehicle().position[0] < -315));
      for (const observer of crossingViews) for (const driver of observer) assert.equal(driver[0].size, 2, "Both observers saw both outbound sector crossings");
      const completedPayloads = gateway => new Set(gateway.requests.filter(request => request.kind === "sector" && request.completed).map(request => request.sectorId));
      assert.equal(completedPayloads(blockedGateway).size, 3); assert.equal(completedPayloads(readyGateway).size, 3);
      if (verifyModelBytes) for (const [session, gateway] of [[westStream, blockedGateway], [eastStream, readyGateway]]) {
        assert.equal(session.verifiedModels.size, manifest.asset_dependencies.length);
        assert.equal(gateway.requests.filter(request => request.kind === "model" && request.completed).length, manifest.asset_dependencies.length,
          "Shared placements reuse each verified model's cached bytes");
      }

      const retained = west.vehicle(), oldEpoch = westStream.scope.epoch, reconnect = west.reconnect;
      const beforeWarm = [blockedGateway.requests.length, readyGateway.requests.length];
      const outboundMetres = legs.map(leg => leg.travelled);
      westStream.dispose(); await west.close(); west = await reconnect(); drivers = [west, east];
      const restored = west.latest.get("session_restored") ?? await west.wait(packet => packet.type === "session_restored");
      assert.equal(restored.preserved, true, restored.reason); assert.equal(restored.reason, "PRESERVED");
      await west.wait(packet => packet.type === "snapshot" && packet.world_id === world_id && west.vehicle());
      await east.wait(packet => packet.type === "snapshot" && packet.world_id === world_id
        && packet.data.entities.some(car => car.id === west.self()));
      const resumedMap = mapFor(west);
      assert.equal(resumedMap.map_revision, map.map_revision);
      westStream = regionalDriverSession(west, resumedMap, blockedGateway, caches[0], { verifyModelBytes, presented: false });
      sessions.push(westStream); active = [westStream, eastStream];
      assert.notEqual(westStream.scope.epoch, oldEpoch);
      assert.deepEqual(west.latest.get("regional_state").ready, []);
      await phase("Warm reconnect needs a fresh scene boundary", 5,
        (_, elapsed) => elapsed >= 30 && westStream.controller.snapshot().preparedSectorIds.includes(eastSector.id),
        stop, views => {
          assert.equal(west.latest.get("regional_state").held, true);
          for (const row of views) assert.ok(Math.hypot(...row[0].position.map((value, axis) => value - retained.position[axis])) < .15,
            "Reconnect must preserve the stopped physical body");
        });
      assert.equal(westStream.reports.length, 0, "Cached bytes cannot inherit an earlier scene's readiness");
      assert.deepEqual([blockedGateway.requests.length, readyGateway.requests.length], beforeWarm);
      westStream.presented = true;
      await phase("Fresh readiness before turning", 5, () => west.latest.get("regional_state").ready.includes(eastSector.id), stop);
      direction = 1;
      legs = [courseAt(joined(route.eastTurn, route.reverse), west.vehicle()),
        courseAt(joined(route.westTurn, scenicForward), east.vehicle(), route.restStops)];
      const finalViews = await phase("Physical turnarounds and warm return", 110, () => legs.every(leg => leg.stopped));
      assert.deepEqual(legs[1].completedStops, route.restStops.map(stop => stop.id), "The second BRZ uses both pull-offs during its warm return");
      for (const observer of crossingViews) for (const driver of observer) assert.equal(driver[1].size, 2, "Both observers saw both return sector crossings");
      assert.ok(finalViews.every(row => row[0].position[0] < -315 && row[1].position[0] > 315));
      assert.deepEqual([blockedGateway.requests.length, readyGateway.requests.length], beforeWarm,
        "The full return reuses verified payload and model bytes without another HTTP GET");
      assert.ok(roadElevationByDriver.every(([low, high]) => low <= expectedRoadElevation[0] + .05 && high >= expectedRoadElevation[1] - .05),
        "Both cars traverse the actual low coastal road profile, including its crest and pull-offs");
      const roadIds = new Set(route.joins.flatMap(join => [join.from, join.to]));
      for (const observer of surfaces) for (const [index, driven] of observer.entries()) {
        assert.ok([...roadIds].every(id => driven.has(id)), "Every measured approach and graded road carried both cars");
        assert.ok(driven.has(index === 0 ? "u4-coastal-turn-hillside" : "u4-coastal-turn-harbor"),
          "Both observers saw the actual physical turnaround");
        assert.ok(route.restStops.every(stop => driven.has(stop.surfaceId)), "Every BRZ's tires reach both actual pull-off surfaces");
      }
      for (const observer of stoppedViews) for (const driver of observer) for (const stop of route.restStops) {
        const seen = driver.get(stop.id);
        assert.ok(seen && seen.lastTick - seen.firstTick >= 24, "Both clients observe the stopped BRZ before its rest-stop departure");
      }
      assert.ok(ticks.every(values => values.size > 300));
      t.diagnostic(JSON.stringify({ world_id, map_revision: map.map_revision, source_hash: manifest.source_hash,
        rendererBoundary: "structural-presented-token; actual model decode/draw belongs to Chromium route capture",
        modelBytes: verifyModelBytes ? "exact-private-GLB HTTP length/SHA-256 verified" : "public payload contract; private model bytes not loaded",
        cacheBackend: "production cache with test IndexedDB transaction scheduler",
        elapsedMs: Math.round(performance.now() - started), phaseTiming, sectors: route.sectors.map(sector => sector.id),
        holdTicks, furthestHeldFootprint, peerMetresWhileHeld: peerAtHold - heldViews[0][1].position[0],
        coldRequests: beforeWarm, coldModelRequests: [blockedGateway, readyGateway].map(gateway => gateway.requests.filter(request => request.kind === "model").length),
        warmRequests: [blockedGateway.requests.length - beforeWarm[0], readyGateway.requests.length - beforeWarm[1]],
        restored: restored.reason, outboundMetres, returnMetres: legs.map(leg => leg.travelled),
        expectedRoadElevation, roadElevation: [minRoad, maxRoad], roadElevationByDriver,
        stoppedViews: stoppedViews.map(row => row.map(stops => Object.fromEntries(stops))),
        chassisClearance: [minClearance, maxClearance], maxWheelError,
        observedSurfaces: surfaces.map(row => row.map(values => [...values].sort())),
        finalPositions: finalViews.map(row => row.map(car => car.position)) }));
    };
    await withDrivers(async connect => {
      try {
        await drive(connect);
      } catch (error) {
        console.error("Coastal replay failed before cleanup: " + error.stack);
        trace("failed");
        throw error;
      } finally {
        sessions.forEach(session => session.dispose());
        stalled.resolve();
      }
    });
  } finally {
    t.signal.removeEventListener("abort", aborted);
    sessions.forEach(session => session.dispose());
    stalled.resolve();
    await Promise.all([blockedGateway.close(), readyGateway.close()]);
  }
});

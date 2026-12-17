import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { setTimeout as pause } from "node:timers/promises";
import { reviseCockpit } from "../../frontend/src/store/input/protocol/cockpitMasks.ts";
import { binary, observedVehicle, spawnGroundedPair, withDrivers } from "./driver-fixture.mjs";

for (const fixtureName of ["regional-contract.json", "regional-model-contract.json"]) {
const document = JSON.parse(await readFile(new URL("../../frontend/tests/fixtures/" + fixtureName, import.meta.url), "utf8"));
const measuredModels = document.regional_manifest.version === 3;
const manifest = document.regional_manifest;
const sectorIds = manifest.sectors.map(sector => sector.id);
const sourceFor = id => manifest.sectors.find(sector => sector.id === id).source_hash;
const simulationHz = 60;

function latestOrWait(driver, type, matches = () => true) {
  const previous = driver.latest.get(type);
  return previous && matches(previous) ? Promise.resolve(previous)
    : driver.wait(packet => packet.type === type && matches(packet));
}

function admittedMap(driver, world) {
  const packet = driver.latest.get("map_snapshot");
  assert.equal(packet?.world_id, world);
  assert.equal(packet.data.map_id, document.map_id);
  assert.ok(packet.data.map_revision);
  assert.deepEqual(packet.data.regional_manifest, manifest);
  const ids = packet.data.authored_layout.objects.map(object => object.id);
  assert.equal(ids.length, measuredModels ? 10 : 8);
  assert.equal(ids.filter(id => id === "u4-bridge-deck").length, 1);
  const bridge = manifest.shared_features.find(item => item.object_id === "u4-bridge-deck");
  assert.equal(bridge.owner_sector_id, sectorIds[0]);
  assert.deepEqual(bridge.sector_ids, sectorIds);
  return packet.data;
}

function binding(state) {
  const { world_id, map_revision, source_hash, collision_index_digest, epoch } = state;
  return { world_id, map_revision, source_hash, collision_index_digest, epoch };
}

function readiness(driver, scope) {
  let sequence = 0;
  return async (ids, overrides = {}) => {
    const request = { type: "regional_ready", ...binding(scope), seq: ++sequence,
      ready: ids.map(id => ({ id, source_hash: sourceFor(id) })), ...overrides };
    const pending = driver.wait(packet => packet.type === "regional_receipt"
      && packet.request_epoch === request.epoch && packet.seq === request.seq);
    driver.send(request);
    const receipt = await pending;
    assert.deepEqual(binding(receipt), binding(scope), "Receipts carry the current admitted scope");
    return receipt;
  };
}

// Snapshot collider corners are transformed by the actual chassis quaternion.
// Include the wheel envelope so a centre-only boundary clamp cannot pass.
function footprintX(car) {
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
  return { min: Math.min(...xs), max: Math.max(...xs) };
}

// Readiness is deliberately controlled at the real socket boundary here.
// This proves authoritative admission/holds and replication, not a rendered
// frame, GPU resource disposal, a streamed upper-deck drive, or phone performance.
test((measuredModels ? "Measured model roads: " : "Primitive roads: ") + "regional readiness holds one supported BRZ while its peer crosses, then retries and reconnects", {
  skip: !binary && "Set AVENSKY_TEST_GAME_BIN to the built staging-capable server",
  timeout: 120_000,
}, t => withDrivers(async connect => {
  const first = await connect("RegionalWest", "male");
  const second = await connect("RegionalEast", "female");
  const { world_id } = await first.ok("world_create", { name: "Regional readiness", map: document.map_id, listed: true });
  await first.ok("mode_join", { mode: "editor", hero: "brz", map: document.map_id });
  await first.ok("editor_apply", { world_id, document });
  await first.ok("mode_leave");
  await spawnGroundedPair([first, second], world_id, document.map_id);
  let drivers = [first, second].sort((a, b) => a.vehicle().position[0] - b.vehicle().position[0]);
  let [west, east] = drivers;
  const map = admittedMap(west, world_id);
  assert.equal(admittedMap(east, world_id).map_revision, map.map_revision);
  assert.ok(Math.abs(west.vehicle().position[0] + 80) < .25);
  assert.ok(Math.abs(east.vehicle().position[0] - 80) < .25);

  async function scopeFor(driver) {
    const scope = await latestOrWait(driver, "regional_state", packet => packet.world_id === world_id
      && packet.map_revision === map.map_revision && packet.source_hash === manifest.source_hash);
    assert.equal(typeof scope.epoch, "string");
    assert.ok(scope.epoch.length > 0);
    assert.match(scope.collision_index_digest, /^[a-f0-9]{64}$/,
      "Regional state must bind readiness to one native collision release");
    return scope;
  }
  const westScope = await scopeFor(west), eastScope = await scopeFor(east);
  let publishWest = readiness(west, westScope);
  const publishEast = readiness(east, eastScope);
  let accepted = await publishWest([sectorIds[0]]);
  assert.equal(accepted.ok, true, accepted.message);
  assert.deepEqual(accepted.ready, [sectorIds[0]]);
  const peerAccepted = await publishEast(sectorIds);
  assert.equal(peerAccepted.ok, true, peerAccepted.message);
  assert.deepEqual(new Set(peerAccepted.ready), new Set(sectorIds));

  const sequences = new WeakMap();
  function input(driver, throttle, brake = 0, cockpit_mask) {
    const seq = (sequences.get(driver) ?? 0) + 1;
    sequences.set(driver, seq);
    driver.send({ type: "input", seq, dt: 1 / 30, throttle, brake, steer: 0,
      handbrake: 0, vehicleMask: 1, playerMask: 0, ...(cockpit_mask === undefined ? {} : { cockpit_mask }) });
  }
  function observe() {
    return drivers.map(observer => {
      assert.equal(observer.latest.get("snapshot").world_id, world_id);
      return drivers.map((driver, index) => {
        const car = observedVehicle(observer, driver), [x, y, z] = car.position;
        const clearance = y - (measuredModels ? 6 : 6 + .04 * x);
        assert.equal(car.room_id, world_id);
        assert.ok(Math.abs(z - (index === 0 ? -2 : 2)) < .65, "BRZ left its fixture lane: " + car.position);
        assert.ok(clearance > .65 && clearance < 1.15, "Road clearance: " + clearance + " at " + car.position);
        assert.equal(car.wheels.filter(wheel => wheel.grounded).length, 4, "Lost tire support at " + car.position);
        if (measuredModels) for (const wheel of car.wheels) {
          // tire_contact is emitted only for skid marks. Wheel centers always
          // reflect the final suspension cast, including nonslipping tires.
          const bottom = wheel.position[1] - wheel.radius;
          assert.ok(Math.abs(bottom - 6) < .04,
            "Wheel support must meet measured asphalt above the lower primitive land: " + bottom);
          if (wheel.tire_contact) assert.ok(Math.abs(wheel.tire_contact[1] - 6) < .03,
            "A reported skid contact must lie on measured asphalt: " + wheel.tire_contact);
        }
        return car;
      });
    });
  }
  async function phase(label, seconds, done, control, inspect = () => {}) {
    const startTick = Math.min(...drivers.map(driver => driver.latest.get("snapshot").data.tick));
    const started = performance.now();
    for (;;) {
      const views = observe();
      const ticks = Math.min(...drivers.map(driver => driver.latest.get("snapshot").data.tick)) - startTick;
      inspect(views, ticks);
      if (done(views, ticks)) return views;
      assert.ok(ticks < seconds * simulationHz && performance.now() - started < seconds * 1500 + 5000,
        label + " timed out: " + JSON.stringify({ ticks, positions: views.map(row => row.map(car => car.position)),
          readiness: drivers.map(driver => driver.latest.get("regional_state")) }));
      control(views);
      await pause(33);
    }
  }

  let heldAt, peerAtHold, peerStopped = false, furthestHeldFootprint = -Infinity;
  const crossing = await phase("Peer crossing while west readiness is held", 25,
    views => heldAt !== undefined && west.latest.get("snapshot").data.tick - heldAt >= 90
      && views.every(row => row[1].position[0] < -22 && Math.abs(row[1].speed) < .15),
    views => {
      const a = views[0][0], b = views[1][1];
      peerStopped ||= b.position[0] < -24;
      input(west, a.speed < 9 ? .7 : 0, a.speed > 9.7 ? .2 : 0);
      input(east, !peerStopped && b.speed < 7 ? .65 : 0, peerStopped ? 1 : b.speed > 7.7 ? .2 : 0);
    }, views => {
      for (const row of views) {
        const extent = footprintX(row[0]).max;
        furthestHeldFootprint = Math.max(furthestHeldFootprint, extent);
        assert.ok(extent <= .025, "An unready sector received part of the BRZ footprint: " + extent);
      }
      const state = west.latest.get("regional_state");
      if (heldAt === undefined && state.held && state.required.includes(sectorIds[1])) {
        heldAt = west.latest.get("snapshot").data.tick;
        peerAtHold = Math.min(...views.map(row => row[1].position[0]));
      }
    });
  assert.ok(west.vehicle().position[0] > -5, "The hold must occur at the boundary, not at departure");
  assert.ok(crossing.every(row => row[1].position[0] < peerAtHold - 10), "The other driver must continue during the hold");
  const holdTicks = west.latest.get("snapshot").data.tick - heldAt;

  for (const [ids, overrides] of [
    [sectorIds, { map_revision: "stale-" + map.map_revision }],
    [sectorIds, { ready: sectorIds.map(id => ({ id, source_hash: id === sectorIds[1] ? "0".repeat(64) : sourceFor(id) })) }],
    [[], {}],
  ]) {
    const rejected = await publishWest(ids, overrides);
    assert.equal(rejected.ok, false, "Stale scope, failed preparation and dropping occupied support must reject");
    assert.equal(rejected.accepted_seq, accepted.accepted_seq);
    assert.deepEqual(rejected.ready, accepted.ready);
    assert.equal(rejected.held, true);
    for (const row of observe()) assert.ok(footprintX(row[0]).max <= .025);
  }
  accepted = await publishWest(sectorIds);
  assert.equal(accepted.ok, true, accepted.message);
  assert.equal(accepted.accepted_seq, accepted.seq);
  let westStopped = false;
  await phase("Retry crosses east", 10,
    views => views.every(row => row[0].position[0] > 22 && Math.abs(row[0].speed) < .15),
    views => {
      const car = views[0][0];
      westStopped ||= car.position[0] > 24;
      input(west, !westStopped && car.speed < 8 ? .7 : 0, westStopped ? 1 : car.speed > 8.7 ? .2 : 0);
      input(east, 0, 1);
    });

  const retained = west.vehicle(), oldPlayer = west.self();
  const reconnect = west.reconnect;
  await west.close();
  west = await reconnect();
  drivers = [west, east];
  const restored = await latestOrWait(west, "session_restored");
  assert.equal(restored.preserved, true, restored.reason);
  assert.equal(restored.reason, "PRESERVED");
  await latestOrWait(west, "snapshot", packet => packet.world_id === world_id && west.vehicle());
  await latestOrWait(east, "snapshot", packet => packet.world_id === world_id
    && packet.data.entities.some(car => car.id === west.self()) && !packet.data.entities.some(car => car.id === oldPlayer));
  assert.notEqual(west.self(), oldPlayer);
  assert.equal(admittedMap(west, world_id).map_revision, map.map_revision);
  const resumedScope = await scopeFor(west);
  assert.notEqual(resumedScope.epoch, westScope.epoch);
  assert.equal(resumedScope.accepted_seq, 0);
  assert.deepEqual(resumedScope.ready, []);
  assert.equal(resumedScope.held, true);
  for (const row of observe()) {
    assert.equal(row[0].vehicle_id, retained.vehicle_id);
    assert.equal(row[0].team, retained.team);
    assert.ok(Math.hypot(...row[0].position.map((value, axis) => value - retained.position[axis])) < .15,
      "Reconnect must retain the stopped body, not use its original spawn pad");
  }
  publishWest = readiness(west, resumedScope);
  const staleEpoch = await publishWest(sectorIds, { epoch: westScope.epoch });
  assert.equal(staleEpoch.ok, false);
  assert.equal(staleEpoch.accepted_seq, 0);
  assert.deepEqual(staleEpoch.ready, []);
  await phase("Reconnect remains supported before fresh readiness", 3, (_, ticks) => ticks >= 60,
    () => { input(west, .7); input(east, 0, 1); }, views => {
      for (const row of views) assert.ok(Math.abs(row[0].position[0] - retained.position[0]) < .1,
        "An old epoch must not release the retained body");
    });

  input(west, 0, 1);
  const resumedReady = await publishWest(sectorIds);
  assert.equal(resumedReady.ok, true, resumedReady.message);
  const reverse = reviseCockpit(west.vehicle().cockpit_mask, { automatic: true, gear: 7 }, 2);
  await phase("Select reverse while stopped", 3,
    views => views.every(row => ((row[0].cockpit_mask >>> 7) & 15) === 7),
    () => { input(west, 0, 1, reverse); input(east, 0, 1); });
  let returned = false;
  const finalViews = await phase("Retained BRZ crosses back west", 15,
    views => views.every(row => row[0].position[0] < -16 && Math.abs(row[0].speed) < .15),
    views => {
      const car = views[0][0], speed = Math.abs(car.speed);
      returned ||= car.position[0] < -18;
      input(west, !returned && speed < 5 ? .6 : 0, returned ? 1 : speed > 5.7 ? .2 : 0);
      input(east, 0, 1);
    });
  for (const driver of drivers) admittedMap(driver, world_id);
  t.diagnostic(JSON.stringify({ fixtureName, world_id, map_revision: map.map_revision, source_hash: manifest.source_hash,
    holdTicks, furthestHeldFootprint, peerMetresWhileHeld: peerAtHold - crossing[0][1].position[0],
    restored: restored.reason, finalPositions: finalViews.map(row => row.map(car => car.position)) }));
}));
}

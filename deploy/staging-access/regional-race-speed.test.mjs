import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { binary, withDrivers } from "./driver-fixture.mjs";

const candidate = "46e8f286c2ce06a270cd74ee6e7d72558b2b0fc2e02d8cf914942291614dddcf";
const roomPath = process.env.AVENSKY_TEST_REGIONAL_ROOM;
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const planar = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

async function normalArrival(driver) {
  const world = driver.latest.get("social_state")?.data.regional_world_id;
  assert.ok(Number.isSafeInteger(world));
  const ticket = randomUUID();
  const joined = await driver.ok("world_join", { world_id: world, garage_departure: ticket });
  assert.equal(joined.world_id, world);
  assert.equal(joined.map, "binational_practice");
  let entered = false;
  try {
    const pending = driver.wait(p => p.type === "spawn_ready" || p.type === "spawn_error", 15000);
    driver.send({ type: "spawn_request", map: joined.map, vehicle: "brz", mode: "sandbox" });
    const spawn = await pending;
    assert.equal(spawn.type, "spawn_ready", spawn.message);
    assert.equal(spawn.vehicle, "brz");
    await driver.wait(p => p.type === "snapshot"
      && driver.vehicle()?.wheels?.filter(w => w.grounded).length === 4, 15000);
    entered = true;
  } finally {
    await driver.ok("garage_departure_finish", { world_id: world, garage_departure: ticket, entered });
  }
  return world;
}

async function drive(driver, race) {
  const start = driver.vehicle().position;
  let previous = start, previousTick = driver.latest.get("snapshot").data.tick;
  let seq = 0, peak = 0, peakPlanar = 0, movingFrames = 0, minimumWheels = 4;
  async function advance(throttle, brake) {
    const pending = driver.wait(packet => packet.type === "snapshot" && packet.data.tick > previousTick);
    driver.send({ type: "input", seq: ++seq, dt: 1 / 30, throttle, brake, steer: 0,
      handbrake: brake, vehicleMask: 1, playerMask: 0 });
    const { data } = await pending;
    const car = data.entities.find(entity => entity.id === driver.self());
    assert.equal(car.vehicle_id, "brz");
    const speed = planar(car.position, previous) * 60 / (data.tick - previousTick);
    peak = Math.max(peak, car.speed);
    peakPlanar = Math.max(peakPlanar, speed);
    if (speed > 3.6 && car.speed > 3.6) movingFrames++;
    minimumWheels = Math.min(minimumWheels, car.wheels.filter(w => w.grounded).length);
    previous = car.position;
    previousTick = data.tick;
  }
  for (let i = 0; i < 120; i++) {
    await advance(1, 0);
    if (race ? movingFrames >= 5 && peak >= 5 : planar(start, previous) >= 3.5) break;
  }
  const poweredMetres = planar(start, previous);
  for (let i = 0; i < 80; i++) {
    await advance(0, 1);
    if (i >= 10 && driver.vehicle().speed < 0.10) break;
  }
  assert.ok(poweredMetres > 2.0);
  assert.equal(minimumWheels, 4);
  assert.ok(driver.vehicle().speed < 0.15);
  if (race) {
    assert.ok(peakPlanar > 4.2 && movingFrames >= 3, "Expected sustained signed movement past 3 m/s");
  } else {
    // The game applies the planar limit before physics integrates the next tick.
    assert.ok(peak >= 2.75 && peak < 3.4 && peakPlanar < 3.4,
      `Diagnostic snapshot ${peak} m/s, position-derived ${peakPlanar} m/s`);
  }
  return { poweredMetres, snapshotPeakMps: peak, planarPeakMps: peakPlanar,
    framesAbove3_6Mps: movingFrames, minimumGroundedWheels: minimumWheels,
    finalSpeedMps: driver.vehicle().speed };
}

test("only the explicitly selected, exact private regional release admits road speed",
  { skip: !roomPath || !binary }, async () => {
    const source = resolve(roomPath);
    const manifest = await readFile(join(source, "manifest.json"));
    assert.equal(sha(manifest), candidate);
    const collision = JSON.parse(manifest).collision_sha256;
    const document = JSON.parse(await readFile(join(source, "world.json")));
    const variant = await mkdtemp(join(tmpdir(), "regional-speed-other-"));
    const variantManifest = Buffer.concat([manifest, Buffer.from("\n")]);
    const initial = { version: 1, next_world: 3, profiles: {}, groups: {}, worlds: {
      2: { id: 2, name: "Regional test", map: "binational_practice", owner_id: null, mode: null,
        listed: true, max_players: 8, password_hash: null, invite_code: randomBytes(12).toString("hex") } },
      world_invites: [], friend_requests: [], authored: { main_world: 2, documents: { 2: document } } };
    const fields = ["AVENLAB_STAGING_MIXED_DIR", "AVENLAB_STAGING_MIXED_SHA256", "AVENLAB_STAGING_RACE_SHA256"];
    const prior = fields.map(key => process.env[key]);
    try {
      for (const file of ["collision.bin", "world.json", "prefabs.json", "models"]) {
        await symlink(join(source, file), join(variant, file));
      }
      await writeFile(join(variant, "manifest.json"), variantManifest);
      for (const [scenario, path, approved, request, limit] of [
        ["default", source, candidate, undefined, 3],
        ["different-release", variant, sha(variantManifest), candidate, 3],
        ["approved", source, candidate, candidate, 20],
      ]) {
        process.env[fields[0]] = path;
        process.env[fields[1]] = approved;
        if (request) process.env[fields[2]] = request;
        else delete process.env[fields[2]];
        // Exercise an existing, unassigned default hub on the approved release.
        // The other two cases keep their explicit main and saved document.
        const saved = structuredClone(initial);
        if (scenario === "approved") {
          saved.worlds[2].name = "San Diego–Baja";
          saved.authored.main_world = null;
        }
        await withDrivers(async open => {
          const pair = [], admissions = [];
          for (const [i, body] of ["male", "female"].entries()) {
            const driver = await open("Driver" + randomBytes(4).toString("hex"), body);
            const state = driver.latest.get("social_state").data;
            assert.equal(state.regional_world_id, 2);
            assert.equal(state.main_world_id, state.regional_world_id);
            const world = await normalArrival(driver);
            const identity = await driver.ok("regional_installation_get", { world_id: world });
            assert.equal(identity.world_id, identity.main_world_id);
            assert.equal(identity.native.source, "regional_mixed");
            assert.equal(identity.native.manifest_sha256, approved);
            assert.equal(identity.native.collision_sha256, collision);
            assert.equal(identity.native.speed_limit_mps, limit);
            assert.equal(identity.native.halted, false);
            admissions[i] = identity;
            pair.push(driver);
          }
          assert.notEqual(admissions[0].career_id, admissions[1].career_id);
          assert.notEqual(admissions[0].profile_id, admissions[1].profile_id);
          const drives = [];
          for (const driver of pair) {
            drives.push(await drive(driver, limit === 20));
            const status = await driver.ok("regional_installation_get", { world_id: 2 });
            assert.equal(status.native.halted, false);
          }
          console.log("REGIONAL_SPEED_EVIDENCE", JSON.stringify({
            scenario, manifest: approved, collision, preStepLimitMps: limit, drives,
          }));
        }, 60000, saved);
      }
    } finally {
      for (const [i, key] of fields.entries()) {
        if (prior[i] === undefined) delete process.env[key];
        else process.env[key] = prior[i];
      }
      await rm(variant, { recursive: true, force: true });
    }
  });

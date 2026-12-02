import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { setTimeout as pause } from "node:timers/promises";
import { testerAccounts } from "./accounts.mjs";
import { gameBridge, gameSocketGate } from "./game-bridge.mjs";
import { createPortal } from "./portal.mjs";

const origin = "https://staging.avensky.com";
const binary = process.env.AVENSKY_TEST_GAME_BIN;

async function listen(server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return server.address().port;
}

// Exercise the real protocol and physics. No test-only placement or invented
// quest acknowledgement moves these actors into interaction range.
function client(socket) {
  const latest = new Map(), waiting = new Set();
  let sequence = 0;
  socket.addEventListener("message", event => {
    if (typeof event.data !== "string") return;
    const packet = JSON.parse(event.data);
    latest.set(packet.type, packet);
    for (const waiter of [...waiting]) if (waiter.predicate(packet)) {
      waiting.delete(waiter); clearTimeout(waiter.timer); waiter.resolve(packet);
    }
  });
  const wait = (predicate, milliseconds = 8000) => new Promise((resolve, reject) => {
    const waiter = { predicate, resolve, timer: setTimeout(() => {
      waiting.delete(waiter);
      const frame = latest.get("hub_actors");
      const actors = frame?.actors.map(actor => ({
        id: actor.id, grounded: actor.grounded, phase: actor.transition?.kind ?? "walking",
        start_tick: actor.transition?.start_tick, duration_ticks: actor.transition?.duration_ticks,
      }));
      reject(Error("Timed out waiting for a Tech Yard protocol event; latest hub state: "
        + JSON.stringify({ tick: frame?.tick, actors })));
    }, milliseconds) };
    waiting.add(waiter);
  });
  const send = packet => socket.send(JSON.stringify(packet));
  const request = async (action, fields = {}) => {
    const request_id = "yard-" + ++sequence;
    const response = wait(packet => packet.type === "social_result" && packet.request_id === request_id);
    send({ type: "social_request", action, request_id, ...fields });
    return response;
  };
  const ok = async (action, fields) => {
    const response = await request(action, fields);
    assert.equal(response.ok, true, `${action}: ${response.message ?? "rejected"}`);
    return response.data;
  };
  const self = () => latest.get("welcome")?.player_id;
  const feet = () => latest.get("hub_actors")?.actors.find(actor => actor.id === self());
  const vehicle = () => latest.get("snapshot")?.data.entities.find(entity => entity.id === self());
  const walkTo = async (world, x, z) => {
    const deadline = Date.now() + 12000;
    try {
      while (Date.now() < deadline) {
        const actor = feet();
        assert(actor, "the walker is present in its real room snapshot");
        const dx = x - actor.feet[0], dz = z - actor.feet[2], distance = Math.hypot(dx, dz);
        if (distance < .38 && actor.grounded) return;
        send({ type: "hub_motion", world_id: world, x: dx / Math.max(1, distance), z: dz / Math.max(1, distance), run: distance > 1, jump: 0 });
        await pause(75);
      }
      assert.fail(`Walking route blocked at ${JSON.stringify(feet()?.feet)} toward ${JSON.stringify([x, z])}`);
    } finally { send({ type: "hub_motion", world_id: world, x: 0, z: 0, run: false, jump: 0 }); }
  };
  return { latest, wait, send, request, ok, self, feet, vehicle, walkTo, close() {
    for (const waiter of waiting) clearTimeout(waiter.timer);
    waiting.clear(); socket.close();
  } };
}

test("two signed-in drivers share Tech Yard arrivals, Uri's conversation and one committed key handoff", {
  skip: !binary && "Set AVENSKY_TEST_GAME_BIN to the built staging-capable server",
  timeout: 100_000,
}, async () => {
  const dir = await mkdtemp(join(tmpdir(), "avensky-tech-yard-"));
  const staging = join(dir, "staging");
  await mkdir(staging);
  const key = randomBytes(32).toString("hex");
  const reservation = createServer(), port = await listen(reservation);
  await new Promise(resolve => reservation.close(resolve));
  const game = spawn(binary, [], {
    env: { ...process.env, AVENLAB_ENV: "staging", AVENLAB_PLAYER_ACCOUNTS: "1", AVENLAB_BIND: "127.0.0.1:" + port,
      AVENLAB_SOCIAL_PATH: join(staging, "social.json"), AVENLAB_STAGING_SIGN_IN_KEY: key },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const stopped = once(game, "exit"), drivers = [];
  let accounts, portal, gate, serverLog = "";
  game.stderr.on("data", bytes => { serverLog = (serverLog + bytes).slice(-5000); });
  try {
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(Error("Game server did not start: " + serverLog)), 15000);
      let output = "";
      game.stdout.on("data", bytes => {
        output += bytes;
        if (output.includes("WebSocket listening on")) { clearTimeout(timeout); resolve(); }
      });
      game.once("error", error => { clearTimeout(timeout); reject(error); });
    });
    const bridge = gameBridge(key, `ws://127.0.0.1:${port}/__alpha_bridge`);
    accounts = testerAccounts(join(staging, "social.sqlite3"), randomBytes(32), bridge);
    portal = createPortal({ origin, accounts, game: bridge });
    gate = gameSocketGate({ origin, accounts, key });
    const portalUrl = "http://127.0.0.1:" + await listen(portal);
    const gateUrl = "http://127.0.0.1:" + await listen(gate) + "/socket";
    async function connect(name, body) {
      const email = `${name.toLowerCase()}@example.test`;
      const { code } = accounts.issueInvite(email);
      const enrolled = await fetch(portalUrl + "/__alpha/enroll", {
        method: "POST", headers: { origin }, redirect: "manual",
        body: new URLSearchParams({ email, password: "isolated yard playtest password", invite: code }),
      });
      assert.equal(enrolled.status, 303);
      const cookie = enrolled.headers.get("set-cookie").split(";")[0];
      const admitted = await fetch(gateUrl, { headers: { origin, cookie } });
      assert.equal(admitted.status, 204);
      const headers = { Origin: origin };
      for (const [header, value] of admitted.headers) if (header.startsWith("x-avensky-alpha-")) headers[header] = value;
      const driver = client(new WebSocket(`ws://127.0.0.1:${port}/ws/`, { headers }));
      drivers.push(driver);
      await driver.wait(packet => packet.type === "social_state");
      await driver.ok("character_create", { name, style: "street", body });
      return driver;
    }
    const a = await connect("YardA", "male"), b = await connect("YardB", "female");
    const world = a.latest.get("social_state").data.garage_world_id;
    assert.equal(world, b.latest.get("social_state").data.garage_world_id);
    const joins = await Promise.all([a.ok("world_join", { world_id: world }), b.ok("world_join", { world_id: world })]);
    for (const admission of joins) assert.equal(admission.map, "harbor_gate");
    for (const [driver, vehicle] of [[a, "sierra"], [b, "brz"]]) {
      const response = driver.wait(packet => ["spawn_ready", "spawn_error"].includes(packet.type));
      driver.send({ type: "spawn_request", map: "harbor_gate", vehicle, mode: "sandbox" });
      const spawned = await response;
      assert.equal(spawned.type, "spawn_ready", spawned.message);
      assert.equal(spawned.vehicle, vehicle);
    }
    await Promise.all(drivers.map(driver => driver.wait(packet => packet.type === "snapshot" && packet.data.entities.length === 2)));
    const cars = drivers.map(driver => driver.vehicle());
    assert(cars.every(Boolean));
    const separation = Math.hypot(cars[0].position[0] - cars[1].position[0], cars[0].position[2] - cars[1].position[2]);
    assert(separation > 3.5, "arrivals occupy separate authored bay spaces");
    assert.equal(a.latest.get("map_snapshot").data.map_revision, b.latest.get("map_snapshot").data.map_revision);

    await pause(500); // Let the real suspension settle before asking to exit.
    for (const driver of drivers) {
      const result = driver.wait(packet => packet.type === "hub_result" && packet.request === 1);
      driver.send({ type: "hub_interact", world_id: world, request: 1 });
      const reply = await result;
      assert.equal(reply.walking, true, reply.message);
    }
    // Debug integration servers measured about 14 ticks/s, so the 348-tick exit
    // needs about 25 s of wall time. Wait for authority completion, not a sleep.
    await Promise.all(drivers.map(driver => driver.wait(packet => packet.type === "hub_actors"
      && packet.actors.length === 2
      && packet.actors.every(actor => !actor.transition && actor.grounded), 30_000)));
    const initial = await Promise.all(drivers.map(driver => driver.ok("uri_get")));
    for (const value of initial) assert.equal(value.uri.stage, "meet");
    const uri = initial[0].uri, mutation = { world_id: world, revision: uri.revision };
    const layout = a.latest.get("map_snapshot").data.authored_layout;
    const uriAnchor = layout.objects.find(object => object.id === "quest-uri");
    const offset = uri.npc.position.map((value, axis) => value - uriAnchor.position[axis]);
    const point = id => layout.objects.find(object => object.id === id).position.map((value, axis) => value + offset[axis]);
    const receiving = point("tech-yard-uri-approach");
    const forecourt = Math.max(...cars.map(car => car.position[2]
      + (car.collider.chassis_offset?.[2] ?? 0) + car.collider.chassis_half_extents[2])) + 1.4;
    // Clear the front of the parked vehicle, pass the actual bay, and use the
    // public forecourt beyond both car noses. Uri's final position comes from
    // the admitted map; a shorter car must not cut across the longer neighbor.
    for (const driver of drivers) {
      await driver.walkTo(world, driver.feet().feet[0], forecourt);
      await driver.walkTo(world, receiving[0], forecourt);
      await driver.walkTo(world, receiving[0], receiving[2]);
    }
    assert.equal((await a.ok("uri_talk", mutation)).uri.npc.owned, true);
    const occupied = await b.request("uri_talk", mutation);
    assert.equal(occupied.ok, false, "a second career cannot take an occupied NPC turn");
    const bystanderHandoff = b.wait(packet => packet.type === "social_state" && packet.data.uri?.handoff?.player_id === a.self());
    const accepted = (await a.ok("uri_accept", mutation)).uri;
    const sharedHandoff = (await bystanderHandoff).data.uri.handoff;
    assert.equal(accepted.stage, "loaned");
    assert.equal(accepted.loan.vehicle_id, "sierra");
    assert.equal(accepted.loan.lender, "uri");
    assert.equal(accepted.loan.provenance, "shop_demonstrator");
    assert.equal(accepted.handoff.id, sharedHandoff.id, "both clients see the same committed handoff");
    const repeated = (await a.ok("uri_accept", mutation)).uri;
    assert.equal(repeated.loan.id, accepted.loan.id, "retry preserves the original loan");
    if (repeated.handoff) assert.equal(repeated.handoff.id, accepted.handoff.id, "retry cannot create a second handoff");
    const other = (await b.ok("uri_get")).uri;
    assert.equal(other.stage, "meet");
    assert.equal(other.loan, null, "another player's handoff cannot grant this career a loan");
    assert.equal(a.latest.get("social_state").data.profile.progression.cash, 0);
    assert.equal(b.latest.get("social_state").data.profile.progression.cash, 0);
    assert.equal(a.latest.get("social_state").data.current_world_id, world);
    assert.equal(b.latest.get("social_state").data.current_world_id, world);
  } finally {
    for (const driver of drivers) driver.close();
    for (const server of [portal, gate]) if (server?.listening) await new Promise(resolve => server.close(resolve));
    accounts?.close();
    game.kill(); await stopped;
    await rm(dir, { recursive: true, force: true });
  }
});

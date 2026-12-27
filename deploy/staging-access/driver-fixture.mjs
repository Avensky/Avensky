import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { gameClient } from "./game-client.mjs";
import { testerAccounts } from "./accounts.mjs";
import { gameBridge, gameSocketGate } from "./game-bridge.mjs";
import { createPortal } from "./portal.mjs";

const origin = "https://staging.avensky.com";
export const binary = process.env.AVENSKY_TEST_GAME_BIN;

async function listen(server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return server.address().port;
}

export async function withDrivers(run, startupMs = 15000, initialSocial) {
  const dir = await mkdtemp(join(tmpdir(), "avensky-drivers-"));
  const staging = join(dir, "staging");
  await mkdir(staging);
  if (initialSocial) await writeFile(join(staging, "social.json"), JSON.stringify(initialSocial));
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
      const timeout = setTimeout(() => reject(Error("Game server did not start: " + serverLog)), startupMs);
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
        body: new URLSearchParams({ email, password: randomBytes(24).toString("base64url"), invite: code }),
      });
      assert.equal(enrolled.status, 303);
      const cookie = enrolled.headers.get("set-cookie").split(";")[0];
      const reconnect = () => open(cookie);
      const driver = await reconnect();
      await driver.ok("character_create", { name, style: "street", body });
      return Object.assign(driver, { reconnect });
    }
    async function open(cookie) {
      const admitted = await fetch(gateUrl, { headers: { origin, cookie } });
      assert.equal(admitted.status, 204);
      const headers = { Origin: origin };
      for (const [header, value] of admitted.headers) if (header.startsWith("x-avensky-alpha-")) headers[header] = value;
      const driver = gameClient(new WebSocket(`ws://127.0.0.1:${port}/ws/`, { headers }));
      drivers.push(driver);
      await driver.wait(packet => packet.type === "social_state");
      return driver;
    }
    await run(connect, drivers);
  } finally {
    await Promise.all(drivers.map(driver => driver.close()));
    for (const server of [portal, gate]) if (server?.listening) await new Promise(resolve => server.close(resolve));
    accounts?.close();
    game.kill(); await stopped;
    await rm(dir, { recursive: true, force: true });
  }
}

export async function spawnGroundedPair(drivers, world_id, map, setups = new Map()) {
  for(const driver of drivers){
    await driver.ok("world_join",{world_id});
    const result=driver.wait(p=>["spawn_ready","spawn_error"].includes(p.type));
    const {vehicle = "brz", ride} = setups.get(driver) ?? {};
    driver.send({type:"spawn_request",map,vehicle,mode:"sandbox",ride});
    const ready=await result;
    assert.equal(ready.type,"spawn_ready",ready.message);
    await driver.wait(p=>p.type==="snapshot" && driver.vehicle());
  }
  await Promise.all(drivers.map(observer => {
    let firstGroundedTick;
    // Wait in simulation ticks: a slow server can still be settling the second
    // car long after a fixed delay has expired on the socket client.
    return observer.wait(packet => {
      if (packet.type !== "snapshot") return false;
      const {entities, tick} = packet.data;
      const grounded = drivers.every(driver => entities.find(entity => entity.id === driver.self())
        ?.wheels.filter(wheel => wheel.grounded).length === 4);
      if (!grounded) { firstGroundedTick = undefined; return false; }
      firstGroundedTick ??= tick;
      return tick - firstGroundedTick >= 15;
    }, 15000);
  }));
  return drivers;
}

export function observedVehicle(observer, driver) {
  const car = observer.latest.get("snapshot").data.entities.find(entity => entity.id === driver.self());
  assert.ok(car, "Both vehicles must remain present on both sockets");
  return car;
}

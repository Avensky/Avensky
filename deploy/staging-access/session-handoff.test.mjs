import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import test from "node:test";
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

// Subscribe before handing the socket back. A single read may deliver welcome
// and social_state together, and a rejected duplicate may close immediately.
function waitForSocket(socket, type, phase, milliseconds, accepts = () => true) {
  return new Promise((resolve, reject) => {
    const listeners = new AbortController();
    const { signal } = listeners;
    const timer = setTimeout(() => fail(new Error(phase + " timed out after " + milliseconds + " ms")), milliseconds);
    function cleanup() {
      clearTimeout(timer);
      listeners.abort();
    }
    function fail(error) {
      cleanup();
      reject(error);
    }
    socket.addEventListener(type, event => {
      try {
        if (!accepts(event)) return;
        cleanup();
        resolve(event);
      } catch (error) { fail(error); }
    }, { signal });
    socket.addEventListener("error", () => fail(new Error(phase + " encountered a socket error")), { signal });
    if (type !== "close") socket.addEventListener("close", event =>
      fail(new Error(phase + " closed early with code " + event.code)), { signal });
  });
}

test("the newest successful device sign-in immediately takes over the real game", {
  skip: !binary && "Set AVENSKY_TEST_GAME_BIN to a built staging-capable game server",
  timeout: 30_000,
}, async () => {
  const dir = await mkdtemp(join(tmpdir(), "avensky-handoff-"));
  const key = randomBytes(32).toString("hex");
  const staging = join(dir, "staging");
  await mkdir(staging);
  const reservation = createServer();
  const port = await listen(reservation);
  await new Promise(resolve => reservation.close(resolve));
  const game = spawn(binary, [], {
    env: { ...process.env, AVENLAB_ENV: "staging", AVENLAB_PLAYER_ACCOUNTS: "1", AVENLAB_BIND: "127.0.0.1:" + port,
      AVENLAB_SOCIAL_PATH: join(staging, "social.json"), AVENLAB_STAGING_SIGN_IN_KEY: key },
    stdio: ["ignore", "pipe", "inherit"],
  });
  const stopped = once(game, "exit");
  const sockets = [];
  let accounts, portal, gate;
  try {
    let ready = false;
    for await (const line of createInterface({ input: game.stdout })) {
      if (line.includes("WebSocket listening on")) { ready = true; break; }
    }
    assert.ok(ready, "game started on loopback");
    const bridge = gameBridge(key, `ws://127.0.0.1:${port}/__alpha_bridge`);
    assert.equal(await bridge.supportsSessionTakeover(), true);
    accounts = testerAccounts(join(staging, "social.sqlite3"), randomBytes(32), bridge);
    portal = createPortal({ origin, accounts, game: bridge });
    gate = gameSocketGate({ origin, accounts, key });
    const portalUrl = "http://127.0.0.1:" + await listen(portal);
    const gateUrl = "http://127.0.0.1:" + await listen(gate) + "/socket";
    const email = "handoff@example.test";
    const password = "isolated game handoff test";
    const post = (path, fields, cookie = "") => fetch(portalUrl + path, {
      method: "POST", headers: { origin, cookie }, body: new URLSearchParams(fields), redirect: "manual",
    });
    const verify = cookie => fetch(gateUrl, { headers: { origin, cookie } });
    async function connect(cookie, observe) {
      // Forward exactly the admission headers that the reverse proxy receives.
      const admission = await verify(cookie);
      assert.equal(admission.status, 204);
      const headers = { Origin: origin };
      for (const [key, value] of admission.headers)
        if (key.startsWith("x-avensky-alpha-")) headers[key] = value;
      const socket = new WebSocket(`ws://127.0.0.1:${port}/ws/`, { headers });
      sockets.push(socket);
      const event = await observe(socket);
      return { socket, event };
    }
    async function connectProfile(cookie, phase, profile) {
      const { socket } = await connect(cookie, socket => waitForSocket(socket, "message", phase, 4000, event => {
        const message = JSON.parse(event.data);
        if (message.type !== "social_state") return false;
        assert.equal(message.data.profile.id, profile);
        return true;
      }));
      return socket;
    }
    const { code } = accounts.issueInvite(email);
    const enrolled = await post("/__alpha/enroll", { email, password, invite: code });
    assert.equal(enrolled.status, 303);
    const cookieA = enrolled.headers.get("set-cookie").split(";")[0];
    const profile = accounts.viewer(cookieA.split("=")[1]).game_profile;
    const deviceA = await connectProfile(cookieA, "Initial device A profile", profile);
    const failed = await post("/sign-in", { email, password: "incorrect" });
    assert.equal(failed.status, 400);
    assert.equal((await verify(cookieA)).status, 204);

    // Device A stays connected after bad credentials. A successful new
    // sign-in takes over automatically without needing access to A.
    assert.equal(deviceA.readyState, WebSocket.OPEN);
    const displaced = waitForSocket(deviceA, "close", "Displaced device A close", 5000);
    const [closedA, signedIn] = await Promise.all([displaced, post("/sign-in", { email, password })]);
    assert.equal(signedIn.status, 303);
    assert.equal(signedIn.headers.get("location"), "/");
    const cookieB = signedIn.headers.get("set-cookie").split(";")[0];
    assert.equal(closedA.code, 4001);
    assert.equal((await verify(cookieA)).status, 401);
    const deviceB = await connectProfile(cookieB, "Replacement device B profile", profile);
    const { event: duplicate } = await connect(cookieB, socket => waitForSocket(socket, "close", "Duplicate tab close", 4000));
    assert.equal(duplicate.code, 4002);
    assert.equal((await post("/__alpha/sign-out", {}, cookieA)).status, 403);
    assert.equal((await verify(cookieB)).status, 204);
    assert.equal(deviceB.readyState, WebSocket.OPEN);

    // Switching back from another unattended device requires only a valid
    // new sign-in, and does not revive stale grants or change the profile.
    const displacedB = waitForSocket(deviceB, "close", "Displaced device B close", 5000);
    const [closedB, signedBack] = await Promise.all([displacedB, post("/sign-in", { email, password })]);
    assert.equal(closedB.code, 4001);
    assert.equal(signedBack.status, 303);
    const cookieC = signedBack.headers.get("set-cookie").split(";")[0];
    assert.equal((await verify(cookieA)).status, 401);
    assert.equal((await verify(cookieB)).status, 401);
    assert.equal((await post("/__alpha/sign-out", {}, cookieB)).status, 403);
    assert.equal((await verify(cookieC)).status, 204);
    await connectProfile(cookieC, "Returning device C profile", profile);
  } finally {
    for (const socket of sockets) socket.close();
    for (const server of [portal, gate]) {
      if (server?.listening) await new Promise(resolve => server.close(resolve));
    }
    accounts?.close();
    game.kill();
    await stopped;
    await rm(dir, { recursive: true, force: true });
  }
});

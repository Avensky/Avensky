import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer as createHttpServer } from "node:http";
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
const caddyBinary = process.env.AVENSKY_TEST_CADDY_BIN;

async function listen(server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return server.address().port;
}

// Exercise the actual checked-in Caddy routes using only synthetic loopback
// services. Replace listener addresses/root, not routing or auth directives.
async function startProxy(dir, portalPort, gatePort, gamePort) {
  const reservation = createServer();
  const port = await listen(reservation);
  await new Promise(resolve => reservation.close(resolve));
  const frontend = join(dir, "frontend");
  await mkdir(join(frontend, "assets"), { recursive: true });
  await writeFile(join(frontend, "index.html"), "synthetic protected root");
  await writeFile(join(frontend, "assets/game.js"), "synthetic protected module");
  const asset = createHttpServer((req, res) => {
    // Never forward account credentials to the private asset upstream.
    if (req.headers.cookie || req.headers.authorization) return res.writeHead(500).end();
    if (req.url !== "/__staging-assets/fixture/car.glb" || !["GET", "HEAD"].includes(req.method))
      return res.writeHead(404).end();
    res.writeHead(200, { "Content-Type": "application/octet-stream", "Content-Length": 4 }).end("glTF");
  });
  const assetPort = await listen(asset);
  let proxy, stopped;
  try {
    const template = await readFile(new URL("./staging-unified.Caddyfile", import.meta.url), "utf8");
    const config = "{\n admin off\n auto_https off\n}\n" + template
      .replace("staging.avensky.com {", "http://127.0.0.1:" + port + " {")
      .replaceAll("127.0.0.1:9061", "127.0.0.1:" + portalPort)
      .replaceAll("127.0.0.1:9062", "127.0.0.1:" + gatePort)
      .replaceAll("127.0.0.1:9060", "127.0.0.1:" + assetPort)
      .replaceAll("127.0.0.1:9002", "127.0.0.1:" + gamePort)
      .replace("/srv/avensky-staging/frontend/current", frontend);
    const configPath = join(dir, "Caddyfile");
    await writeFile(configPath, config);
    proxy = spawn(caddyBinary, ["run", "--config", configPath, "--adapter", "caddyfile"], {
      env: { ...process.env, XDG_CONFIG_HOME: join(dir, "caddy-config"), XDG_DATA_HOME: join(dir, "caddy-data") },
      stdio: "ignore",
    });
    stopped = once(proxy, "exit");
    // Do not emit protocol admission proofs, cookie values or request logs.
    const base = "http://127.0.0.1:" + port;
    for (let i = 0; i < 100; i++) {
      if (proxy.exitCode !== null || proxy.signalCode !== null) throw Error("Caddy exited during isolated startup");
      const result = await fetch(base + "/__alpha/game-connection", { signal: AbortSignal.timeout(1000) }).catch(() => null);
      if (result?.status === 204) {
        return { base, async close() {
          proxy.kill();
          await stopped;
          await new Promise(resolve => asset.close(resolve));
        } };
      }
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw Error("Caddy loopback proxy did not become ready");
  } catch (error) {
    if (proxy) { proxy.kill(); await stopped.catch(() => {}); }
    await new Promise(resolve => asset.close(resolve));
    throw error;
  }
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

test("device sign-in and explicit same-session tab handoff preserve one active player", {
  skip: !binary && "Set AVENSKY_TEST_GAME_BIN to a built staging-capable game server",
  timeout: 90_000,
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
  let accounts, portal, gate, proxy;
  try {
    let ready = false;
    for await (const line of createInterface({ input: game.stdout })) {
      if (line.includes("WebSocket listening on")) { ready = true; break; }
    }
    assert.ok(ready, "game started on loopback");
    const bridge = gameBridge(key, `ws://127.0.0.1:${port}/__alpha_bridge`);
    assert.equal(await bridge.supportsSessionTakeover(), true);
    assert.equal(await bridge.supportsTabGrants(), true, "the installer must require matching scoped admission support");
    accounts = testerAccounts(join(staging, "social.sqlite3"), randomBytes(32), bridge);
    portal = createPortal({ origin, accounts, game: bridge });
    gate = gameSocketGate({ origin, accounts, key });
    const portalPort = await listen(portal);
    const gatePort = await listen(gate);
    if (caddyBinary) {
      proxy = await startProxy(dir, portalPort, gatePort, port);
      console.log("Running the account and WebSocket fixture through the checked-in Caddy routes.");
    }
    const portalUrl = proxy?.base ?? "http://127.0.0.1:" + portalPort;
    const gateUrl = "http://127.0.0.1:" + gatePort + "/socket";
    const email = "handoff@example.test";
    const password = "isolated game handoff test";
    const post = (path, fields, cookie = "", slot) => fetch(portalUrl + (slot ? "/__alpha/tab-session/" +
      (path === "/sign-in" ? "sign-in" : path.slice("/__alpha/".length)) : path), {
      method: "POST", headers: { origin, cookie, ...(slot ? { "x-avensky-tab-slot": slot } : {}) },
      body: new URLSearchParams(fields), redirect: "manual",
    });
    const verify = (cookie, search = "", protocol = "") => fetch(gateUrl + search, {
      headers: { origin, cookie, ...(protocol ? { "sec-websocket-protocol": protocol } : {}) },
    });
    async function connect(cookie, observe, protocol = "") {
      // The proxy rewrites the path to /socket, preserving the request query.
      // A query flag would fail admission before the game sees the upgrade.
      const url = new URL(proxy ? proxy.base.replace("http:", "ws:") + "/ws/" : `ws://127.0.0.1:${port}/ws/`);
      const headers = { Origin: origin };
      if (proxy) {
        // Caddy must select the actual cookie from the subprotocol, copy its
        // signed proof, strip the cookie and ignore spoofed admission headers.
        headers.Cookie = cookie;
        headers["X-Avensky-Alpha-Profile"] = "0".repeat(32);
        headers["X-Avensky-Alpha-Proof"] = "untrusted";
      } else {
        const admission = await verify(cookie, url.search, protocol);
        assert.equal(admission.status, 204);
        assert.equal(admission.headers.has("set-cookie"), false);
        for (const [key, value] of admission.headers)
          if (key.startsWith("x-avensky-alpha-")) headers[key] = value;
      }
      const socket = new WebSocket(url, { headers, protocols: protocol ? [protocol] : [] });
      sockets.push(socket);
      const event = await observe(socket);
      assert.equal(socket.protocol, protocol);
      return { socket, event };
    }
    async function connectProfile(cookie, phase, profile, protocol = "", characterId) {
      const { socket } = await connect(cookie, socket => waitForSocket(socket, "message", phase, 4000, event => {
        const message = JSON.parse(event.data);
        if (message.type !== "social_state") return false;
        assert.equal(message.data.profile.id, profile);
        if (characterId) assert.equal(message.data.profile.active_character_id, characterId);
        return true;
      }), protocol);
      return socket;
    }
    async function command(socket, action, fields = {}) {
      const request_id = "handoff-" + action;
      const response = waitForSocket(socket, "message", action, 5000, event => {
        const data = JSON.parse(event.data);
        return data.type === "social_result" && data.request_id === request_id;
      });
      socket.send(JSON.stringify({ type: "social_request", action, request_id, ...fields }));
      const reply = JSON.parse((await response).data);
      assert.equal(reply.ok, true, reply.message);
      return reply.data;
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
    const created = await command(deviceB, "character_create", { name: "Handoff", style: "street", body: "male" });
    const character = created.profile.active_character_id;
    assert.ok(character);
    const { event: duplicate } = await connect(cookieB, socket => waitForSocket(socket, "close", "Duplicate tab close", 4000));
    assert.equal(duplicate.code, 4002);
    assert.equal((await post("/__alpha/sign-out", {}, cookieA)).status, 403);
    assert.equal((await verify(cookieB)).status, 204);
    assert.equal(deviceB.readyState, WebSocket.OPEN);

    // Reconnect transfers just this socket. No login, logout, or replacement cookie.
    assert.equal((await verify(cookieB, "?takeover=1")).status, 403);
    const [previousTab, winner] = await Promise.all([
      waitForSocket(deviceB, "close", "Previous tab yields to Reconnect", 5000),
      connectProfile(cookieB, "Reconnect in second tab", profile, "avensky-reconnect-v1", character),
    ]);
    assert.equal(previousTab.code, 4002);
    assert.equal((await verify(cookieB)).status, 204);
    const { event: retry } = await connect(cookieB, socket =>
      waitForSocket(socket, "close", "Ordinary retry after tab transfer", 4000));
    assert.equal(retry.code, 4002, "a background reconnect cannot take back the player");
    const garage = await command(winner, "garage_layout_get");
    assert.equal(garage.owner, profile, "the winning tab still controls the original player's garage");

    // Switching back from another unattended device requires only a valid
    // new sign-in, and does not revive stale grants or change the profile.
    const displacedB = waitForSocket(winner, "close", "Displaced device B close", 5000);
    const [closedB, signedBack] = await Promise.all([displacedB, post("/sign-in", { email, password })]);
    assert.equal(closedB.code, 4001);
    assert.equal(signedBack.status, 303);
    const cookieC = signedBack.headers.get("set-cookie").split(";")[0];
    assert.equal((await verify(cookieA)).status, 401);
    assert.equal((await verify(cookieB)).status, 401);
    assert.equal((await post("/__alpha/sign-out", {}, cookieB)).status, 403);
    assert.equal((await verify(cookieC)).status, 204);
    await connectProfile(cookieC, "Returning device C profile", profile, "", character);

    // One browser profile can carry distinct selected HttpOnly grants. This
    // fixture uses real portal enrollment, gate MACs and Rust sockets, not real
    // staging users. Cookie jar sharing does not mean sharing player identity.
    const jar = [cookieC];
    const tabs = [];
    for (const [index, slot] of ["1".repeat(32), "2".repeat(32), "3".repeat(32)].entries()) {
      const email = `handoff-tab-${index + 1}@example.test`;
      const invite = accounts.issueInvite(email);
      const response = await post("/__alpha/enroll", { email, password, invite: invite.code }, jar.join("; "), slot);
      assert.equal(response.status, 303);
      const pair = response.headers.get("set-cookie").split(";")[0];
      assert.ok(pair.startsWith("__Host-avensky-alpha-" + slot + "="));
      jar.push(pair);
      tabs.push({ slot, profile: accounts.viewer(pair.split("=")[1]).game_profile });
    }
    const sharedCookies = jar.join("; ");
    if (proxy) {
      // Native GET/HEAD has no slot; only shared bytes may use a live scoped
      // grant. Check Caddy supplies the original method and URI, including
      // when an incoming client tries to forge those forwarded values.
      const scopedOnly = jar.slice(1).join("; ");
      const native = (path, method = "GET", cookie = scopedOnly, headers = {}) => fetch(proxy.base + path, {
        method, redirect: "manual", headers: { cookie, ...headers },
      });
      assert.equal(await (await native("/")).text(), "synthetic protected root");
      assert.equal(await (await native("/assets/game.js")).text(), "synthetic protected module");
      assert.equal((await native("/assets/game.js", "HEAD")).status, 200);
      assert.equal(await (await native("/__staging-assets/fixture/car.glb")).text(), "glTF");
      assert.equal((await native("/__staging-assets/fixture/car.glb", "HEAD")).status, 200);
      assert.equal((await native("/assets/game.js", "GET", "")).status, 401);
      assert.equal((await native("/assets/game.js", "POST", scopedOnly, { "X-Forwarded-Method": "GET" })).status, 401);
      assert.equal((await native("/assets/game.js", "GET", scopedOnly, { "X-Avensky-Tab-Slot": "4".repeat(32) })).status, 401);
      assert.equal((await native("/__alpha/session", "GET", scopedOnly, { Accept: "application/json" })).status, 401);
      for (const tab of tabs) {
        const identity = await native("/__alpha/tab-session/session", "GET", scopedOnly, {
          Accept: "application/json", "X-Avensky-Tab-Slot": tab.slot,
        });
        assert.equal(identity.status, 200);
        assert.equal((await identity.json()).profileId, tab.profile);
      }
      const denied = (protocol, cookie = scopedOnly, path = "/ws/") => native(path, "GET", cookie, {
        Origin: origin, "Sec-WebSocket-Protocol": protocol,
        "X-Avensky-Alpha-Profile": "0".repeat(32), "X-Avensky-Alpha-Proof": "untrusted",
      });
      assert.equal((await denied("avensky-tab-v1." + "4".repeat(32), sharedCookies)).status, 401);
      assert.equal((await denied("avensky-tab-v1.invalid", sharedCookies)).status, 403);
      assert.equal((await denied("avensky-tab-v1." + tabs[0].slot, "")).status, 401);
    }
    for (const tab of tabs) {
      tab.socket = await connectProfile(sharedCookies, "Independent tab profile", tab.profile, "avensky-tab-v1." + tab.slot);
    }
    assert.equal(new Set(tabs.map(tab => tab.profile)).size, 3);
    const [tabA, tabB, tabC] = tabs;
    const [pausedA, replacementA] = await Promise.all([
      waitForSocket(tabA.socket, "close", "Scoped tab A yields", 5000),
      connectProfile(sharedCookies, "Reconnect scoped tab A", tabA.profile, "avensky-tab-reconnect-v1." + tabA.slot),
    ]);
    assert.equal(pausedA.code, 4002);
    assert.equal(tabB.socket.readyState, WebSocket.OPEN);
    assert.equal(tabC.socket.readyState, WebSocket.OPEN);
    const [closedBSlot, signOutB] = await Promise.all([
      waitForSocket(tabB.socket, "close", "Scoped tab B signs out", 5000),
      post("/__alpha/sign-out", {}, sharedCookies, tabB.slot),
    ]);
    assert.ok(closedBSlot);
    assert.equal(signOutB.status, 303);
    assert.equal((await verify(sharedCookies, "", "avensky-tab-v1." + tabB.slot)).status, 401);
    assert.equal(replacementA.readyState, WebSocket.OPEN);
    assert.equal(tabC.socket.readyState, WebSocket.OPEN);
    assert.equal((await verify(sharedCookies, "", "avensky-tab-v1." + tabA.slot)).status, 204);
    assert.equal((await verify(sharedCookies, "", "avensky-tab-v1." + tabC.slot)).status, 204);
  } finally {
    for (const socket of sockets) socket.close();
    if (proxy) await proxy.close();
    for (const server of [portal, gate]) {
      if (server?.listening) await new Promise(resolve => server.close(resolve));
    }
    accounts?.close();
    game.kill();
    await stopped;
    await rm(dir, { recursive: true, force: true });
  }
});

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { JSDOM } from "jsdom";
import { createServer } from "vite";

test("regional socket requests fence exact scopes, keep one owner, and stop after three attempts", async () => {
  const dom = new JSDOM("", { url: "http://localhost/" }), previous = new Map();
  let vite, client;
  for (const [name, value] of Object.entries({ window: dom.window, document: dom.window.document, localStorage: dom.window.localStorage })) {
    previous.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }
  const nativeTimeout = globalThis.setTimeout, nativeClear = globalThis.clearTimeout;
  const timers = new Map();
  let timerId = 0;
  try {
    vite = await createServer({ mode: "staging", appType: "custom", logLevel: "error",
      optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false, ws: false } });
    const load = path => vite.ssrLoadModule(`/src/${path}`);
    client = await load("net/regionalStreamClient.ts");
    const { useNetworkStore: network } = await load("store/session/networkStore.ts");
    const { useWorldStore: world } = await load("store/world/worldStore.ts");
    const { useRegionalStreamStore: stream } = await load("store/world/regionalStreamStore.ts");
    const fixture = JSON.parse(await readFile(new URL("./fixtures/regional-contract.json", import.meta.url), "utf8"));
    const map = { ...fixture, map_revision: "wire-test", combat_world_id: 7, chunks: [] };
    const scope = { world_id: 7, map_revision: map.map_revision,
      source_hash: fixture.regional_manifest.source_hash,
      collision_index_digest: "c".repeat(64), epoch: "wire-epoch-a" };
    const sent = [];
    client.setRegionalConnection({ readyState: 1, send: data => sent.push(JSON.parse(data)) });
    network.setState({ connected: true, room_id: 7 });
    world.getState().setMap(map);
    client.receiveRegionalState({ ...scope, accepted_seq: 0, ready: [], required: ["u4-west"], held: true });
    globalThis.setTimeout = (callback, ms, ...args) => {
      if (![8000, 250, 500].includes(ms)) return nativeTimeout(callback, ms, ...args);
      const handle = { id: ++timerId }; timers.set(handle, { callback, ms }); return handle;
    };
    globalThis.clearTimeout = handle => { if (!timers.delete(handle)) nativeClear(handle); };
    const fire = ms => {
      const entry = [...timers].find(([, timer]) => timer.ms === ms);
      assert(entry, `expected the bounded ${ms}ms timer`);
      timers.delete(entry[0]); entry[1].callback();
    };
    const receipt = (packet, fields = {}) => client.receiveRegionalReceipt({ ...scope, request_epoch: scope.epoch,
      seq: packet.seq, accepted_seq: packet.seq, ready: packet.ready.map(item => item.id), required: ["u4-west"], held: false, ok: true, ...fields });

    let settled = false;
    const first = client.reportRegionalReady(scope, ["u4-west"]).then(value => { settled = true; return value; });
    await assert.rejects(client.reportRegionalReady(scope, ["u4-east"]), /already pending/);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].ready[0].source_hash, fixture.regional_manifest.sectors[0].source_hash);
    receipt(sent[0], { request_epoch: "older-epoch" });
    receipt(sent[0], { map_revision: "wrong-revision" });
    receipt(sent[0], { collision_index_digest: "d".repeat(64) });
    receipt(sent[0], { ready: ["u4-east"] });
    await Promise.resolve();
    assert.equal(settled, false, "stale or mismatched receipts cannot authorize a resource release");
    receipt(sent[0]);
    assert.deepEqual((await first).ready, ["u4-west"]);
    assert.equal(timers.size, 0);

    const denied = client.reportRegionalReady(scope, []);
    const rejection = assert.rejects(denied, error => error instanceof client.RegionalReadyDenied);
    receipt(sent.at(-1), { ok: false, accepted_seq: sent[0].seq, ready: ["u4-west"], held: true, message: "Required road is still occupied." });
    await rejection;
    assert.deepEqual(stream.getState().server.ready, ["u4-west"]);

    const before = sent.length;
    const failure = assert.rejects(client.reportRegionalReady(scope, ["u4-west", "u4-east"]), /not acknowledged/);
    fire(8000); fire(250); fire(8000); fire(500); fire(8000);
    await failure;
    assert.equal(sent.length - before, 3, "timeouts cannot create an unbounded retry loop");
    assert.equal(timers.size, 0);
    assert.equal(stream.getState().reporting, false);
    assert(stream.getState().error);

    const beforeClaim = sent.length;
    const olderRenderer = client.claimRegionalRenderer(scope), currentRenderer = client.claimRegionalRenderer(scope);
    assert.equal(sent.length, beforeClaim + 1, "a fresh renderer withdraws the previous committed readiness once");
    const beforeSuspension = sent.length;
    client.suspendRegionalRenderer(scope, olderRenderer);
    assert.equal(sent.length, beforeSuspension, "late cleanup cannot suspend a replacement renderer");
    client.suspendRegionalRenderer(scope, currentRenderer);
    assert.equal(sent.length, beforeSuspension, "StrictMode/replacement cleanup shares the pending suspension");
    assert.equal(sent.at(-1).suspended, true);
    assert.deepEqual(sent.at(-1).ready, []);
    receipt(sent.at(-1), { held: true });
    await Promise.resolve();

    const pending = client.reportRegionalReady(scope, ["u4-west"]);
    const changed = assert.rejects(pending, /session changed/);
    client.receiveRegionalState({ ...scope, epoch: "wire-epoch-b", accepted_seq: 0, ready: [], required: ["u4-east"], held: true });
    await changed;
    receipt(sent.at(-1));
    client.receiveRegionalState({ ...scope, accepted_seq: 999, ready: ["u4-west"], required: ["u4-west"], held: false });
    assert.equal(stream.getState().server.epoch, "wire-epoch-b");
    assert.deepEqual(stream.getState().server.ready, []);
    assert.equal(timers.size, 0);
  } finally {
    client?.setRegionalConnection(null);
    globalThis.setTimeout = nativeTimeout; globalThis.clearTimeout = nativeClear;
    await vite?.close();
    for (const [name, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor); else delete globalThis[name];
    }
    dom.window.close();
  }
});

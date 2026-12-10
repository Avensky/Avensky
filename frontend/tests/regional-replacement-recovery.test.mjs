import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { setImmediate as flush } from "node:timers/promises";
import { createProjectIndexedDB } from "./helpers/projectIndexedDB.mjs";
import { createRegionalPayloadCache } from "../src/world/regionalPayloadCache.ts";
import { createRegionalPayloadTransport } from "../src/world/regionalPayloadTransport.ts";
import { createRegionalResidency } from "../src/world/regionalResidency.ts";
import map from "./fixtures/regional-remote-contract.json" with { type: "json" };

const manifest = map.regional_manifest;
const both = manifest.sectors.map(s => s.id);
const deck = "u4-bridge-deck";

// Hold even aborted fetches until explicitly settled. The real byte queue,
// descriptor validation, digest checks and per-owner parsing stay in use.
function network(cache) {
  const requests = [], writes = [], hits = [];
  const transport = createRegionalPayloadTransport({
    maxConcurrent: 1, maxQueued: 2, resolveUrl: url => url,
    cache: {
      async read(key, signal) {
        const bytes = await cache?.read(key, signal);
        if (bytes) hits.push([key, bytes.byteLength]);
        return bytes;
      },
      remove: async (key, signal) => cache?.remove(key, signal),
      async write(key, bytes, signal) {
        await cache?.write(key, bytes, signal);
        writes.push([key, bytes.byteLength]);
      },
    },
    fetch: (url, { signal }) => new Promise((resolve, reject) => {
      const sector = manifest.sectors.find(s => s.payload.url === url);
      assert.ok(sector);
      requests.push({ id: sector.id, signal, reject, deliver({ corrupt = false } = {}) {
        const bytes = readFileSync(new URL("./fixtures/regional-payloads/" + url.split("/").at(-1), import.meta.url));
        if (corrupt) bytes[0] ^= 1; // Keep the declared size while changing the digest.
        resolve(new Response(bytes, { headers: { "content-length": String(bytes.length) } }));
      } });
    }),
  });
  return { requests, writes, hits, transport };
}

function session(t, transport, options) {
  const c = createRegionalResidency({
    manifest, options, now: () => 0,
    prepare: (sector, signal) => transport.load(map, sector, signal),
  });
  t.after(() => c.dispose());
  return c;
}

function accept(c, expected) {
  const packet = c.nextPublication();
  assert.ok(packet);
  assert.deepEqual(packet.ready.map(s => s.id).sort(), expected.toSorted());
  for (const entry of packet.ready)
    assert.equal(entry.source_hash, manifest.sectors.find(s => s.id === entry.id).source_hash);
  assert.ok(c.acknowledge(packet.seq, expected));
}

for (const start of both) for (const late of ["success", "failure"]) {
  test(`replacement from ${start} and opposite peer survive retired fetch ${late}`, async t => {
    const end = both.find(id => id !== start);
    const sign = start === "u4-west" ? -1 : 1;
    const { transport, requests, writes } = network();
    const old = session(t, transport);
    old.update({ position: [sign * 80, 6, 0], required: [start] });
    await flush();
    assert.deepEqual(requests.map(r => r.id), [start]);
    old.dispose();
    const retired = old.snapshot();
    assert.equal(requests[0].signal.aborted, true);

    const next = session(t, transport), peer = session(t, transport);
    next.update({ position: [sign * 8, 6, 0], required: [start] });
    peer.update({ position: [-sign * 8, 6, 0], required: [end] });
    await flush();
    const blocked = transport.snapshot();
    assert.deepEqual(blocked, { active: 1, queued: 2, owners: 4 });
    assert.equal(requests.length, 1);
    if (late === "success") requests[0].deliver();
    else requests[0].reject(Error("synthetic retired request failure"));
    await flush();
    assert.deepEqual(requests.map(r => r.id), [start, start]);
    assert.deepEqual(writes, []);
    for (const c of [next, peer]) {
      assert.deepEqual(c.snapshot().residentObjects, []);
      assert.equal(c.nextPublication(), null);
    }

    requests[1].deliver();
    const mounted = count => t.waitFor(() => {
      for (const c of [next, peer]) assert.equal(c.snapshot().preparedSectorIds.length, count);
    });
    await mounted(1);
    assert.deepEqual(requests.map(r => r.id), [start, start, end]);
    assert.deepEqual(transport.snapshot(), { active: 1, queued: 0, owners: 2 });
    const firstToken = next.snapshot().mountToken;
    assert.ok(next.presented(firstToken));
    accept(next, [start]);
    assert.ok(peer.presented(peer.snapshot().mountToken));
    assert.equal(peer.nextPublication(), null, "peer still lacks occupied support");

    requests[2].deliver();
    await mounted(2);
    assert.equal(next.presented(firstToken), false);
    assert.equal(transport.snapshot().owners, 0);
    const bridges = [];
    for (const c of [next, peer]) {
      const s = c.snapshot();
      assert.equal(s.error, null);
      assert.equal(s.stats.peakResidentObjects, 8);
      assert.equal(s.stats.completed, 2);
      const copies = s.residentObjects.filter(o => o.id === deck);
      assert.equal(copies.length, 1);
      bridges.push(copies[0]);
      assert.equal(c.nextPublication(), null);
      assert.ok(c.presented(s.mountToken));
      accept(c, both);
    }
    assert.notEqual(bridges[0], bridges[1]);
    assert.deepEqual(bridges[0], bridges[1]);
    peer.dispose();
    next.update({ position: [-sign * 80, 6, 0], required: [end] }, 1200);
    assert.deepEqual(next.snapshot().preparedSectorIds.toSorted(), both.toSorted());
    accept(next, [end]);
    assert.deepEqual(next.snapshot().preparedSectorIds, [end]);
    assert.equal(next.snapshot().residentObjects.find(o => o.id === deck), bridges[0]);
    next.dispose();
    assert.equal(old.snapshot(), retired);
    assert.equal(old.nextPublication(), null);
    assert.deepEqual(transport.snapshot(), { active: 0, queued: 0, owners: 0 });
    assert.deepEqual(writes, [start, end].map(id => {
      const { payload } = manifest.sectors.find(s => s.id === id);
      return ["v1:" + payload.sha256, payload.size];
    }));
    t.diagnostic(JSON.stringify({ start, late, blocked, requests: requests.length,
      verifiedBytesWritten: writes.reduce((n, [,size]) => n + size, 0) }));
  });
}

for (const start of both) for (const warm of [false, true]) {
  test(`corrupt shared payload leaves ${start} pinned through independent replacement retries (warm cache ${warm})`, async t => {
    const end = both.find(id => id !== start);
    const sign = start === "u4-west" ? -1 : 1;
    const cache = warm ? createRegionalPayloadCache({ database: createProjectIndexedDB().factory }) : undefined;
    const { transport, requests, writes, hits } = network(cache);
    // Exhaust on the first error so each owner controls its own recovery.
    const peer = session(t, transport, { maxAttempts: 1 });
    const old = session(t, transport);
    peer.update({ position: [sign * 80, 6, 0], required: [start] });
    await t.waitFor(() => assert.equal(requests.length, 1));
    requests[0].deliver();
    await t.waitFor(() => assert.equal(peer.snapshot().preparedSectorIds.length, 1));
    assert.ok(peer.presented(peer.snapshot().mountToken));
    accept(peer, [start]);
    const bridge = peer.snapshot().residentObjects.find(o => o.id === deck);
    assert.ok(bridge);

    const join = c => c.update({ position: [-sign * 80, 6, 0], required: [end] });
    peer.update({ position: [sign * 8, 6, 0], required: [start] });
    join(old);
    await t.waitFor(() => assert.equal(requests.length, 2));
    assert.equal(transport.snapshot().owners, 2);
    old.dispose();
    assert.equal(transport.snapshot().owners, 1);
    const next = session(t, transport, { maxAttempts: 1 });
    join(next);
    await flush();
    assert.equal(requests[1].signal.aborted, false);
    assert.deepEqual(transport.snapshot(), { active: 1, queued: 0, owners: 2 });
    requests[1].deliver({ corrupt: true });
    await t.waitFor(() => {
      for (const c of [next, peer]) assert.deepEqual(c.snapshot().failedSectorIds, [end]);
    });
    for (const c of [next, peer]) {
      assert.match(c.snapshot().error, /SHA-256/);
      assert.equal(c.nextPublication(), null);
    }
    assert.equal(writes.length, 1, "bad payload must never reach the cache");
    assert.deepEqual(next.snapshot().residentObjects, []);
    const pinned = () => {
      assert.deepEqual(peer.snapshot().acceptedSectorIds, [start]);
      assert.deepEqual(peer.snapshot().preparedSectorIds, [start]);
      assert.equal(peer.snapshot().residentObjects.find(o => o.id === deck), bridge);
    };
    pinned();

    // A successful retry must not clear or publish the other owner's state.
    for (const [c, expected] of [[next, [end]], [peer, both]]) {
      c.retry();
      if (!warm || c === next) {
        await t.waitFor(() => assert.equal(requests.length, c === next ? 3 : 4));
        assert.equal(transport.snapshot().owners, 1);
        requests.at(-1).deliver();
      }
      await t.waitFor(() => assert.equal(c.snapshot().preparedSectorIds.length, expected.length));
      assert.equal(c.snapshot().error, null);
      assert.equal(c.nextPublication(), null, "recovered bytes still need a draw");
      assert.ok(c.presented(c.snapshot().mountToken));
      accept(c, expected);
      if (c === next) {
        pinned();
        assert.deepEqual(peer.snapshot().failedSectorIds, [end]);
        next.dispose();
      }
    }
    assert.equal(peer.snapshot().residentObjects.find(o => o.id === deck), bridge);
    assert.deepEqual(requests.map(r => r.id), warm ? [start, end, end] : [start, end, end, end]);
    assert.equal(writes.length, warm ? 2 : 3);
    const recovered = manifest.sectors.find(s => s.id === end).payload;
    assert.deepEqual(hits, warm ? [["v1:" + recovered.sha256, recovered.size]] : []);
    assert.equal(old.snapshot().stats.completed, 0);
    assert.deepEqual(transport.snapshot(), { active: 0, queued: 0, owners: 0 });
    t.diagnostic(JSON.stringify({ start, warm, rejectedOwners: 2, requests: requests.length,
      verifiedBytesWritten: writes.reduce((n, [,size]) => n + size, 0) }));
  });
}

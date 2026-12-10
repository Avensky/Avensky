import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { setImmediate as flush } from "node:timers/promises";
import { createRegionalPayloadTransport } from "../src/world/regionalPayloadTransport.ts";
import { createRegionalResidency } from "../src/world/regionalResidency.ts";
import map from "./fixtures/regional-remote-contract.json" with { type: "json" };

const manifest = map.regional_manifest;
const both = manifest.sectors.map(s => s.id);
const deck = "u4-bridge-deck";

// Hold even aborted fetches until explicitly settled. The real byte queue,
// descriptor validation, digest checks and per-owner parsing stay in use.
function network() {
  const requests = [], writes = [];
  const transport = createRegionalPayloadTransport({
    maxConcurrent: 1, maxQueued: 2, resolveUrl: url => url,
    cache: { read: async () => undefined, remove: async () => {},
      write: async (key, bytes) => { writes.push([key, bytes.byteLength]); } },
    fetch: (url, { signal }) => new Promise((resolve, reject) => {
      const sector = manifest.sectors.find(s => s.payload.url === url);
      assert.ok(sector);
      requests.push({ id: sector.id, signal, reject, deliver() {
        const bytes = readFileSync(new URL("./fixtures/regional-payloads/" + url.split("/").at(-1), import.meta.url));
        resolve(new Response(bytes, { headers: { "content-length": String(bytes.length) } }));
      } });
    }),
  });
  return { requests, writes, transport };
}

function session(t, transport) {
  const c = createRegionalResidency({
    manifest, now: () => 0,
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

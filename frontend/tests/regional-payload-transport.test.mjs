import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createRegionalPayloadTransport } from "../src/world/regionalPayloadTransport.ts";
import { createRegionalPayloadCache } from "../src/world/regionalPayloadCache.ts";
import { createProjectIndexedDB } from "./helpers/projectIndexedDB.mjs";

const map = JSON.parse(readFileSync(new URL("./fixtures/regional-remote-contract.json", import.meta.url), "utf8"));
const [west, east] = map.regional_manifest.sectors;
const payload = sector => {
  const bytes = readFileSync(new URL("./fixtures/regional-payloads/" + sector.payload.url.split("/").at(-1), import.meta.url));
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
};
const flush = () => new Promise(resolve => setImmediate(resolve));
const response = sector => new Response(payload(sector), { headers: { "content-length": String(sector.payload.size) } });
const signal = () => new AbortController().signal;
const noCache = { read: async () => undefined, write: async () => {}, remove: async () => {} };

test("cold payload bytes supply render records and verified warm bytes survive a new transport", async () => {
  const database = createProjectIndexedDB(), cache = createRegionalPayloadCache({ database: database.factory });
  const requests = [];
  const network = async (url, options) => { requests.push({ url, options }); return response(west); };
  const cold = createRegionalPayloadTransport({ cache, fetch: network, resolveUrl: url => url });
  const objects = await cold.load(map, west, signal());
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, west.payload.url);
  assert.equal(requests[0].options.credentials, "same-origin");
  assert.equal(requests[0].options.redirect, "error");
  assert.equal(requests[0].options.cache, "no-store", "persistent storage has the explicit byte/count budget");
  assert.equal(objects.length, 5);
  assert.notEqual(objects.find(object => object.id === "u4-bridge-deck"),
    map.authored_layout.objects.find(object => object.id === "u4-bridge-deck"));
  const warm = createRegionalPayloadTransport({ cache, fetch: network, resolveUrl: url => url });
  const restored = await warm.load(map, west, signal());
  assert.deepEqual(restored, objects);
  assert.notEqual(restored[0], objects[0], "cache stores bytes and verifies a fresh parse");
  assert.equal(requests.length, 1);
  await flush();
  assert.deepEqual(cold.snapshot(), { active: 0, queued: 0, owners: 0 });
  assert.deepEqual(warm.snapshot(), { active: 0, queued: 0, owners: 0 });
});

test("corrupt cached bytes evict and refetch once while evicted valid bytes download on return", async () => {
  const database = createProjectIndexedDB(), cache = createRegionalPayloadCache({ database: database.factory, maxEntries: 1 });
  let fetches = 0;
  const transport = createRegionalPayloadTransport({ cache, resolveUrl: url => url,
    fetch: async url => { fetches++; return response(url === west.payload.url ? west : east); } });
  await transport.load(map, west, signal());
  const corrupt = new Uint8Array(payload(west)); corrupt[0] ^= 1;
  database.records.set("v1:" + west.payload.sha256, corrupt.buffer);
  await transport.load(map, west, signal());
  assert.equal(fetches, 2, "a same-length corrupt cache hit never bypasses SHA verification");
  await transport.load(map, east, signal());
  assert.equal(database.records.has("v1:" + west.payload.sha256), false);
  await transport.load(map, west, signal());
  assert.equal(fetches, 4, "return travel refetches an evicted immutable payload");
  assert.equal(database.records.get("__index").length, 1);
});

test("failed status, short bodies and bad hashes fail without creating cache entries", async () => {
  for (const resource of [
    () => new Response("missing", { status: 404 }),
    () => new Response(payload(west).slice(0, -1)),
    () => { const bytes = new Uint8Array(payload(west)); bytes[0] ^= 1; return new Response(bytes); },
  ]) {
    const database = createProjectIndexedDB(), cache = createRegionalPayloadCache({ database: database.factory });
    const transport = createRegionalPayloadTransport({ cache, fetch: async () => resource(), resolveUrl: url => url });
    await assert.rejects(transport.load(map, west, signal()), /unavailable|byte count|SHA-256/);
    assert.equal(database.records.has("v1:" + west.payload.sha256), false);
  }
});

test("a response cannot allocate or retain bytes beyond its descriptor budget", async () => {
  let cancelled = 0;
  const body = new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array(west.payload.size + 1)); },
    cancel() { cancelled++; } });
  const transport = createRegionalPayloadTransport({ cache: noCache, resolveUrl: url => url,
    fetch: async () => new Response(body) });
  await assert.rejects(transport.load(map, west, signal()), /byte budget/);
  assert.equal(cancelled, 1);
});

test("concurrent owners share one fetch and one owner cannot cancel a surviving renderer", async () => {
  let complete, fetches = 0, requestSignal;
  const transport = createRegionalPayloadTransport({ cache: noCache, resolveUrl: url => url,
    fetch: (_url, options) => { fetches++; requestSignal = options.signal; return new Promise(resolve => { complete = resolve; }); } });
  const first = new AbortController(), second = new AbortController();
  const a = transport.load(map, west, first.signal), b = transport.load(map, west, second.signal);
  const cancelled = assert.rejects(a, { name: "AbortError" });
  await flush();
  assert.equal(fetches, 1);
  assert.equal(transport.snapshot().owners, 2);
  first.abort(); await cancelled;
  assert.equal(requestSignal.aborted, false);
  complete(response(west));
  assert.equal((await b).length, 5);
  await flush();
  assert.deepEqual(transport.snapshot(), { active: 0, queued: 0, owners: 0 });
});

test("old cancelled fetches keep their slot and cannot consume or complete a replacement generation", async () => {
  const work = [];
  const transport = createRegionalPayloadTransport({ cache: noCache, resolveUrl: url => url, maxConcurrent: 1, maxQueued: 1,
    fetch: (url, options) => new Promise(resolve => work.push({ url, signal: options.signal, resolve })) });
  const old = new AbortController(), next = new AbortController();
  const before = transport.load(map, west, old.signal);
  const rejected = assert.rejects(before, { name: "AbortError" });
  await flush(); old.abort(); await rejected;
  assert.equal(work[0].signal.aborted, true);
  const after = transport.load(map, west, next.signal);
  assert.deepEqual(transport.snapshot(), { active: 1, queued: 1, owners: 1 });
  await assert.rejects(transport.load(map, east, signal()), /queue is full/);
  assert.equal(work.length, 1, "retries do not create additional abandoned network requests");
  work[0].resolve(response(west)); await flush();
  assert.equal(work.length, 2);
  work[1].resolve(response(west));
  assert.equal((await after).length, 5);
  await flush();
  assert.deepEqual(transport.snapshot(), { active: 0, queued: 0, owners: 0 });
});

test("payload loading accepts only immutable known asset paths and installed release resolution", async () => {
  let fetches = 0;
  const transport = createRegionalPayloadTransport({ cache: noCache, fetch: async () => { fetches++; return response(west); },
    resolveUrl: url => "https://unapproved.invalid" + url });
  await assert.rejects(transport.load(map, west, signal()), /outside the installed asset release/);
  const changed = structuredClone(map), sector = changed.regional_manifest.sectors[0];
  sector.payload.url = "/models/regional/../unversioned.bin";
  await assert.rejects(transport.load(changed, sector, signal()), /descriptor is invalid/);
  const released = createRegionalPayloadTransport({ cache: noCache, fetch: async url => {
    fetches++; assert.equal(url, "/__staging-assets/" + "a".repeat(64) + west.payload.url); return response(west);
  }, resolveUrl: url => "/__staging-assets/" + "a".repeat(64) + url });
  assert.equal((await released.load(map, west, signal())).length, 5);
  assert.equal(fetches, 1);
});

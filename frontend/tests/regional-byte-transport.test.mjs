import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createRegionalByteTransport } from "../src/world/regionalByteTransport.ts";
import { createRegionalPayloadTransport } from "../src/world/regionalPayloadTransport.ts";

const map = JSON.parse(readFileSync(new URL("./fixtures/regional-remote-contract.json", import.meta.url), "utf8"));
const [west, east] = map.regional_manifest.sectors;
const records = new Map(map.regional_manifest.sectors.map(sector => [sector.payload.url,
  readFileSync(new URL("./fixtures/regional-payloads/" + sector.payload.url.split("/").at(-1), import.meta.url))]));
const model = Uint8Array.from({ length: 91 }, (_, index) => index);
const descriptor = { url: "/models/regional/test-model.glb", size: model.length,
  sha256: createHash("sha256").update(model).digest("hex") };
const noCache = { read: async () => undefined, write: async () => {}, remove: async () => {} };
const signal = () => new AbortController().signal;
const flush = () => new Promise(resolve => setImmediate(resolve));
const until = async predicate => {
  // Real asynchronous hashing can outlast many immediate turns on a busy runner.
  const deadline = performance.now() + 2000;
  while (!predicate() && performance.now() < deadline)
    await new Promise(resolve => setTimeout(resolve, 5));
  assert(predicate(), "The bounded byte queue did not progress");
};

test("two sector jobs release their shared fetch slots before requesting a common model", async () => {
  const jobs = [], requests = [];
  let running = 0, peak = 0;
  const bytes = createRegionalByteTransport({ cache: noCache, resolveUrl: url => url,
    fetch: url => new Promise(resolve => {
      requests.push(url); peak = Math.max(peak, ++running);
      jobs.push(() => { running--; resolve(new Response(records.get(url) ?? model)); });
    }) });
  const payloads = createRegionalPayloadTransport({ bytes });
  const prepare = async sector => {
    const objects = await payloads.load(map, sector, signal());
    const received = await bytes.load(descriptor, signal());
    return { objects, received };
  };
  const a = prepare(west), b = prepare(east);
  await until(() => jobs.length === 2);
  assert.equal(bytes.snapshot().active, 2);
  jobs[0](); jobs[1]();
  await until(() => jobs.length === 3 && bytes.snapshot().owners === 2);
  assert.equal(bytes.snapshot().active, 1, "semantic preparation never holds a parent fetch slot");
  jobs[2]();
  const [first, second] = await Promise.all([a, b]);
  assert.deepEqual(first.received, model);
  assert.equal(first.received, second.received, "one immutable download serves both dependency owners");
  assert.equal(requests.filter(url => url === descriptor.url).length, 1);
  assert.equal(peak, 2, "records and GLBs share one global concurrency bound");
  await flush();
  assert.deepEqual(bytes.snapshot(), { active: 0, queued: 0, owners: 0 });
});

test("shared raw bytes do not share or bypass per-map semantic validation", async () => {
  let complete, fetches = 0;
  const bytes = createRegionalByteTransport({ cache: noCache, resolveUrl: url => url,
    fetch: () => { fetches++; return new Promise(resolve => { complete = resolve; }); } });
  const payloads = createRegionalPayloadTransport({ bytes });
  const changed = structuredClone(map);
  changed.regional_manifest.source_hash = "a".repeat(64);
  const good = payloads.load(map, west, signal());
  const bad = payloads.load(changed, changed.regional_manifest.sectors[0], signal());
  const rejected = assert.rejects(bad, /identity|source input|hash/);
  await until(() => complete);
  complete(new Response(records.get(west.payload.url)));
  assert.equal((await good).length, 5);
  await rejected;
  assert.equal(fetches, 1);
  await flush();
  assert.equal(bytes.snapshot().owners, 0);
});

test("model responses reject partial and encoded envelopes even when their body bytes match", async () => {
  for (const headers of [{ "content-range": "bytes 0-90/91" }, { "content-encoding": "gzip" }]) {
    let writes = 0;
    const bytes = createRegionalByteTransport({ cache: { ...noCache, write: async () => { writes++; } },
      resolveUrl: url => url, fetch: async () => new Response(model, { headers }) });
    await assert.rejects(bytes.load(descriptor, signal()), /unavailable|encoded/);
    assert.equal(writes, 0);
  }
});

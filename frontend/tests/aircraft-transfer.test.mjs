import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { aircraftTiers, createAircraftReader } from "../src/assets/aircraftTransfer.ts";
import { inspectionCatalog } from "../src/worldBuilder/panels/inspectionCatalog.ts";
import { stagingRelease } from "../scripts/staging-release.mjs";

const id = "a".repeat(64);
const ready = () => new AbortController().signal;
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
function setup(change = () => undefined) {
  const originals = [Buffer.alloc(36, 4), Buffer.alloc(56, 5), Buffer.alloc(64, 6)];
  const records = originals.map((b, i) => {
    const start = [20, 24, 48][i];
    b.fill(77, start, start + 16);
    return { ...aircraftTiers[i], start, length: 16, size: b.length, sha256: digest(b) };
  });
  const calls = [];
  const request = async (url, opts) => {
    const index = records.findIndex(r => url === "/__staging-assets/" + id + r.url);
    assert.notEqual(index, -1);
    assert.equal(opts.credentials, "same-origin");
    assert.equal(opts.mode, "same-origin");
    assert.equal(opts.redirect, "error");
    const data = originals[index];
    const range = opts.headers?.Range;
    calls.push([index, range ?? "full"]);
    const override = change(index, range, data, opts);
    if (override) return override;
    if (!range) return new Response(data, { headers: { "content-length": String(data.length) } });
    const [, a, b] = /^bytes=(\d+)-(\d+)$/.exec(range).map(Number);
    assert.ok(a <= b && b < data.length);
    return new Response(data.subarray(a, b + 1), { status: 206, headers: {
      "content-range": "bytes " + a + "-" + b + "/" + data.length, "content-length": String(b + 1 - a),
    } });
  };
  const read = createAircraftReader(id, request, records);
  return { get: (tier, signal = ready()) => read(records[tier].url, signal), calls, originals };
}

test("the nine inspection levels match the sealed fleet and form three independent entries", () => {
  const release = stagingRelease();
  const entries = inspectionCatalog([], aircraftTiers, url => !!release.assets[url], false);
  assert.equal(entries.length, 3);
  for (const entry of entries) {
    assert.ok(entry.available);
    assert.deepEqual(entry.variants.map(row => row.lod), [0, 1, 2]);
    assert.equal(new Set(entry.variants.map(row => row.length)).size, 1);
    for (const row of entry.variants) {
      assert.deepEqual(release.assets[row.url], { size: row.size, sha256: row.sha256 });
      assert.equal(row.start % 4, 0);
      assert.ok(row.start + row.length <= row.size);
      assert.ok(!row.placement);
    }
  }
  assert.equal(aircraftTiers.reduce((n, row) => n + row.size, 0), 91941036);
  assert.equal(aircraftTiers.reduce((n, row) => n + row.size - (row.lod ? row.length : 0), 0), 35828916);
});

test("every cold entry order reproduces each complete file, including geometry after the maps", async () => {
  for (const order of [[0,1,2], [1,2,0], [2,0,1]]) {
    const { get, originals, calls } = setup();
    for (const [index, i] of order.entries()) {
      const result = await get(i);
      assert.deepEqual(Buffer.from(result.bytes), originals[i]);
      assert.equal(result.mode, index ? "shared" : "full");
      new Uint8Array(result.bytes).fill(0); // the caller may transfer or mutate the decoded input
    }
    assert.equal(calls.filter(c => c[1] === "full").length, 1);
    if (order[0] === 0) assert.deepEqual(calls, [[0,"full"],[1,"bytes=0-23"],[1,"bytes=40-55"],[2,"bytes=0-47"]]);
  }
});

test("ignored, unsatisfiable, encoded, truncated and corrupt ranges retry just once with a complete GLB", async () => {
  const headers = { "content-length": "48", "content-range": "bytes 0-47/64" };
  for (const invalid of [
    () => new Response("unbounded"), () => new Response(null, {status:416}),
    () => new Response(Buffer.alloc(48), {status:206,headers}),
    () => new Response(Buffer.alloc(47), {status:206,headers}),
    () => new Response(new ReadableStream({
      start(controller) { controller.error(new TypeError("Interrupted range")); }
    }), {status:206,headers}),
    () => new Response(Buffer.alloc(48), {status:206,headers:{...headers,"content-encoding":"gzip"}}),
    () => new Response(Buffer.alloc(48), {status:206,headers:{...headers,"content-range":"bytes 1-48/64"}}),
  ]) {
    const { get, calls, originals } = setup((_, range) => range ? invalid() : undefined);
    await get(0);
    const recovered = await get(2);
    assert.equal(recovered.mode, "fallback");
    assert.deepEqual(calls, [[0,"full"],[2,"bytes=0-47"],[2,"full"]]);
    assert.deepEqual(Buffer.from(recovered.bytes), originals[2]);
  }
});

test("deny stale, unapproved, cancelled or unauthorized reads without falling back", async () => {
  assert.throws(() => createAircraftReader("../"), /Invalid/);
  await assert.rejects(createAircraftReader(id)("/models/other.glb", ready()), /Unknown/);
  const { get, calls } = setup((_, range) => range ? new Response(null, {status:403}) : undefined);
  await get(0);
  await assert.rejects(get(2), /denied/);
  await assert.rejects(get(1, AbortSignal.abort()), {name:"AbortError"});
  assert.equal(calls.length, 2);
  const broken = setup((_, __, b) => new Response(Buffer.alloc(b.length), {headers:{"content-length":String(b.length)}}));
  await assert.rejects(broken.get(0), /checksum/);
  await assert.rejects(broken.get(2), /checksum/);
  assert.deepEqual(broken.calls, [[0,"full"],[2,"full"]]);
});

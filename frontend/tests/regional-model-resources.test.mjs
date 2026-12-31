import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test, { after, before } from "node:test";
import { createServer } from "vite";
import { syntheticDependency, syntheticRegionalGlb } from "./helpers/regionalModelGlb.mjs";

let vite, models, createByteTransport, fixture;
const flush = () => new Promise(resolve => setImmediate(resolve));
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };
before(async () => {
  vite = await createServer({ appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false, ws: false } });
  models = await vite.ssrLoadModule("/src/world/regionalPreparedModels.ts");
  ({ createRegionalByteTransport: createByteTransport } = await vite.ssrLoadModule("/src/world/regionalByteTransport.ts"));
  fixture = JSON.parse(await readFile(new URL("./fixtures/regional-model-contract.json", import.meta.url), "utf8"));
});
after(async () => { await vite?.close(); });
const dependency = kind => fixture.regional_manifest.asset_dependencies.find(asset => asset.kind === kind);

test("regional static GLB validation rejects external resources and unsupported geometry before parsing", () => {
  const good = syntheticRegionalGlb();
  assert.equal(models.validateRegionalModelGlb(good).buffers.length, 1);
  for (const [change, error] of [
    [doc => { doc.buffers[0].uri = "elsewhere.bin"; }, /embedded geometry/],
    [doc => { doc.images = [{ uri: "https://example.test/unchecked.webp" }]; }, /embedded texture/],
    [doc => { doc.images = [{ bufferView: 99, mimeType: "image/png" }]; }, /embedded texture/],
    [doc => { doc.extensionsRequired = ["EXT_meshopt_compression"]; }, /extension/],
    [doc => { doc.animations = [{}]; }, /static models/],
    [doc => { doc.meshes[0].primitives[0].targets = []; }, /static triangle/],
    [doc => { doc.bufferViews[0].byteLength += 1; }, /buffer range/],
  ]) assert.throws(() => models.validateRegionalModelGlb(syntheticRegionalGlb(change)), error);
  const broken = good.slice(); new DataView(broken.buffer).setUint32(8, broken.length + 4, true);
  assert.throws(() => models.validateRegionalModelGlb(broken), /header/);
});

test("verified model bytes parse once across sectors and mounted ownership pins every derived allocation", async () => {
  const bytes = syntheticRegionalGlb(), asset = syntheticDependency(dependency("road"), bytes);
  let fetches = 0, parses = 0;
  const transport = createByteTransport({ resolveUrl: url => url,
    fetch: async () => { fetches++; return new Response(bytes, { headers: { "content-length": String(bytes.length) } }); } });
  const pool = models.createRegionalModelPool({ load: transport.load, resolveUrl: url => url,
    parse: (...args) => { parses++; return models.parseRegionalModel(...args); } });
  const [west, east] = await Promise.all([pool.acquire(asset, new AbortController().signal), pool.acquire({ ...asset }, new AbortController().signal)]);
  assert.equal(west.resource, east.resource);
  assert.equal(fetches, 1); assert.equal(parses, 1);
  assert(west.resource.draws.some(draw => draw.role === "surface"));
  assert(west.resource.draws.some(draw => draw.role === "markings"));
  const disposals = new Map(), watch = value => {
    if (disposals.has(value)) return;
    disposals.set(value, 0); value.addEventListener("dispose", () => disposals.set(value, disposals.get(value) + 1));
  };
  west.resource.scene.traverse(node => { if (node.isMesh) { watch(node.geometry); [node.material].flat().forEach(watch); } });
  west.resource.draws.forEach(draw => { watch(draw.geometry); watch(draw.material); });
  const marking = west.resource.draws.find(draw => draw.role === "markings").material;
  assert.equal(marking.polygonOffset, true, "the normal road marking fix survives prepared rendering");
  const mounted = west.resource.retain();
  west.release(); east.release(); west.release();
  assert([...disposals.values()].every(count => count === 0), "unmounted sector refs cannot dispose a still-mounted model");
  assert.equal(pool.snapshot().owners, 1);
  mounted(); mounted();
  assert([...disposals.values()].every(count => count === 1), "source and derived geometry/materials each release once");
  assert.equal(pool.snapshot().entries, 0);
});

test("bad hashes and external model resources never reach parsing or issue secondary requests", async () => {
  for (const external of [false, true]) {
    const bytes = syntheticRegionalGlb(doc => { if (external) doc.buffers[0].uri = "unverified.bin"; });
    const asset = syntheticDependency(dependency("road"), bytes);
    if (!external) asset.sha256 = "f".repeat(64);
    let fetches = 0, parsed = 0;
    const transport = createByteTransport({ resolveUrl: url => url, fetch: async () => { fetches++; return new Response(bytes); } });
    const pool = models.createRegionalModelPool({ load: transport.load, resolveUrl: url => url,
      parse: (...args) => { parsed++; return models.parseRegionalModel(...args); } });
    await assert.rejects(pool.acquire(asset, new AbortController().signal), external ? /embedded geometry/ : /SHA-256/);
    await flush();
    assert.equal(fetches, 1); assert.equal(parsed, external ? 1 : 0);
    assert.deepEqual(pool.snapshot(), { active: 0, queued: 0, entries: 0, owners: 0 });
  }
});

test("last-owner cancellation keeps an uncooperative decode in its slot and disposes its late result", async () => {
  const bytes = syntheticRegionalGlb(), asset = syntheticDependency(dependency("road"), bytes), jobs = [];
  const pool = models.createRegionalModelPool({ load: async () => bytes, resolveUrl: url => url, maxConcurrent: 1,
    parse: async (...args) => {
      const ready = deferred(), job = { args, ready, disposed: 0 }; jobs.push(job);
      const parsed = await models.parseRegionalModel(args[0], args[1], new AbortController().signal, args[3]);
      await ready.promise;
      return { ...parsed, dispose: () => { job.disposed++; parsed.dispose(); } };
    } });
  const one = new AbortController(), two = new AbortController();
  const first = pool.acquire(asset, one.signal), shared = pool.acquire(asset, two.signal);
  const firstRejected = assert.rejects(first, { name: "AbortError" }), sharedRejected = assert.rejects(shared, { name: "AbortError" });
  await flush();
  one.abort(); await firstRejected;
  assert.equal(jobs[0].args[2].aborted, false, "a surviving owner retains the shared decode");
  two.abort(); await sharedRejected;
  assert.equal(jobs[0].args[2].aborted, true);
  const next = pool.acquire(asset, new AbortController().signal);
  assert.equal(pool.snapshot().active, 1); assert.equal(pool.snapshot().queued, 1);
  assert.equal(jobs.length, 1);
  jobs[0].ready.resolve(); await flush(); await flush();
  assert.equal(jobs[0].disposed, 1); assert.equal(jobs.length, 2);
  jobs[1].ready.resolve(); const current = await next;
  current.release(); await flush();
  assert.equal(jobs[1].disposed, 1);
  assert.deepEqual(pool.snapshot(), { active: 0, queued: 0, entries: 0, owners: 0 });
});

test("sector preparation releases successful siblings on failure and maps duplicate placements to one lease", async () => {
  const objects = fixture.authored_layout.objects, acquired = [], released = [];
  const broken = {
    async acquire(asset) {
      acquired.push(asset.asset);
      if (asset.kind === "road") throw Error("road decode failed");
      return { resource: { dependency: asset }, release: () => released.push(asset.asset) };
    },
  };
  await assert.rejects(models.prepareRegionalModels(fixture, objects, new AbortController().signal, broken), /road decode failed/);
  assert.deepEqual(acquired, ["commercial-cafe-01-3x2", "road_narrow"]); assert.deepEqual(released, ["commercial-cafe-01-3x2"]);
  acquired.length = released.length = 0;
  const result = await models.prepareRegionalModels(fixture, objects, new AbortController().signal, {
    async acquire(asset) {
      acquired.push(asset.asset);
      return { resource: { dependency: asset }, release: () => released.push(asset.asset) };
    },
  });
  assert.equal(result.resources.get("u4-model-cafe-a"), result.resources.get("u4-model-cafe-b"));
  assert.equal(result.resources.get("u4-model-road-west"), result.resources.get("u4-model-road-east"));
  result.release(); result.release();
  assert.equal(acquired.length, 2); assert.deepEqual(released, acquired);
});

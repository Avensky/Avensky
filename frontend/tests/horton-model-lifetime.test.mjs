import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test, { after, before } from "node:test";
import { createServer } from "vite";
import { hortonInventory } from "../../scripts/assets/horton_model_inventory.mjs";
import { syntheticRegionalGlb } from "./helpers/regionalModelGlb.mjs";

const worldRevision = "1ccdf3ae2f3fa3bd66cb9b83f25bfe799a46202e";
let vite, models;
const flush = () => new Promise(resolve => setImmediate(resolve));
before(async () => {
  vite = await createServer({ appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false, ws: false } });
  models = await vite.ssrLoadModule("/src/world/regionalPreparedModels.ts");
});
after(async () => { await vite?.close(); });

test("two Horton placement readers share one model until last release and rebuild on return", async () => {
  const report = hortonInventory(worldRevision);
  const resource = report.resources.find(row => row.asset === "tricities-cafe");
  assert.equal(resource.placements, 4);
  assert.equal(resource.placementIds.length, 4);
  assert.equal(new Set(resource.placementIds).size, 4);

  const bytes = syntheticRegionalGlb();
  const dependency = { kind:"model", asset:resource.asset, lod:0, url:"/synthetic/horton-cafe.glb",
    sha256:createHash("sha256").update(bytes).digest("hex"), size:bytes.length,
    catalog_hash:resource.revisionPairSha256 };
  let loads = 0, parses = 0, disposals = 0;
  const pool = models.createRegionalModelPool({ resolveUrl:url => url,
    load:async () => { loads++; return bytes; },
    parse:async (...args) => {
      parses++;
      const parsed = await models.parseRegionalModel(...args);
      return { ...parsed, dispose:() => { disposals++; parsed.dispose(); } };
    } });

  const [west, east] = await Promise.all([
    pool.acquire(dependency, new AbortController().signal),
    pool.acquire({ ...dependency }, new AbortController().signal),
  ]);
  assert.equal(west.resource, east.resource);
  assert.deepEqual([loads, parses, disposals], [1, 1, 0]);
  await flush();
  west.release();
  assert.deepEqual(pool.snapshot(), { active:0, queued:0, entries:1, owners:1 });
  assert.equal(disposals, 0);
  east.release();
  await flush();
  assert.deepEqual(pool.snapshot(), { active:0, queued:0, entries:0, owners:0 });
  assert.equal(disposals, 1);

  const returned = await pool.acquire(dependency, new AbortController().signal);
  assert.notEqual(returned.resource, west.resource);
  assert.deepEqual([loads, parses, disposals], [2, 2, 1]);
  returned.release();
  await flush();
  assert.equal(disposals, 2);
  assert.deepEqual(pool.snapshot(), { active:0, queued:0, entries:0, owners:0 });
});

test("collider revision changes do not alias an otherwise identical visual resource", async () => {
  const report = hortonInventory(worldRevision);
  const resource = report.resources.find(row => row.asset === "tricities-cafe");
  const bytes = syntheticRegionalGlb();
  const dependency = { kind:"model", asset:resource.asset, lod:0, url:"/synthetic/horton-cafe.glb",
    sha256:createHash("sha256").update(bytes).digest("hex"), size:bytes.length,
    catalog_hash:resource.revisionPairSha256 };
  let loads = 0;
  const pool = models.createRegionalModelPool({ resolveUrl:url => url, load:async () => { loads++; return bytes; } });
  const [original, changed] = await Promise.all([
    pool.acquire(dependency, new AbortController().signal),
    pool.acquire({ ...dependency, catalog_hash:"f".repeat(64) }, new AbortController().signal),
  ]);
  assert.notEqual(original.resource, changed.resource);
  assert.equal(loads, 2);
  original.release(); changed.release(); await flush();
  assert.deepEqual(pool.snapshot(), { active:0, queued:0, entries:0, owners:0 });
});

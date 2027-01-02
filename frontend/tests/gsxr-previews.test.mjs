import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";
import models from "../scripts/staging-motorcycle-previews.json" with { type: "json" };
import portraits from "../scripts/staging-road-portraits.json" with { type: "json" };
import { rosterPortraitPath } from "../src/game/preview/vehiclePortraitFrame.ts";

const id = "review-suzuki-gsxr-750";
const bike = models.find(model => model.id === id);
const portrait = rosterPortraitPath(id);
async function withRelease(paths, run) {
  const server = await createServer({
    configFile: false, appType: "custom", logLevel: "error", esbuild: { jsx: "automatic" },
    server: { middlewareMode: true, watch: null, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
    define: { __STAGING_ASSET_RELEASE__: JSON.stringify(paths && {
      id: "gsxr-test", paths: Object.fromEntries(paths.map(path => [path, true])),
    }) },
  });
  try { await run(file => server.ssrLoadModule("/src/" + file)); }
  finally { await server.close(); }
}

test("GSX-R 750 workshop entry requires both release assets", async () => {
  assert.equal(portraits.filter(row => row.url === portrait).length, 1);
  for (const paths of [null, [], [bike.url], [portrait], [bike.url, portrait]]) {
    await withRelease(paths, async load => {
      const { workshopPreviews } = await load("vehicles/workshopPreviews.ts");
      assert.deepEqual(workshopPreviews.map(row => row.id), paths?.length === 2 ? [id] : []);
    });
  }
});

test("GSX-R 750 is searchable under Suzuki without granting a trial, job or vehicle", async () => {
  await withRelease([bike.url, portrait], async load => {
    const { entries, workshopBuilds, hasFleetTrial, initialCatalogPosition } = await load("game/heroes/workshopCatalog.ts");
    const { workshopResults, lawClass } = await load("game/heroes/workshopGroups.ts");
    const { garageTrialCatalog } = await load("game/heroes/garageAccess.ts");
    const { stagingTestVehicle } = await load("vehicles/stagingTestVehicles.ts");
    const builds = workshopBuilds(id);
    assert.deepEqual(builds.map(row => row.id), [id]);
    assert.equal(builds[0].type, "Motorcycle");
    assert.equal(builds[0].group, "Motorcycles");
    assert.equal(builds[0].access, "preview");
    assert.equal(lawClass(builds[0]), undefined);
    assert.equal(hasFleetTrial(id), false);
    assert.equal(stagingTestVehicle(id), undefined);
    assert.deepEqual(garageTrialCatalog(builds, ["brz"], true), []);
    for (const query of ["GSX-R 750", "GSXR", "Suzuki bike", "Motorcycle 750"]) {
      const filter = { ...initialCatalogPosition(), mode: "Make", group: "Suzuki", query };
      assert.deepEqual(workshopResults(entries, "cars", filter, id, []).results.map(row => row.id), [id]);
    }
  });
});

test("Reject a truncated, altered or mismatched motorcycle before decoding", async t => {
  await withRelease([bike.url, portrait], async load => {
    const { loadTrialPreview } = await load("game/preview/loadTrialPreview.ts");
    const signal = new AbortController().signal;
    await assert.rejects(loadTrialPreview(bike.url, signal, "0".repeat(64)), /checksum mismatch/);
    let size = 1;
    t.mock.method(globalThis, "fetch", async () => new Response(new Uint8Array(size)));
    await assert.rejects(loadTrialPreview(bike.url, signal), /size mismatch/);
    size = bike.size;
    await assert.rejects(loadTrialPreview(bike.url, signal), /checksum mismatch/);
  });
});

test("A released patrol card cannot satisfy the motorcycle asset pair", async () => {
  const { default: patrol } = await import("../scripts/staging-patrol-previews.json", { with: { type: "json" } });
  const other = patrol.find(row => row.id === "review-viper-gts-patrol-2013");
  const pair = [other.url, rosterPortraitPath(other.id)];
  for (const extra of [[portrait], [bike.url], [bike.url, portrait]]) {
    await withRelease([...pair, ...extra], async load => {
      const { workshopPreviews } = await load("vehicles/workshopPreviews.ts");
      const ids = workshopPreviews.map(row => row.id);
      assert.deepEqual(ids, extra.length === 2 ? [other.id, id] : [other.id]);
    });
  }
});

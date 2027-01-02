import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";
import models from "../scripts/staging-patrol-previews.json" with { type: "json" };
import portraits from "../scripts/staging-road-portraits.json" with { type: "json" };
import { rosterPortraitPath } from "../src/game/preview/vehiclePortraitFrame.ts";

const id = "review-viper-gts-patrol-2013";
const car = models.find(model => model.id === id);
const portrait = rosterPortraitPath(id);
async function withRelease(paths, run) {
  const server = await createServer({
    configFile: false, appType: "custom", logLevel: "error", esbuild: { jsx: "automatic" },
    server: { middlewareMode: true, watch: null, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
    define: { __STAGING_ASSET_RELEASE__: JSON.stringify(paths && {
      id: "patrol-test", paths: Object.fromEntries(paths.map(path => [path, true])),
    }) },
  });
  try { await run(file => server.ssrLoadModule("/src/" + file)); }
  finally { await server.close(); }
}

test("Viper workshop entry requires both release assets", async () => {
  assert.equal(portraits.filter(row => row.url === portrait).length, 1);
  for (const paths of [null, [], [car.url], [portrait], [car.url, portrait]]) {
    await withRelease(paths, async load => {
      const { workshopPreviews } = await load("vehicles/workshopPreviews.ts");
      assert.deepEqual(workshopPreviews.map(row => row.id), paths?.length === 2 ? [id] : []);
    });
  }
});

test("Patrol is searchable under Dodge without granting a trial, patrol job or vehicle", async () => {
  await withRelease([car.url, portrait], async load => {
    const { entries, workshopBuilds, hasFleetTrial, initialCatalogPosition } = await load("game/heroes/workshopCatalog.ts");
    const { workshopResults, lawClass } = await load("game/heroes/workshopGroups.ts");
    const { garageTrialCatalog } = await load("game/heroes/garageAccess.ts");
    const { stagingTestVehicle } = await load("vehicles/stagingTestVehicles.ts");
    const builds = workshopBuilds(id);
    assert.deepEqual(builds.map(row => row.id), [id]);
    assert.equal(builds[0].access, "preview");
    assert.equal(lawClass(builds[0]), undefined);
    assert.equal(hasFleetTrial(id), false);
    assert.equal(stagingTestVehicle(id), undefined);
    assert.deepEqual(garageTrialCatalog(builds, ["brz"], true), []);
    for (const query of ["Viper", "GTS Patrol", "Dodge 2013", "SRT 013"]) {
      const filter = { ...initialCatalogPosition(), mode: "Make", group: "Dodge", query };
      assert.deepEqual(workshopResults(entries, "cars", filter, id, []).results.map(row => row.id), [id]);
    }
  });
});

test("Reject a truncated, altered or mismatched patrol car before decoding", async t => {
  await withRelease([car.url, portrait], async load => {
    const { loadTrialPreview } = await load("game/preview/loadTrialPreview.ts");
    const signal = new AbortController().signal;
    await assert.rejects(loadTrialPreview(car.url, signal, "0".repeat(64)), /checksum mismatch/);
    let size = 1;
    t.mock.method(globalThis, "fetch", async () => new Response(new Uint8Array(size)));
    await assert.rejects(loadTrialPreview(car.url, signal), /size mismatch/);
    size = car.size;
    await assert.rejects(loadTrialPreview(car.url, signal), /checksum mismatch/);
  });
});

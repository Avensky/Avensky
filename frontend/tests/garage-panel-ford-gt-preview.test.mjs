import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";
import models from "../scripts/staging-sports-previews.json" with { type: "json" };
import portraits from "../scripts/staging-road-portraits.json" with { type: "json" };
import shelby from "../scripts/staging-shelby-previews.json" with { type: "json" };
import catalogs from "../scripts/staging-private-asset-catalogs.json" with { type: "json" };
import { collectApprovedPrivateAssets } from "../scripts/staging-release.mjs";
import { rosterPortraitPath } from "../src/game/preview/vehiclePortraitFrame.ts";

const id = "review-ford-gt-2005";
const gt = models.find(row => row.id === id);
const portrait = rosterPortraitPath(id);
const ids = rows => rows.map(row => row.id);

async function withRelease(paths, run) {
  const server = await createServer({
    configFile: false, appType: "custom", logLevel: "error", esbuild: { jsx: "automatic" },
    server: { middlewareMode: true, watch: null, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
    define: { __STAGING_ASSET_RELEASE__: JSON.stringify(paths && {
      id: "gt-2005-test", paths: Object.fromEntries(paths.map(path => [path, true])),
    }) },
  });
  try { await run(file => server.ssrLoadModule("/src/" + file)); }
  finally { await server.close(); }
}

const stock = shelby.find(row => row.id === "review-shelby-gt500-2013");
const stockPair = [stock.url, rosterPortraitPath(stock.id)];

test("The 2005 Ford GT has a separate sports catalog entry and portrait", () => {
  assert.equal(catalogs.filter(path => path === "frontend/scripts/staging-sports-previews.json").length, 1);
  assert.equal(models.filter(row => row.id === id || row.url === gt.url).length, 1);
  assert.equal(portraits.filter(row => row.url === portrait).length, 1);
  const assets = collectApprovedPrivateAssets([models, portraits, shelby]);
  assert.equal(assets[gt.url].sha256, gt.sha256);
  assert.ok(assets[portrait].size > 0);
  assert.ok(!shelby.some(row => row.sha256 === gt.sha256 || row.id === id));
});

test("A Shelby asset cannot complete a partial GT release", async () => {
  for (const paths of [null, [], [gt.url], [portrait], [...stockPair, gt.url], [...stockPair, portrait]]) {
    await withRelease(paths, async load => {
      const { workshopPreviews } = await load("vehicles/workshopPreviews.ts");
      assert.equal(ids(workshopPreviews).includes(id), false);
      assert.equal(ids(workshopPreviews).includes(stock.id), !!paths?.includes(stock.url));
    });
  }
});

test("The Ford GT has one Road preview, independent of GT500 ownership and trial access", async () => {
  await withRelease([gt.url, portrait, ...stockPair], async load => {
    const { entries, workshopBuilds, hasFleetTrial, initialCatalogPosition } = await load("game/heroes/workshopCatalog.ts");
    const { workshopResults, lawClass } = await load("game/heroes/workshopGroups.ts");
    const { garageTrialCatalog } = await load("game/heroes/garageAccess.ts");
    const { stagingTestVehicle } = await load("vehicles/stagingTestVehicles.ts");
    const { availableFleet, availableGarageFleet } = await load("game/social/stagingFleet.ts");
    const builds = workshopBuilds(id);
    assert.deepEqual(ids(builds), [id]);
    assert.equal(ids(workshopBuilds(stock.id)).includes(id), false);
    const [card] = builds;
    assert.equal(card.access, "preview");
    assert.equal(card.group, "Sports cars");
    assert.equal(card.craft.url, gt.url);
    assert.deepEqual(card.craft.dimensions, gt.dimensions);
    assert.equal(lawClass(card), undefined);
    assert.equal(hasFleetTrial(id), false);
    assert.equal(stagingTestVehicle(id), undefined);
    assert.deepEqual(garageTrialCatalog(builds, ["brz"], true), []);
    assert.ok(![...availableFleet(), ...availableGarageFleet()].some(row => row.id === id));
    for (const [mode, group] of [["Make", "Ford"], ["Class", "Sports coupes"], ["Collection", "Track day"]]) {
      const position = { ...initialCatalogPosition(), mode, group, query: "2005" };
      const results = workshopResults(entries, "cars", position, id).results;
      assert.equal(results.filter(row => row.id === id).length, 1, mode);
      assert.ok(!ids(results).includes(stock.id));
    }
  });
});

test("The shared loader rejects a Shelby pin, truncation and a changed GT before decoding", async t => {
  await withRelease([gt.url, portrait], async load => {
    const { loadTrialPreview } = await load("game/preview/loadTrialPreview.ts");
    const signal = new AbortController().signal;
    let size = 1;
    const request = t.mock.method(globalThis, "fetch", async () => new Response(new Uint8Array(size)));
    await assert.rejects(loadTrialPreview(gt.url, signal, stock.sha256), /checksum mismatch/);
    assert.equal(request.mock.callCount(), 0);
    await assert.rejects(loadTrialPreview(gt.url, signal), /size mismatch/);
    size = gt.size;
    await assert.rejects(loadTrialPreview(gt.url, signal), /checksum mismatch/);
  });
});

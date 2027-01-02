import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";
import models from "../scripts/staging-offroad-previews.json" with { type: "json" };
import portraits from "../scripts/staging-road-portraits.json" with { type: "json" };
import patrol from "../scripts/staging-patrol-previews.json" with { type: "json" };
import catalogs from "../scripts/staging-private-asset-catalogs.json" with { type: "json" };
import { collectApprovedPrivateAssets } from "../scripts/staging-release.mjs";
import { rosterPortraitPath } from "../src/game/preview/vehiclePortraitFrame.ts";

const id = "review-hummer-h1";
const h1 = models.find(row => row.id === id);
const portrait = rosterPortraitPath(id);
const ids = rows => rows.map(row => row.id);

async function withRelease(paths, run) {
  const server = await createServer({
    configFile: false, appType: "custom", logLevel: "error", esbuild: { jsx: "automatic" },
    server: { middlewareMode: true, watch: null, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
    define: { __STAGING_ASSET_RELEASE__: JSON.stringify(paths && {
      id: "h1-test", paths: Object.fromEntries(paths.map(path => [path, true])),
    }) },
  });
  try { await run(file => server.ssrLoadModule("/src/" + file)); }
  finally { await server.close(); }
}

test("The H1 has one private model, one matching portrait and a registered catalog", () => {
  assert.equal(catalogs.filter(path => path === "frontend/scripts/staging-offroad-previews.json").length, 1);
  assert.equal(models.filter(row => row.id === id || row.url === h1.url).length, 1);
  assert.equal(portraits.filter(row => row.url === portrait).length, 1);
  const approved = collectApprovedPrivateAssets([models, portraits]);
  assert.equal(approved[h1.url].sha256, h1.sha256);
  assert.equal(approved[portrait].size > 0, true);
  assert.equal(h1.kind, "SUV");
  assert.equal(h1.url, "/models/staging-detail/cars/hummer-h1.glb");
});

test("Keep the H1 hidden until both private release assets are present", async () => {
  for (const paths of [null, [], [h1.url], [portrait], [h1.url, portrait]]) {
    await withRelease(paths, async load => {
      const { workshopPreviews } = await load("vehicles/workshopPreviews.ts");
      assert.deepEqual(ids(workshopPreviews), paths?.length === 2 ? [id] : []);
    });
  }
});

test("Hummer H1 has one off-road preview and grants no fleet, trial or law access", async () => {
  await withRelease([h1.url, portrait], async load => {
    const { entries, workshopBuilds, hasFleetTrial, initialCatalogPosition } = await load("game/heroes/workshopCatalog.ts");
    const { workshopResults, lawClass } = await load("game/heroes/workshopGroups.ts");
    const { garageTrialCatalog } = await load("game/heroes/garageAccess.ts");
    const { stagingTestVehicle } = await load("vehicles/stagingTestVehicles.ts");
    const { availableFleet, availableGarageFleet } = await load("game/social/stagingFleet.ts");
    const builds = workshopBuilds(id);
    assert.deepEqual(ids(builds), [id]);
    const [card] = builds;
    assert.equal(card.access, "preview");
    assert.equal(card.type, "SUV");
    assert.equal(card.group, "Off-road");
    assert.equal(card.craft.url, h1.url);
    assert.deepEqual(card.craft.dimensions, h1.dimensions);
    assert.equal(lawClass(card), undefined);
    assert.equal(hasFleetTrial(id), false);
    assert.equal(stagingTestVehicle(id), undefined);
    assert.deepEqual(garageTrialCatalog(builds, ["brz"], true), []);
    assert.equal([...availableFleet(), ...availableGarageFleet()].some(row => row.id === id), false);
    for (const [mode, group, query] of [
      ["Make", "Hummer", "Hummer H1"], ["Class", "SUVs & crossovers", "H1 SUV"],
      ["Collection", "Off-road", "Hummer"],
    ]) {
      const filter = { ...initialCatalogPosition(), mode, group, query };
      assert.deepEqual(ids(workshopResults(entries, "cars", filter, id).results), [id]);
    }
  });
});

test("Reject wrong pins, truncation and changed H1 bytes before decoding", async t => {
  await withRelease([h1.url, portrait], async load => {
    const { loadTrialPreview } = await load("game/preview/loadTrialPreview.ts");
    const signal = new AbortController().signal;
    let size = 1;
    const request = t.mock.method(globalThis, "fetch", async () => new Response(new Uint8Array(size)));
    await assert.rejects(loadTrialPreview(h1.url, signal, "0".repeat(64)), /checksum mismatch/);
    assert.equal(request.mock.callCount(), 0);
    await assert.rejects(loadTrialPreview(h1.url, signal), /size mismatch/);
    size = h1.size;
    await assert.rejects(loadTrialPreview(h1.url, signal), /checksum mismatch/);
  });
});

test("An existing Charger preview cannot satisfy a missing H1 asset", async () => {
  const charger = patrol.find(row => row.id === "review-charger-patrol");
  const pair = [charger.url, rosterPortraitPath(charger.id)];
  for (const extra of [[portrait], [h1.url], [h1.url, portrait]]) {
    await withRelease([...pair, ...extra], async load => {
      const { workshopPreviews } = await load("vehicles/workshopPreviews.ts");
      assert.deepEqual(ids(workshopPreviews), extra.length === 2 ? [charger.id, id] : [charger.id]);
    });
  }
});

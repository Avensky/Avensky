import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { Box3, Group, Vector3 } from "three";
import { createServer } from "vite";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import manifest from "../scripts/pending-fleet.json" with { type: "json" };
import catalog from "../src/vehicles/generated/assetCatalog.json" with { type: "json" };

const a91Id = "review-gr-supra-a91-cf";
const a91Model = manifest.find(x => x.id === a91Id).url;
const a91Portrait = `/textures/vehicles/portraits/${a91Id}.webp`;

async function release(paths, check) {
  const server = await createServer({
    configFile: false, appType: "custom", logLevel: "error",
    server: { middlewareMode: true, watch: null, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
    define: { __STAGING_ASSET_RELEASE__: JSON.stringify({
      id: "supra-test", paths: Object.fromEntries(paths.map(path => [path, true])),
    }) },
  });
  try { await check(file => server.ssrLoadModule("/src/" + file + ".ts")); }
  finally { await server.close(); }
}

test("Factory Supra changes body, portrait and all distance tiers together", async () => {
  for (const paths of [[a91Model], [a91Portrait], [a91Model, a91Portrait]]) {
    await release(paths, async load => {
      const assets = await load("vehicles/assetCatalog");
      const { rosterPortraitPath } = await load("game/preview/vehiclePortraitFrame");
      const ready = paths.length === 2;
      assert.equal(assets.vehicleModelUrl("supra"), ready ? a91Model : catalog.assets.supra.model);
      assert.equal(rosterPortraitPath("supra"), ready ? a91Portrait : "/textures/vehicles/portraits/supra.webp");
      assert.equal(rosterPortraitPath(a91Id), a91Portrait);
      for (const tier of ["near", "medium", "far"])
        assert.equal(assets.vehicleLodUrl("supra", tier) === a91Model, ready);
      assert.equal(assets.vehicleModelUrl("brz"), catalog.assets.brz.model);
    });
  }
});

test("A91 factory preserves the fitted hero wheels, plates, paint, damage and lamps", {
  skip: !process.env.AVENSKY_LAMP_MODELS,
}, async t => {
  // Native modules in this test worker read the same release as the browser.
  globalThis.__STAGING_ASSET_RELEASE__ = { id: "supra", paths: { [a91Model]: true, [a91Portrait]: true } };
  t.after(() => { delete globalThis.__STAGING_ASSET_RELEASE__; });
  const load = path => import("../src/" + path + ".ts");
  const { scene } = await loadVehicleGeometry(await readFile(join(process.env.AVENSKY_LAMP_MODELS, a91Id + ".glb")));
  const { createSupraVisualRig } = await load("vehicles/tools/supraVisualRig");
  const { fitMovingHub } = await load("vehicles/tools/factoryWheelFit");
  const { panelMeshNames } = await load("vehicles/cosmetics/fleetPanelFits");
  const { mountWorkshopPaint } = await load("vehicles/cosmetics/panelFinish");
  const { plateHolders } = await load("vehicles/cosmetics/plateFits");
  const { applyGarageRims } = await load("vehicles/cosmetics/garageRims");
  const { initialWheels } = await load("game/heroes/wheelStudio");
  const { fitGrSupra } = await load("vehicles/damage/grSupraFits");
  const { lensProfiles } = await load("vehicles/tools/roadLensData");
  const { prepareRoadLampSurface } = await load("vehicles/tools/roadLampSurface");
  const { measureGrKit } = await load("vehicles/tools/grSupraLamps");
  const { grSupraTraffic } = await load("vehicles/tools/grSupraTraffic");
  const exterior = grSupraTraffic(scene);
  assert.equal(grSupraTraffic(scene), exterior);
  assert.deepEqual(exterior.children.map(m => m.name), ["paint", "trim"]);
  const bounds = new Box3().setFromObject(exterior, true);
  assert.ok(bounds.min.y > -.001 && bounds.min.y < .001);
  assert.ok(bounds.max.z > 2.19 && bounds.min.z < -2.13 && bounds.max.y > 1.30);
  const rig = createSupraVisualRig(scene);
  const { root } = rig;
  const corners = ["fl", "fr", "rl", "rr"];
  for (const [i, wheel] of rig.wheelAssemblies.entries()) {
    assert.ok(wheel);
    assert.ok(Math.abs(new Box3().setFromObject(wheel.carrier, true).min.y) < .001);
    const position = new Vector3(i < 2 ? .849 : .889, wheel.carrier.position.y, i < 2 ? 1.239 : -1.227);
    if (!(i % 2)) position.x *= -1;
    fitMovingHub("supra", corners[i], new Group(), position);
    assert.ok(position.distanceTo(wheel.carrier.position) < .001);
    assert.equal(wheel.spinner.children.length, 3);
    for (const mesh of wheel.spinner.children) {
      assert.ok(mesh.material.map && mesh.material.depthWrite && !mesh.material.transparent);
    }
  }
  const car = new Group().add(root, ...rig.wheelAssemblies.map(wheel => wheel.carrier));
  const rims = rig.wheelAssemblies.map(wheel => wheel.spinner.children.find(m => /Rim142A/.test(m.material.name)));
  const sourceRims = rims.map(mesh => mesh.material);
  const untint = applyGarageRims(car, "supra", "factory", "#2244ee");
  for (const rim of rims) assert.equal(rim.material.color.getHexString(), "2244ee");
  untint();
  const undo = applyGarageRims(car, "supra", "factory", "factory", car, initialWheels("supra"));
  for (const rim of rims) assert.equal(rim.material.visible, false);
  undo();
  rims.forEach((mesh, i) => assert.equal(mesh.material, sourceRims[i]));
  const panes = measureGrKit(a91Id, root);
  assert.equal(panes.headlights, 1120);
  assert.equal(panes.brakes, 1054);
  panes.geometry.dispose();
  const draw = prepareRoadLampSurface(lensProfiles.supra, 1);
  assert.equal(draw.material.defines.GR_LENS_HEIGHT, "0.026");
  draw.write(0, 1, 1, 2, 0, 0, 0, false);
  assert.deepEqual([...draw.state.array], [1, 1, 2, 0]);
  draw.dispose();
  const [hood, hatch] = panelMeshNames("supra").map(name => root.getObjectByName(name));
  const paint = mountWorkshopPaint(root, "supra");
  await paint.update({ hoodColor: "#d52222", trunkColor: "#2244ee" });
  for (const panel of [hood, hatch]) assert.match(panel.material.customProgramCacheKey(), /deck-paint-2-supra/);
  const fit = fitGrSupra(root);
  assert.deepEqual(Object.keys(fit.bindings).sort(), ["front", "hood", "left", "leftDoor", "rear", "right", "rightDoor"]);
  assert.ok(fit.bindings.hood.includes(hood));
  assert.ok(fit.bindings.rear.includes(root.getObjectByName(plateHolders("supra")[0].mesh)));
  fit.dispose();
  paint.dispose();
  rig.dispose();
});

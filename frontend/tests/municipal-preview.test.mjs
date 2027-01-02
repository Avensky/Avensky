import assert from "node:assert/strict";
import test from "node:test";
import { DoubleSide, Group, Mesh, MeshStandardMaterial } from "three";
import { createServer } from "vite";
import models from "../scripts/staging-municipal-previews.json" with { type: "json" };
import portraits from "../scripts/staging-road-portraits.json" with { type: "json" };
import { stagingTestVehicles } from "../src/vehicles/stagingTestVehicles.ts";
import { supportsWorkEquipment } from "../src/vehicles/tools/workVehicles.ts";
import { preparePreviewGlazing } from "../src/vehicles/tools/previewGlazing.ts";
import { municipalEquipment } from "../src/vehicles/tools/municipalEquipment.ts";

const cards = models.map(({ id }) => portraits.find(p => p.url.endsWith("/" + id + ".webp")));
const ids = models.map(row => row.id);
async function release(files, check) {
  const paths = Object.fromEntries(files.map(({url, sha256, size}) => [url, {sha256, size}]));
  const vite = await createServer({
    configFile: false, server: {middlewareMode: true, watch: null, hmr: false, ws: false},
    optimizeDeps: {noDiscovery: true, include: []},
    define: {__STAGING_ASSET_RELEASE__: JSON.stringify({id: "municipal", paths})},
  });
  try {
    const { installedPreviews } = await vite.ssrLoadModule("/src/game/heroes/normalizedFleet.ts");
    await check(installedPreviews().filter(row => ids.includes(row.id)), vite);
  } finally { await vite.close(); }
}

test("only complete municipal pairs are discoverable and neither can enter a trial or work snapshot", async () => {
  assert.deepEqual(ids, ["review-fire-engine", "review-street-sweeper"]);
  for (const id of ids) {
    assert.equal(stagingTestVehicles.some(v => v.id === id), false);
    assert.equal(supportsWorkEquipment(id), false);
  }
  await release([models[0], cards[1]], rows => assert.deepEqual(rows, []));
  await release([...models, cards[1]], rows => assert.deepEqual(rows.map(r => r.id), [ids[1]]));
  await release([...models, ...cards], async (rows, vite) => {
    assert.deepEqual(rows.map(r => r.id), ids);
    assert.ok(rows.every(r => r.access === "preview"));
    const {workshopResults, inSection} = await vite.ssrLoadModule("/src/game/heroes/workshopGroups.ts");
    for (const row of rows) {
      assert.ok(inSection(row, "trucks") && !inSection(row, "cars") && !inSection(row, "law"));
    }
    for (const [mode, group, query, expected] of [
      ["Class", "Service", "aerial ladder", [ids[0]]],
      ["Class", "Service", "sanitation", [ids[1]]],
      ["Collection", "City services", "", ids], ["Make", "Avensky", "", ids],
    ]) {
      const filter = {mode, group, query, access: "", anchor: 0};
      assert.deepEqual(workshopResults(rows, "trucks", filter).results.map(r => r.id), expected);
    }
    const {loadTrialPreview} = await vite.ssrLoadModule("/src/game/preview/loadTrialPreview.ts");
    const controller = new AbortController();
    await assert.rejects(loadTrialPreview(models[0].url, controller.signal, models[1].sha256), /checksum mismatch/);
    controller.abort();
    await assert.rejects(loadTrialPreview(models[1].url, controller.signal), {name: "AbortError"});
  });
});

test("equipment goes idle, respects reduced motion and releases the cloned lenses on exit", () => {
  const scene = new Group();
  const part = (name, object = new Group()) => { object.name = name; scene.add(object); return object; };
  assert.equal(municipalEquipment(ids[0], scene), undefined);
  part("sweeper_body");
  const left = part("brush_L"), right = part("brush_R");
  left.position.set(-.662, .34, 1.67);
  right.position.set(.662, .34, 1.67);
  for (const kind of ["beacon", "headlight", "taillight"]) {
    const lens = new MeshStandardMaterial();
    for (const side of ["L", "R"]) part(kind + "_" + side, new Mesh(undefined, lens));
  }
  const beacon = scene.getObjectByName("beacon_L"), original = beacon.material;
  const rig = municipalEquipment(ids[1], scene);
  assert.equal(rig.tick(.04), false);
  assert.equal(municipalEquipment(ids[1], scene), undefined);
  rig.set(1);
  assert.ok(rig.tick(.04));
  assert.ok(left.rotation.y > 0 && left.rotation.y === -right.rotation.y);
  rig.reduce(true);
  rig.lights(true, true);
  assert.equal(rig.tick(.04), false);
  assert.ok(beacon.material.emissiveIntensity > 0);
  const paused = left.rotation.y;
  rig.set(1);
  assert.ok(left.rotation.y > paused);
  assert.equal(rig.tick(.04), false);
  rig.reset();
  assert.equal(left.rotation.y, 0);
  assert.equal(beacon.material, original);
  assert.equal(rig.tick(.04), false);
  municipalEquipment(ids[1], scene).reset();
});

test("only the selected two-sided, thin glazing loses its extra pass", () => {
  const root = new Group();
  const pane = new MeshStandardMaterial({name:"glass", side:DoubleSide, opacity:.29, transparent:true, depthWrite:false});
  const lens = pane.clone(), opaque = pane.clone();
  lens.name = "lamps";
  opaque.depthWrite = true;
  for (const m of [pane, lens, opaque]) root.add(new Mesh(undefined, m));
  preparePreviewGlazing(root, "glass");
  assert.ok(pane.forceSinglePass && pane.side === DoubleSide && pane.opacity === .29);
  assert.equal(lens.forceSinglePass, false);
  assert.equal(opaque.forceSinglePass, false);
});

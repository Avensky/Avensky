import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { Box3, Scene, Vector3 } from "three";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { vehicleModelUrl } from "../src/vehicles/assetCatalog.ts";
import { panelMeshNames } from "../src/vehicles/cosmetics/fleetPanelFits.ts";
import { mountLicensePlate } from "../src/vehicles/cosmetics/licensePlate.ts";
import { mountWorkshopPaint } from "../src/vehicles/cosmetics/panelFinish.ts";
import { pilotRoadParts } from "../src/vehicles/damage/pilotRoadParts.ts";
import { fitRoadParts, roadPartNames } from "../src/vehicles/damage/roadPartFits.ts";
import { batchStaticVehicleMeshes, staticVehicleBatchSources } from "../src/vehicles/tools/staticVehicleBatches.ts";
import { createSupraVisualRig } from "../src/vehicles/tools/supraVisualRig.ts";

const model = "supra";
const bytes = await readFile(new URL("../public" + vehicleModelUrl(model), import.meta.url));
const skip = bytes.toString("ascii", 0, 4) !== "glTF" && process.env.REQUIRE_GARAGE_GLB !== "1";
const asset = skip ? undefined : (await loadVehicleGeometry(bytes)).scene;

// Triangle counts and indexed bounds in millimetres, in mask order.
const measured = {
  left:      [1887, 702,852,38,1016,1029,344],
  right:     [1887, -1016,852,38,-702,1029,344],
  // The upper return is part of the fitted wheel opening and departs with the fascia.
  front:     [12162, -968,93,1369,968,704,2281],
  rear:      [11510, -937,131,-2224,937,769,-1580],
  leftDoor:  [9267, 627,231,-878,952,1160,502],
  rightDoor: [8864, -952,231,-878,-627,1160,502],
  hood:      [9613, -963,650,447,963,931,2007],
};

function visible(root) {
  const result = [];
  root.traverseVisible(m => { if (m.isMesh) result.push(m); });
  return result;
}

function triangles(meshes) {
  return meshes.reduce((count, mesh) => count + mesh.geometry.index.count / 3, 0);
}

function measure(meshes) {
  const bounds = new Box3(), point = new Vector3();
  for (const mesh of meshes) {
    const { index, attributes } = mesh.geometry;
    for (const i of index.array)
      bounds.expandByPoint(point.fromBufferAttribute(attributes.position, i).applyMatrix4(mesh.matrixWorld));
  }
  return [triangles(meshes), ...[...bounds.min, ...bounds.max].map(x => Math.round(x * 1000))];
}

function setup(t, reorder = false) {
  const rig = createSupraVisualRig(asset), root = rig.root;
  const world = new Scene().add(root);
  if (reorder) {
    // Give the shared trim a nonzero batch offset after the belt and wing.
    const trim = visible(root).find(m => m.name.startsWith("tKit6_Coloured_"));
    trim.parent.add(trim);
  }
  const batch = batchStaticVehicleMeshes(root, { protectedNames: [...panelMeshNames(model), ...roadPartNames(model)] });
  t.after(() => { batch.dispose(); rig.dispose(); });
  return { root, world };
}

test("GR Supra keeps the source fascia at its original height when fitting the wheel arches", { skip }, t => {
  setup(t);
  const raw = asset.clone(true);
  const fit = fitRoadParts(raw, model);
  t.after(() => fit.dispose());
  raw.updateMatrixWorld(true);
  assert.deepEqual(measure(fit.bindings.front), [12162, -968,93,1369,968,691,2281]);
});

test("GR Supra fits seven assemblies without capturing the wing, belt, windscreen or engine", { skip }, async t => {
  const { root } = setup(t, true), before = visible(root);
  const trim = before.find(m => staticVehicleBatchSources(m)?.some(s => s.name.startsWith("tKit6_Coloured_")));
  assert.ok(trim && staticVehicleBatchSources(trim)[0].name.startsWith("tSeatBelt_"));
  const fit = fitRoadParts(root, model);
  root.updateMatrixWorld(true);
  assert.equal(triangles(visible(root)), triangles(before));
  for (const [key, bounds] of Object.entries(measured))
    assert.deepEqual(measure(fit.bindings[key]), bounds, key);
  for (const side of ["left", "right"]) {
    const mirror = fit.bindings[side];
    const count = prefix => triangles(mirror.filter(m => m.name.includes(prefix)));
    assert.equal(count("tKit6_Paint_"), 578, "cap and fasteners");
    assert.equal(count("Mesh003"), 73, "indicator lens");
    assert.equal(count("tKit6_Light_"), 23, "indicator");
    assert.ok(mirror.some(m => m.geometry.attributes === trim.geometry.attributes));
    const door = fit.bindings[side + "Door"];
    assert.equal(door.filter(m => m.name.includes("WindowInside") || m.name.includes("Mesh003")).length, 2);
  }
  const panels = mountWorkshopPaint(root, model);
  await panels.update({ hoodColor: "#d52222", trunkColor: "#2244ee" });
  const [hood, hatch] = panelMeshNames(model).map(name => root.getObjectByName(name));
  assert.ok(fit.bindings.hood.includes(hood) && !Object.values(fit.bindings).flat().includes(hatch));
  assert.match(hood.material.customProgramCacheKey(), /deck-paint-2-supra/);
  const source = before.find(m => m.name.startsWith("tKit6_Paint_"));
  const original = source.material;
  source.material = original.clone();
  fit.sync();
  for (const key of ["left", "right", "front", "rear", "leftDoor", "rightDoor"]) {
    const skin = fit.bindings[key].find(m => m.geometry.attributes === source.geometry.attributes);
    assert.equal(skin.material, source.material, key);
  }
  fit.dispose();
  source.material.dispose();
  source.material = original;
  panels.dispose();
  assert.deepEqual(visible(root), before);
});

test("GR Supra releases and restores every part, including the plate and carried mirrors", { skip }, t => {
  const { root, world } = setup(t);
  const noop = () => {}, canvas = {};
  canvas.getContext = () => ({
    canvas, beginPath: noop, roundRect: noop, fillRect: noop, arc: noop, clearRect: noop,
    clip: noop, fill: noop, stroke: noop, save: noop, restore: noop, fillText: noop,
    createLinearGradient: () => ({ addColorStop: noop }),
  });
  const document = globalThis.document;
  globalThis.document = { createElement: () => canvas };
  try {
    const plate = mountLicensePlate(root, model, { plateText: "A90" });
    t.after(() => plate.dispose());
  } finally {
    if (document) globalThis.document = document;
    else delete globalThis.document;
  }
  const before = visible(root), total = triangles(before);
  const pilot = pilotRoadParts(model), tick = mask => pilot.update(root, world, mask, .025);
  for (const [i, key] of Object.keys(measured).entries()) {
    const bit = 1 << (2 * i);
    // The source fit still includes both badge islands. Hidden triangles
    // must stay absent on the detached fascia and after a repair.
    const hiddenBadge = key === "front" ? 40 : key === "rear" ? 74 - 40 : 0;
    const missing = measured[key][0] - hiddenBadge + (key.endsWith("Door") ? measured[key.slice(0,-4)][0] : key === "rear" ? 2 : 0);
    tick(0); tick(bit); tick(2 * bit); tick(3 * bit);
    const dropped = world.getObjectByName("road-debris-" + key);
    assert.ok(dropped, key);
    assert.equal(triangles(visible(dropped)), missing, key);
    assert.equal(triangles(visible(root)), total - missing, key);
    assert.equal(!!dropped.getObjectByName("custom-rear-plate"), key === "rear");
    tick(0);
    assert.deepEqual(visible(root), before);
    assert.equal(world.children.length, 1);
  }
  pilot.reset();
  tick(3 << 8);
  assert.equal(world.children.length, 1, "reconnect does not replay the impact");
  assert.equal(triangles(visible(root)), total - measured.leftDoor[0] - measured.left[0]);
  pilot.reset();
  assert.deepEqual(visible(root), before);
});

test("GR Supra rejects a same-size re-export before hiding any source", { skip }, t => {
  const { root } = setup(t), before = visible(root);
  const window = root.getObjectByName("Mesh003");
  window.geometry = window.geometry.clone();
  window.geometry.index.array.reverse();
  const fit = fitRoadParts(root, model);
  assert.deepEqual(fit.bindings, {});
  assert.deepEqual(visible(root), before);
  fit.dispose();
  window.geometry.dispose();
});

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { Group, Mesh, MeshStandardMaterial, Texture } from "three";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { editWheels, initialWheels, tireSlots } from "../src/game/heroes/wheelStudio.ts";
import { vehicleModelUrl } from "../src/vehicles/assetCatalog.ts";
import { applyGarageRims, supportsGarageRims } from "../src/vehicles/cosmetics/garageRims.ts";
import { prepareVehicleVisual } from "../src/vehicles/tools/vehicleMaterials.ts";
import { prepareWorkshopHubs } from "../src/vehicles/tools/workshopHubs.ts";

const model = "skyline34", gold = "#dba763";
const alloy = ["rim", "riminside", "rNissan_SkylineGTRR34F2_1999_Wheel1A_3D_3DWheel1A_Material1.013"];
const corners = ["FL", "FR", "RL", "RR"];

function checkTint(root, targets) {
  const originals = new Map();
  root.traverse(mesh => {
    if (mesh.isMesh) originals.set(mesh, [mesh.material, mesh.geometry]);
  });
  const restored = () => {
    for (const [mesh, [material]] of originals) assert.equal(mesh.material, material);
  };
  for (const color of ["factory", "#bad"]) {
    applyGarageRims(root, model, "factory", color);
    restored();
  }
  const release = applyGarageRims(root, model, "factory", gold);
  const clones = new Set();
  assert.equal(targets.size, 12);
  assert.equal(root.getObjectByName("Garage rim"), undefined);
  for (const [mesh, [material, geometry]] of originals) {
    assert.equal(mesh.geometry, geometry);
    if (!targets.has(mesh)) {
      assert.equal(mesh.material, material, mesh.name);
      continue;
    }
    assert.notEqual(mesh.material, material);
    assert.notEqual(material.color.getHexString(), gold.slice(1));
    assert.equal(mesh.material.color.getHexString(), gold.slice(1));
    for (const key of ["normalMap","metalnessMap","roughnessMap","onBeforeCompile","customProgramCacheKey"])
      assert.equal(mesh.material[key], material[key]);
    clones.add(mesh.material);
  }
  let disposed = 0;
  for (const material of clones) material.addEventListener("dispose", () => disposed++);
  release();
  release();
  assert.equal(disposed, clones.size);
  restored();
}

test("Nightfall tints only complete R34 spinners and restores shared factory materials", () => {
  const root = new Group(), targets = new Set();
  const materials = [...alloy, alloy[2].replace(".013", ".012"), "cal_m", "brack", tireSlots[model]]
    .map(name => new MeshStandardMaterial({ name, normalMap: new Texture() }));
  materials[0].onBeforeCompile = () => {};
  materials[0].customProgramCacheKey = () => "alloy";
  root.add(new Mesh(undefined, materials[0]));
  for (const corner of corners) {
    const spinner = new Group();
    spinner.name = corner + "_SPINNER";
    root.add(spinner);
    for (const material of materials) {
      const mesh = new Mesh(undefined, material);
      spinner.add(mesh);
      if (alloy.includes(material.name)) targets.add(mesh);
    }
  }
  assert.equal(supportsGarageRims(model), false);
  checkTint(root, targets);
  const rear = root.getObjectByName("RR_SPINNER");
  rear.name = "RL_SPINNER";
  applyGarageRims(root, model, "factory", gold);
  for (const mesh of targets) assert.ok(materials.includes(mesh.material));
});

test("the shipped R34 keeps its spoke geometry and a fitted wheel set takes priority", async t => {
  const bytes = await readFile(new URL("../public" + vehicleModelUrl(model), import.meta.url));
  if (bytes.toString("ascii", 0, 4) !== "glTF") {
    if (process.env.REQUIRE_GARAGE_GLB === "1") assert.fail("Missing LFS model " + model);
    return t.skip("Hydrate R34");
  }
  const { scene } = await loadVehicleGeometry(bytes);
  const visual = prepareVehicleVisual(scene, model);
  t.after(() => visual.dispose());
  const { root } = visual;
  prepareWorkshopHubs(root, model);
  const targets = new Set();
  for (const corner of corners) {
    const spinner = root.getObjectByName("SPIN_" + corner);
    for (const name of alloy) {
      const matching = [];
      spinner.traverse(mesh => { if (mesh.material?.name === name) matching.push(mesh); });
      assert.equal(matching.length, 1, corner + "/" + name);
      targets.add(matching[0]);
    }
  }
  checkTint(root, targets);
  const setup = editWheels(initialWheels(model), "both", {face:"#314159"});
  const release = applyGarageRims(root, model, "factory", gold, root, setup);
  const rims = root.getObjectsByProperty("name", "Garage rim");
  assert.equal(rims.length, 4);
  for (const rim of rims) assert.equal(rim.material[0].color.getHexString(), "314159");
  release();
  assert.equal(root.getObjectByName("Garage rim"), undefined);
});

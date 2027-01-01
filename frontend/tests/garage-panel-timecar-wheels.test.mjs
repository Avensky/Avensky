import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { Group, ShaderLib } from "three";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { prepareGaragePointLights } from "../src/game/preview/garagePointLights.ts";
import { editWheels, initialWheels } from "../src/game/heroes/wheelStudio.ts";
import { vehicleModelUrl } from "../src/vehicles/assetCatalog.ts";
import { applyGarageRims } from "../src/vehicles/cosmetics/garageRims.ts";
import { fitAdventureSurfaces } from "../src/vehicles/tools/adventureSurfaces.ts";
import { sharedFleetRoughness } from "../src/vehicles/tools/fleetMaterialLibrary.ts";
import { applyBackendWheelPose, extractWheelAssembly } from "../src/vehicles/tools/vehicleVisualRig.ts";

test("Timecar retains its tread relief and restores each spinning wheel after a custom fit", async t => {
  const bytes = await readFile(new URL("../public" + vehicleModelUrl("timecar"), import.meta.url)).catch(error => {
    if (error.code !== "ENOENT") throw error;
  });
  if (bytes?.toString("ascii", 0, 4) !== "glTF") {
    if (process.env.REQUIRE_GARAGE_GLB === "1") assert.fail("Missing Timecar model");
    return t.skip("Install the Timecar GLB");
  }
  const { scene } = await loadVehicleGeometry(bytes);
  const body = scene.clone(true);
  const rigs = ["FL", "FR", "RL", "RR"].map(c => extractWheelAssembly(body, {
    model: "timecar", corner: c.toLowerCase(), rootNames: ["WHEEL_" + c],
    isFixedPart: part => part.name === "CALIPER_" + c,
  }));
  const carriers = rigs.map(rig => rig.carrier);
  const assembly = new Group().add(body, ...carriers);
  const release = fitAdventureSurfaces("timecar", body, carriers);
  const stock = new Map();
  const releaseLights = prepareGaragePointLights(assembly, "vehicle");
  for (const { spinner } of rigs) {
    const wheel = spinner.getObjectByProperty("isMesh", true);
    const donor = scene.getObjectByName(wheel.name);
    assert.equal(wheel.geometry, donor.geometry);
    assert.ok(donor.material.normalMap);
    assert.equal(wheel.material.normalMap, donor.material.normalMap);
    assert.equal(wheel.material.roughnessMap, sharedFleetRoughness("rubber-micrograin"));
    assert.ok(wheel.material.roughness > 0);
    assert.equal(fitAdventureSurfaces("timecar", spinner), undefined);
    const shader = { ...ShaderLib.physical, uniforms: {} };
    wheel.material.onBeforeCompile(shader);
    assert.equal(shader.vertexShader.match(/timeWheelPoint = position/g)?.length, 1);
    assert.equal(shader.fragmentShader.match(/#include <normal_fragment_maps>/g)?.length, 1);
    // With the shop environment loaded, the wheel and the reflection
    // strip share a single fragment main(). Both axles must link.
    assert.match(shader.fragmentShader, /defined\( USE_ENVMAP \)/);
    assert.match(shader.fragmentShader, /vehicleNormal/);
    const names = [...shader.fragmentShader.matchAll(/\b(?:float|vec[234])\s+(\w+)\s*=/g)].map(m => m[1]);
    const collisions = names.filter((name,i) => names.indexOf(name) !== i);
    assert.deepEqual(collisions, [], wheel.name + " has conflicting shader locals");
    stock.set(wheel, wheel.material);
  }
  releaseLights();
  const setup = editWheels(initialWheels("timecar"), "front", {face: "#b95626", tread: "sport"});
  const undo = applyGarageRims(assembly, "timecar", "factory", "factory", body, setup);
  for (const rig of rigs) {
    const { carrier, spinner } = rig;
    const wheel = spinner.getObjectByName("Garage rim");
    const pose = carrier.position.toArray();
    assert.equal(wheel.material[0].color.getHexString(), pose[2] > 0 ? "b95626" : "dce2e6");
    assert.equal(wheel.parent.material.visible, false);
    const brake = carrier.getObjectByName(carrier.name.replace("WHEEL_", "CALIPER_"));
    applyBackendWheelPose(rig, pose, [0,0,0,1], .3, 0);
    carrier.updateMatrixWorld(true);
    const fixed = brake.matrixWorld.clone(), rolling = wheel.matrixWorld.clone();
    applyBackendWheelPose(rig, pose, [0,0,0,1], .3, 1.7);
    carrier.updateMatrixWorld(true);
    assert.ok(brake.matrixWorld.equals(fixed));
    assert.ok(!wheel.matrixWorld.equals(rolling));
  }
  undo();
  assert.equal(assembly.getObjectByName("Garage rim"), undefined);
  for (const [wheel, material] of stock) assert.equal(wheel.material, material);
  release();
  for (const wheel of stock.keys()) assert.equal(wheel.material, scene.getObjectByName(wheel.name).material);
});

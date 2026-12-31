import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ShaderLib } from "three";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { vehicleModelUrl } from "../src/vehicles/assetCatalog.ts";
import { cleanRoadMarks } from "../src/vehicles/tools/roadIdentity.ts";

test("R34 removes donor print without changing the instruments, tire geometry or player plate mount", async t => {
  const bytes = await readFile(new URL("../public" + vehicleModelUrl("skyline34"), import.meta.url));
  if (bytes.toString("ascii", 0, 4) !== "glTF" && process.env.REQUIRE_GARAGE_GLB !== "1") return t.skip("Hydrate R34");
  const { scene } = await loadVehicleGeometry(bytes);
  const car = scene.clone(true);
  const copy = new Map();
  car.traverse(mesh => { if (mesh.isMesh) copy.set(mesh, [mesh.material, mesh.geometry, mesh.visible]); });
  const release = cleanRoadMarks(car, "skyline34");
  const find = n => car.getObjectByName("Object_1373001_" + n);
  const programs = new Set();
  for (const n of [4, 9, 18]) {
    const { material, geometry } = find(n);
    const [original, source] = copy.get(find(n));
    assert.notEqual(material, original);
    assert.equal(material.map, original.map);
    assert.equal(material.roughnessMap, original.roughnessMap);
    assert.equal(geometry.attributes.uv, source.attributes.uv);
    assert.equal(geometry.index.count, source.index.count);
    const shader = { ...ShaderLib[material.isMeshPhysicalMaterial ? "physical" : "standard"] };
    material.onBeforeCompile(shader);
    assert.match(shader.fragmentShader, /fract\(vMapUv\)/);
    programs.add(material.customProgramCacheKey());
  }
  assert.equal(programs.size, 3);
  const plate = find(16);
  assert.equal(plate.material.map, null);
  assert.equal(plate.material.roughnessMap, null);
  assert.equal(plate.material.metalnessMap, null);
  assert.equal(plate.geometry, copy.get(plate)[1]);
  assert.equal(plate.visible, true);
  for (const name of ["Object_1373001", "Object_1290001", "Object_1264001", "Object_1367001", "Object_1316001"])
    assert.equal(car.getObjectByName(name).visible, false);
  let sidewalls = 0;
  for (const [mesh, [original, geometry]] of copy) {
    if (!/^TireRubber_/.test(original.name) && !(original.name === "brack" && geometry.index.count === 408)) continue;
    assert.equal(mesh.geometry, geometry);
    assert.equal(mesh.material.map, null);
    assert.equal(mesh.material.normalMap, null);
    sidewalls++;
  }
  assert.equal(sidewalls, 12);
  release();
  for (const [mesh, [material, geometry, visible]] of copy) {
    assert.equal(mesh.material, material);
    assert.equal(mesh.geometry, geometry);
    assert.equal(mesh.visible, visible);
  }
  // A changed atlas layout with the same material name and triangle count is unsafe.
  const changed = find(18).clone();
  changed.geometry = changed.geometry.clone();
  changed.geometry.attributes.uv.setX(99, 0);
  const undo = cleanRoadMarks(changed, "skyline34");
  assert.equal(changed.material, find(18).material);
  undo();
  changed.geometry.dispose();
});

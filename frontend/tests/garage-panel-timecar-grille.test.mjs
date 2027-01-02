import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { Group, Raycaster, ShaderLib, Vector3 } from "three";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { vehicleModelUrl } from "../src/vehicles/assetCatalog.ts";
import { fitAdventureSurfaces } from "../src/vehicles/tools/adventureSurfaces.ts";

async function loadTimecar(t) {
  const bytes = await readFile(new URL("../public" + vehicleModelUrl("timecar"), import.meta.url)).catch(error => {
    if (error.code !== "ENOENT") throw error;
  });
  if (bytes?.toString("ascii", 0, 4) !== "glTF") {
    if (process.env.REQUIRE_GARAGE_GLB === "1") assert.fail("Missing Timecar model");
    return t.skip("Install the Timecar GLB");
  }
  return (await loadVehicleGeometry(bytes)).scene;
}

test("Timecar front grille has five real louvers over the original panel and a stable perforated screen", async t => {
  const scene = await loadTimecar(t);
  if (!scene) return;
  const donor = scene.getObjectByName("Mesh046_2");
  const screen = scene.getObjectByName("Mesh046_6");
  const radiator = scene.getObjectByName("Mesh046_13");
  const trim = donor.clone(false), intake = screen.clone(false);
  const rig = new Group().add(trim, intake);
  const positions = donor.geometry.attributes.position.array.slice();
  const indices = donor.geometry.index.array.slice();
  const intakePositions = screen.geometry.attributes.position.array.slice();
  assert.equal(fitAdventureSurfaces("mini", rig), undefined);
  const release = fitAdventureSurfaces("timecar", rig);
  assert.ok(release);
  const backing = trim.getObjectByName("timecar-front-grille-backing");
  const louvers = trim.getObjectByName("timecar-front-grille-louvers");
  assert.ok(backing?.isMesh && louvers?.isMesh);
  assert.equal(trim.geometry, donor.geometry);
  assert.equal(intake.geometry, screen.geometry);
  assert.equal(fitAdventureSurfaces("timecar", rig), undefined);
  assert.equal(trim.children.length, 2);
  assert.equal(donor.children.length, 0);
  for (const part of [backing, louvers]) {
    part.geometry.computeBoundingBox();
    const { min, max } = part.geometry.boundingBox;
    assert.ok(min.x > -.335 && max.x < .335 && min.y >= -.124 && max.y <= -.010 + .000001);
    assert.ok(min.z >= 2.031 && max.z < 2.130);
    assert.ok(part.material.depthWrite && !part.material.transparent);
  }
  rig.updateMatrixWorld(true);
  const probe = (x, y, side = 0) => {
    const point = new Vector3(x, y, 2.12);
    const direction = new Vector3(side, 0, 1).normalize();
    const ray = new Raycaster(point.clone().addScaledVector(direction, 1), direction.negate());
    return ray.intersectObject(trim, true)[0];
  };
  // Every sample in the central surface must see the fitted cassette, not
  // the original uneven black surface (including its doubled triangles).
  for (let x = -.31; x <= .311; x += .031) {
    for (let y = -.015; y >= -.1201; y -= .005) {
      const hit = probe(x, y);
      assert.ok(hit && (hit.object === backing || hit.object === louvers), "uncovered panel " + x + "," + y);
    }
  }
  const centers = [-.025, -.047, -.069, -.091, -.113];
  for (const y of centers) {
    for (const x of [-.30, -.15, 0, .15, .30]) assert.equal(probe(x, y).object, louvers);
    for (const side of [-.5, .5]) assert.equal(probe(0, y, side).object, louvers);
  }
  for (let i = 1; i < centers.length; i++) {
    assert.equal(probe(0, (centers[i - 1] + centers[i]) / 2).object, backing, "recessed gap");
  }
  // Neither added part covers the separate lamp reflectors or bumper tubes.
  for (const x of [-.66, -.44, .44, .66]) {
    assert.notEqual(probe(x, -.068)?.object, louvers);
    assert.notEqual(probe(x, -.068)?.object, backing);
  }
  for (const y of [-.145, -.202, -.33]) {
    assert.notEqual(probe(0, y)?.object, louvers);
    assert.notEqual(probe(0, y)?.object, backing);
  }
  const material = intake.material;
  assert.equal(material.map, screen.material.map);
  assert.equal(material.normalMap, null);
  assert.ok(screen.material.normalMap);
  assert.ok(material.alphaTest > 0 && material.alphaToCoverage && material.depthWrite);
  const shader = { ...ShaderLib.physical, uniforms: {} };
  material.onBeforeCompile(shader);
  assert.match(shader.vertexShader, /timecarIntakePoint = position.xy/);
  assert.match(shader.fragmentShader, /tcIntakeHole\*\(1\.-tcIntakeFade\)/);
  assert.doesNotMatch(shader.fragmentShader, /#include <map_fragment>/);
  assert.match(shader.fragmentShader, /#include <alphatest_fragment>/);
  assert.match(material.customProgramCacheKey(), /timecar-front-intake/);
  const lampShader = { ...ShaderLib.physical, uniforms: {} };
  trim.material.onBeforeCompile(lampShader);
  assert.match(lampShader.fragmentShader, /tcHead/);
  assert.equal(lampShader.fragmentShader.match(/#include <lights_physical_fragment>/g)?.length, 1);
  assert.equal(radiator.material.visible, true);
  assert.deepEqual(donor.geometry.index.array, indices);
  assert.deepEqual(donor.geometry.attributes.position.array, positions);
  assert.deepEqual(screen.geometry.attributes.position.array, intakePositions);
  let disposed = 0;
  for (const p of [backing, louvers]) {
    p.geometry.addEventListener("dispose", () => disposed++);
    p.material.addEventListener("dispose", () => disposed++);
  }
  release();
  release();
  assert.equal(disposed, 4);
  assert.equal(trim.children.length, 0);
  assert.equal(trim.material, donor.material);
  assert.equal(intake.material, screen.material);
  const refitted = fitAdventureSurfaces("timecar", rig);
  assert.ok(refitted && trim.children.length === 2);
  refitted();
  const lookalike = donor.clone(false);
  lookalike.geometry = donor.geometry.clone();
  lookalike.geometry.attributes.position.setZ(8476, 2.08);
  const undo = fitAdventureSurfaces("timecar", lookalike);
  assert.equal(lookalike.getObjectByName("timecar-front-grille-louvers"), undefined);
  undo();
  lookalike.geometry.dispose();
});

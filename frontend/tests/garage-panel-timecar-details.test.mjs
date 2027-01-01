import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { BufferAttribute, BufferGeometry, Mesh, MeshStandardMaterial, Texture, Vector3 } from "three";
import { createServer } from "vite";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { vehicleModelUrl } from "../src/vehicles/assetCatalog.ts";
import { fitAdventureSurfaces } from "../src/vehicles/tools/adventureSurfaces.ts";
import { prepareVehicleVisual } from "../src/vehicles/tools/vehicleMaterials.ts";

test("Timecar net removal rejects lookalikes and leaves a second car's material intact", () => {
  const original = new MeshStandardMaterial({ map: new Texture(), alphaTest: .28 });
  original.name = "Time:BTTF_TimeMachine1_1985GrilleAlpha7A_Material1";
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(227 * 3), 3));
  const mesh = new Mesh(geometry, original);
  mesh.name = "Mesh046_7";
  geometry.setIndex(new Array(504).fill(0));
  assert.equal(fitAdventureSurfaces("timecar", mesh), undefined);
  geometry.setIndex(new Array(507).fill(0));
  assert.equal(fitAdventureSurfaces("mini", mesh), undefined);
  const other = mesh.clone();
  const release = fitAdventureSurfaces("timecar", mesh);
  assert.equal(mesh.material.visible, false);
  assert.equal(other.material.visible, true);
  assert.equal(fitAdventureSurfaces("timecar", mesh), undefined);
  let disposed = 0;
  mesh.material.addEventListener("dispose", () => disposed++);
  release();
  release();
  assert.equal(disposed, 1);
  assert.equal(mesh.material, original);
  assert.equal(mesh.material.map, other.material.map);
});

test("Timecar keeps its intake, conduits and console visible through steering and gullwing splits", async t => {
  const bytes = await readFile(new URL("../public" + vehicleModelUrl("timecar"), import.meta.url)).catch(error => {
    if (error.code !== "ENOENT") throw error;
  });
  if (bytes?.toString("ascii", 0, 4) !== "glTF") {
    if (process.env.REQUIRE_GARAGE_GLB === "1") assert.fail("Missing Timecar model");
    return t.skip("Install the Timecar GLB");
  }
  const { scene } = await loadVehicleGeometry(bytes);
  const visual = prepareVehicleVisual(scene, "timecar");
  t.after(() => visual.dispose());
  const slot = id => visual.root.getObjectByName("Mesh046_" + id);
  const overlays = [7, 8, 26, 27];
  for (const id of [3, 4, 5, 6, 14, 15, 16, 20, 25, ...overlays]) {
    const donor = scene.getObjectByName(slot(id).name);
    assert.equal(slot(id).geometry, donor.geometry);
    assert.equal(slot(id).material.map, donor.material.map);
    assert.equal(slot(id).material.visible, !overlays.includes(id));
    assert.equal(donor.material.visible, true);
  }
  const readouts = visual.root.getObjectByName("timecar-readouts");
  assert.equal(readouts.geometry.attributes.position.count, 17*6);
  assert.equal(readouts.material.map, slot(26).material.map);
  assert.ok(readouts.material.visible && !readouts.material.toneMapped);
  assert.ok(slot(6).material.alphaTest > 0);
  assert.ok(slot(25).material.polygonOffset && slot(25).material.polygonOffsetUnits < 0);
  assert.ok(slot(15).material.roughness > slot(3).material.roughness);
  const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error" });
  t.after(() => server.close());
  const load = name => server.ssrLoadModule("/src/game/preview/" + name + ".ts");
  const { splitGarageSteering } = await load("splitGarageSteering");
  const { splitTimecarDriverDoor } = await load("timecarDriverDoor");
  const { advanceVehiclePartRig } = await load("vehiclePartRig");
  const releaseSteering = splitGarageSteering(visual.root, "timecar");
  const door = splitTimecarDriverDoor(visual.root);
  const { hinge } = door;
  const steering = visual.root.getObjectByName("garage-steering-wheel");
  const visible = group => group.children.filter(c => c.isMesh && c.material.visible);
  assert.deepEqual(visible(steering).map(m => m.material.name), [slot(15).material.name]);
  assert.equal(visible(hinge.pivot).length, 9);
  for (const part of [steering, hinge.pivot]) {
    for (const mesh of part.children.filter(c => c.isMesh)) {
      assert.equal(mesh.material.visible, !mesh.material.name.startsWith("map2:"));
    }
  }
  const closed = hinge.handle.getWorldPosition(new Vector3());
  advanceVehiclePartRig([hinge], { "door-left": true }, 2);
  assert.ok(hinge.handle.getWorldPosition(new Vector3()).y > closed.y + .9);
  advanceVehiclePartRig([hinge], { "door-left": false }, 2);
  assert.ok(hinge.handle.getWorldPosition(new Vector3()).distanceTo(closed) < 1e-6);
  door.dispose();
  releaseSteering();
  for (const id of [14, 15, 16, 20, 26, 27]) {
    assert.equal(slot(id).geometry, scene.getObjectByName(slot(id).name).geometry);
  }
});

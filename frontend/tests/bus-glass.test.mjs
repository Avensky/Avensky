import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { BufferGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial,
  Raycaster, ShaderLib, Texture, Vector3 } from "three";
import { createServer } from "vite";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { prepareGaragePointLights } from "../src/game/preview/garagePointLights.ts";
import { projectShowroomModel } from "../src/game/preview/showroomProjection.ts";
import { applyWindowTone, DEFAULT_WINDOW_TONE, WINDOW_TONES } from "../src/game/preview/windowTones.ts";
import { busDriverSpot, busSpot, practiceSpots, standingSpots } from "../src/vehicles/bus/busLayout.ts";
import { stagingTestVehicles } from "../src/vehicles/stagingTestVehicles.ts";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";

const bus = stagingTestVehicles.find(v => v.id === "stage-city-bus");
const name = "CityBus01_CityBus01Glass_0";

function fixture() {
  // Only three landmarks from the measured staging draw. No asset data needed.
  const positions = new Float32BufferAttribute(new Float32Array(214 * 3), 3);
  positions.setX(0, -119.96024).setY(120, -502.76422).setX(213, 136.77682);
  const geometry = new BufferGeometry().setAttribute("position", positions);
  geometry.setIndex(Array(498).fill(0));
  const original = new MeshStandardMaterial({ name: "CityBus01Glass", map: new Texture(),
    alphaTest: .5, metalness: .887, side: DoubleSide });
  const pane = Object.assign(new Mesh(geometry, original), { name });
  const light = Object.assign(pane.clone(), { name: "Indicator" });
  const body = new Mesh(geometry, new MeshStandardMaterial({ name: "CityBus01" }));
  const root = new Group().add(pane, light, body);
  return { root, pane, original, light, body };
}

function shaderFor(material) {
  const shader = { ...ShaderLib.physical, uniforms: {} };
  material.onBeforeCompile(shader);
  return shader.fragmentShader;
}

test("the moving City bus keeps its exterior tint and clears the near pane without editing shared assets", () => {
  const { root, pane, original, light, body } = fixture();
  const remote = root.clone(true), geometry = pane.geometry, paint = body.material;
  const release = prepareTrialSurfaces(bus.id, root, new Group());
  const releaseRemote = prepareTrialSurfaces(bus.id, remote, new Group());
  const local = pane.material, other = remote.getObjectByName(name).material;
  assert.notEqual(local, original);
  assert.notEqual(local, other);
  assert.equal(pane.geometry, geometry);
  assert.equal(light.material, original);
  assert.equal(body.material, paint);
  assert.ok(local.userData.cabinWindow && local.transparent && local.forceSinglePass);
  assert.equal(local.side, DoubleSide);
  assert.ok(!local.depthWrite && local.depthTest && !local.transmission);
  assert.equal(local.alphaTest, 0);
  assert.equal(local.metalness, 0);
  assert.equal(local.map, null);
  assert.equal(local.opacity, WINDOW_TONES[DEFAULT_WINDOW_TONE].opacity);
  assert.match(shaderFor(local), /mix\(nearTint, diffuseColor\.a, smoothstep\(3\.0, 10\.0, length\(vViewPosition\)/);
  applyWindowTone([local], "dark-smoke");
  assert.equal(local.opacity, WINDOW_TONES["dark-smoke"].opacity);
  assert.equal(other.opacity, WINDOW_TONES[DEFAULT_WINDOW_TONE].opacity);
  assert.ok(!original.transparent && original.map && original.alphaTest === .5);
  let disposed = 0;
  for (const item of [original, original.map, geometry, local, other])
    item.addEventListener("dispose", () => disposed++);
  release(); release();
  assert.equal(disposed, 1);
  assert.equal(pane.material, original);
  releaseRemote();
  assert.equal(disposed, 2);
});

test("unknown exports, shared draws and other vehicle IDs keep their masked materials", () => {
  for (const change of [
    pane => pane.geometry.attributes.position.setY(120, 0),
    pane => pane.geometry.setIndex([1, 2, 3]),
    pane => pane.geometry.addGroup(0, 498, 0),
    pane => { pane.material.emissiveMap = new Texture(); },
    pane => { pane.material = [pane.material, pane.material]; },
    () => "stage-van",
  ]) {
    const { root, pane } = fixture();
    const id = change(pane), material = pane.material;
    const release = prepareTrialSurfaces(typeof id === "string" ? id : bus.id, root);
    assert.equal(pane.material, material);
    release();
  }
});

test("garage wheel, light and projection passes preserve the same close-up glass shader", async t => {
  const vite = await createServer({ configFile: false, appType: "custom", logLevel: "error",
    optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false } });
  t.after(() => vite.close());
  const { garageAlloy } = await vite.ssrLoadModule("/src/game/preview/garageAlloy.ts");
  const { root, pane, body } = fixture();
  const reset = prepareTrialSurfaces(bus.id, root);
  const driveShader = shaderFor(pane.material);
  const resetAlloy = garageAlloy(root, bus, { value: 1 });
  const resetLights = prepareGaragePointLights(root, "vehicle");
  const resetProjection = projectShowroomModel(root);
  const garageShader = shaderFor(pane.material);
  assert.match(garageShader, /nearTint/);
  assert.match(garageShader, /vehicleNormal/);
  assert.doesNotMatch(garageShader, /rimPoint|float rim =/);
  assert.match(shaderFor(body.material), /float rim =/);
  resetProjection(); resetLights(); resetAlloy();
  assert.equal(shaderFor(pane.material), driveShader);
  reset();
});

test("installed City bus has a clear pane on both sides at each rider's eye height", async t => {
  const bytes = await readFile(new URL("../public" + bus.url, import.meta.url)).catch(error => {
    if (error.code !== "ENOENT") throw error;
  });
  if (!bytes) return t.skip("Private City bus GLB is not hydrated");
  const { scene } = await loadVehicleGeometry(bytes);
  scene.updateMatrixWorld(true);
  const reset = prepareTrialSurfaces(bus.id, scene);
  t.after(reset);
  const pane = scene.getObjectByName(name);
  assert.ok(pane?.material.userData.cabinWindow && pane.material.transparent);
  const seats = standingSpots.map((_, index) => busSpot(index, false));
  for (const spot of [busDriverSpot, ...seats, ...standingSpots, ...practiceSpots]) {
    for (const side of [-1, 1]) {
      const ray = new Raycaster(new Vector3(...spot.eye), new Vector3(side, 0, 0));
      const hits = ray.intersectObject(scene, true);
      assert.equal(hits.length, 1, `Unexpected obstruction or gap from ${spot.eye} on side ${side}`);
      assert.equal(hits[0].object, pane);
    }
  }
});

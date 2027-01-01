import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial, ShaderLib } from "three";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { editWheels, initialWheels } from "../src/game/heroes/wheelStudio.ts";
import { applyGarageRims } from "../src/vehicles/cosmetics/garageRims.ts";
import { vehicleModelUrl } from "../src/vehicles/assetCatalog.ts";
import { fitCharger70Surfaces } from "../src/vehicles/tools/charger70Surfaces.ts";
import { sharedFleetRoughness } from "../src/vehicles/tools/fleetMaterialLibrary.ts";
import { extractWheelAssembly } from "../src/vehicles/tools/vehicleVisualRig.ts";
import { lensGeometry, lensProfiles } from "../src/vehicles/tools/roadLensData.ts";

test("Charger lenses opt in only on a matching export and restore instance materials", () => {
  const root = new Group(), geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(579*3), 3));
  geometry.setIndex(new BufferAttribute(new Uint16Array(615), 1));
  const source = new MeshStandardMaterial({name: "GlassRed", vertexColors: true});
  const lens = new Mesh(geometry, source);
  lens.name = "Interior_Geo_lodA003_4";
  root.add(lens);
  const other = lens.clone();
  other.geometry = geometry.clone().setIndex([0, 1, 2]);
  root.add(other);
  assert.equal(fitCharger70Surfaces("charger", root), undefined);
  const release = fitCharger70Surfaces("charger70", root);
  assert.equal(other.material, source);
  assert.equal(source.vertexColors, true);
  assert.equal(lens.material.vertexColors, false);
  assert.equal(lens.material.transparent, true);
  assert.equal(lens.material.depthWrite, false);
  const shader = {...ShaderLib.standard};
  lens.material.onBeforeCompile(shader);
  assert.match(shader.vertexShader, /chargerPoint = position/);
  assert.match(shader.fragmentShader, /vec2 stripe/);
  let disposed = 0;
  lens.material.addEventListener("dispose", () => disposed++);
  release();
  release();
  assert.equal(disposed, 1);
  assert.equal(lens.material, source);
});

test("Charger retains stock wheel geometry and all measured inserts on the extracted driving rig", async t => {
  const bytes = await readFile(new URL("../public" + vehicleModelUrl("charger70"), import.meta.url));
  if (bytes.toString("ascii", 0, 4) !== "glTF") {
    if (process.env.REQUIRE_GARAGE_GLB === "1") assert.fail("Missing Charger model");
    return t.skip("Install the Charger GLB");
  }
  const { scene } = await loadVehicleGeometry(bytes);
  const road = scene.clone(true);
  const rigs = ["FL", "FR", "RL", "RR"].map(c => extractWheelAssembly(road, {
    model: "charger70", corner: c.toLowerCase(), rootNames: ["WHEEL_" + c],
    isFixedPart: part => part.name === "CALIPER_" + c,
  }));
  const carriers = rigs.map(rig => rig.carrier);
  const release = fitCharger70Surfaces("charger70", road, carriers);
  const changed = [];
  const roles = {};
  for (const group of [road, ...carriers]) group.traverse(m => {
    if (!m.isMesh) return;
    const original = scene.getObjectByName(m.name);
    assert.equal(m.geometry, original.geometry);
    assert.equal(m.material.name, original.material.name);
    if (m.material === original.material) return;
    changed.push(m);
    const role = m.material.userData.chargerFinish;
    roles[role] = (roles[role] ?? 0) + 1;
    if (role === "front" || role === "rear") {
      assert.ok(original.material.map && original.material.normalMap);
      assert.equal(m.material.map, null);
      assert.equal(m.material.normalMap, null);
      assert.equal(m.material.roughnessMap, sharedFleetRoughness("rubber-micrograin"));
      assert.equal(role, m.parent.name.startsWith("SPIN_F") ? "front" : "rear");
    }
    if (role === "reflector") assert.equal(m.material.map, original.material.map);
    if (role === "backing") assert.equal(m.material.map, null);
  });
  assert.deepEqual(roles, {front: 2, rear: 2, rim: 4, caliper: 8, reflector: 1, lens: 2, backing: 2});
  for (const { carrier, spinner, axleAxis } of rigs) {
    const outward = axleAxis.clone().multiplyScalar(Math.sign(carrier.position.x));
    const rolling = spinner.getObjectsByProperty("isMesh", true);
    assert.equal(rolling.length, 2);
    for (const { material } of rolling) {
      const shader = { ...ShaderLib.standard, uniforms: {} };
      material.onBeforeCompile(shader);
      const axis = shader.uniforms.chargerAxle.value;
      assert.ok(axis.clone().setZ(0).distanceTo(outward) < 1e-8);
      const rim = material.name === "rim";
      assert.equal(axis.z, rim && carrier.position.z < 0 ? .012 : 0);
      assert.equal((shader.fragmentShader.match(/float brushing=/g) ?? []).length, rim ? 1 : 0);
    }
  }
  const factory = new Map(changed.map(mesh => [mesh, mesh.material]));
  const assembly = new Group().add(road, ...carriers);
  const setup = editWheels(initialWheels("charger70"), "rear", { face: "#ab4600", tread: "sport" });
  const restore = applyGarageRims(assembly, "charger70", "factory", "factory", road, setup);
  for (const { carrier, spinner } of rigs) {
    const custom = spinner.getObjectByName("Garage rim");
    assert.equal(custom.material[0].color.getHexString(), carrier.position.z < 0 ? "ab4600" : "dce2e6");
    assert.equal(custom.parent.material.visible, false);
  }
  restore();
  assert.equal(assembly.getObjectByName("Garage rim"), undefined);
  for (const [mesh, material] of factory) assert.equal(mesh.material, material);
  release();
  for (const m of changed) assert.equal(m.material, scene.getObjectByName(m.name).material);
});

test("Charger circuit selects the four sealed beams, red strips and independent left/right signals", () => {
  const g = lensGeometry(lensProfiles.charger70), p = g.attributes.position, roles = g.attributes.lensRole;
  const regions = new Set();
  for (const i of g.index.array) {
    const role = roles.getX(i), x = p.getX(i), z = p.getZ(i);
    const side = x > 0 ? "L" : "R";
    if (role === 1 || role === 12) {
      assert.equal(role, Math.abs(x) > .60 ? 1 : 12);
      assert.ok(z > 2.39 && Math.abs(x) > .44 && Math.abs(x) < .76);
      regions.add(side + (Math.abs(x) > .60 ? "outer" : "inner"));
    }
    if (role === 4 || role === 8 || role === 9) {
      assert.ok(z < -2.42 && p.getY(i) > .09 && p.getY(i) < .14);
      regions.add(side + (role === 4 ? "tail" : "stopTurn"));
    }
    if (role === 6 || role === 7) {
      assert.ok(z > 2.04 && p.getY(i) < -.17);
      regions.add(side + "amber");
    }
    if (role >= 6 && role <= 9) assert.equal(side, role % 2 ? "R" : "L");
  }
  assert.deepEqual(regions, new Set(["L", "R"].flatMap(side =>
    ["inner", "outer", "tail", "stopTurn", "amber"].map(region => side + region))));
  g.dispose();
});

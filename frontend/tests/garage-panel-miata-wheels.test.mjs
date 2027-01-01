import assert from "node:assert/strict";
import test from "node:test";
import { BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial, Vector3 } from "three";
import { normalizedWheels } from "../src/vehicles/tools/normalizedWheels.ts";
import { miataHubHeight, miataWheels, prepareMiataWheels } from "../src/vehicles/tools/miataWheels.ts";
import { normalizedRoad } from "../src/vehicles/stagingTestVehicles.ts";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";
import { sharedFleetRoughness } from "../src/vehicles/tools/fleetMaterialLibrary.ts";

// Model the four measured assemblies without any donor buffers or images.
// The shifter intentionally shares its alloy material with the rims.
function fixture() {
  const root = new Group(), materials = new Map();
  function draw(name, slot, count, indices, x, y, z, tilt) {
    if (!materials.has(slot)) materials.set(slot, new MeshStandardMaterial({ name: slot }));
    const geometry = new BufferGeometry(), p = new BufferAttribute(new Float32Array(count * 3), 3);
    p.setXYZ(0, 0, -.18, 0);
    p.setXYZ(1, 0, .18, 0);
    geometry.setAttribute("position", p);
    geometry.setAttribute("uv", new BufferAttribute(new Float32Array(count * 2), 2));
    geometry.setIndex(new BufferAttribute(new Uint16Array(indices), 1));
    const part = new Mesh(geometry, materials.get(slot));
    part.name = name;
    part.position.set(x, y, z);
    part.rotation.z = tilt;
    root.add(part);
    return part;
  }
  for (const [code, rim, x, z] of [["002","002",-.6883,1.13], ["003","",.6833,1.13],
    ["004","003",-.7183,-1.13], ["001","001",.7233,-1.13]]) {
    const side = Math.sign(x);
    draw("Object_4" + code + "_Scene_-_Root002_0", "Scene_-_Root.002", 6491, 37311, x, .2998, z, side * .08727);
    draw("RLA_miata_wheel" + rim + "_RRpbrAluminumSemiPolish_0", "RRpbrAluminumSemiPolish",
      5928, 14820, x, .2998, z, side * .08727);
    for (const [part, vertices, indices] of [["brake",595,840],["misc",462,840],["misc_chrome",1913,3630],
      ["caliper",3342,10416],["badging",6,6]]) {
      draw("amdb11_brakedisc_FR" + code + "_amdb11_" + part + "002_0", "amdb11_" + part + ".002",
        vertices, indices, x - side * .155, .287, z - (part === "caliper" ? .15 : 0), side * .05196);
    }
  }
  const shifter = draw("Shift", "RRpbrAluminumSemiPolish", 3, 3, 0, .52, 0, 0);
  root.updateMatrixWorld(true);
  return { root, shifter };
}

test("Miata rejects an incomplete corner before moving or refinishing any wheel", () => {
  const { root } = fixture(), steering = new Group(), original = root.children.slice();
  root.children.at(-2).geometry.setIndex([0,1,2]);
  assert.equal(miataWheels(root, steering), undefined);
  assert.equal(prepareMiataWheels(root), undefined);
  assert.equal(steering.children.length, 0);
  assert.deepEqual(root.children, original);
  assert.ok(root.children.every(part => part.visible && part.matrixAutoUpdate));
});

for (const id of ["review-miata-mx5-base", "review-miata-mx5-mx5"]) {
  test(id + " keeps all four cambered axles stable at speed, with brakes attached through steering", () => {
    const { root, shifter } = fixture(), steering = new Group();
    const saved = root.children.map(mesh => ({ mesh, matrix: mesh.matrix.clone(), material: mesh.material }));
    const garage = prepareTrialSurfaces(id, root);
    root.updateMatrixWorld(true);
    const parked = new Map(saved.map(({ mesh }) => [mesh, mesh.matrixWorld.clone()]));
    garage();
    for (const { mesh, matrix, material } of saved) {
      assert.ok(mesh.visible && mesh.matrixAutoUpdate && mesh.matrix.equals(matrix));
      assert.equal(mesh.material, material);
    }
    const wheels = normalizedWheels(root, normalizedRoad.find(row => row.id === id), steering);
    assert.equal(wheels.length, 4);
    const cleanup = prepareTrialSurfaces(id, root, steering);
    steering.updateMatrixWorld(true);
    for (const { pivot, spin, definition } of wheels) {
      const [tire, rim] = spin.children;
      const caliper = spin.parent.children.find(m => m.name.includes("caliper"));
      const badge = spin.parent.children.find(m => m.name.includes("badging"));
      assert.equal(spin.children.length, 4);
      assert.ok(!badge.visible);
      assert.equal(tire.material.roughnessMap, sharedFleetRoughness("rubber-micrograin"));
      assert.equal(rim.material.roughnessMap, sharedFleetRoughness("brushed-alloy"));
      assert.notEqual(rim.material, shifter.material);
      assert.equal(shifter.material.roughnessMap, null);
      for (const mesh of [...spin.children, caliper]) {
        assert.ok(mesh.matrixWorld.elements.every((v, i) => Math.abs(v - parked.get(mesh).elements[i]) < 1e-6));
      }
      const yaw = definition.steers ? .6 : 0;
      pivot.rotation.y = yaw;
      pivot.position.y = miataHubHeight(definition.center[1], -.31, -.34, yaw);
      steering.updateMatrixWorld(true);
      const axis = new Vector3(1, 0, 0).transformDirection(tire.matrixWorld);
      const clamp = caliper.matrixWorld.clone();
      for (let n = 0; n <= 12; n++) {
        spin.rotation.x = Math.PI * n / 6;
        steering.updateMatrixWorld(true);
        for (const part of spin.children) {
          const direction = new Vector3(1, 0, 0).transformDirection(part.matrixWorld);
          assert.ok(Math.abs(direction.dot(axis)) > .999999);
        }
        assert.ok(caliper.matrixWorld.equals(clamp));
      }
    }
    cleanup();
    for (const { mesh, material } of saved) {
      assert.ok(mesh.visible);
      assert.equal(mesh.material, material);
    }
  });
}

test("MX-5 follows only sampled travel and leaves extra shoulder clearance at lock", () => {
  assert.equal(miataHubHeight(.294, -.34, -.34, .5), .294);
  assert.ok(miataHubHeight(.294, -.31, -.34, .6) < miataHubHeight(.294, -.31, -.34, 0));
  assert.equal(miataHubHeight(.294, -.55, -.34, .3), .294 - .08);
  assert.equal(miataHubHeight(.294, NaN, -.34, 0), .294);
});

import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { statSync } from "node:fs";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import draco from "draco3dgltf";
import { Box3, BufferAttribute, BufferGeometry, Group, Mesh, Quaternion, Vector3 } from "three";
import { prepareBrzGarageWheels } from "../src/vehicles/tools/brzWheelRig.ts";
import { prepareWorkshopHubs, workshopWheelFit } from "../src/vehicles/tools/workshopHubs.ts";
import { applyGarageRims } from "../src/vehicles/cosmetics/garageRims.ts";

const path = new URL("../public/models/vehicles/land/sports-cars/brz/model.glb", import.meta.url);

// Rebuild only the four actual wheel groups. NodeIO avoids decoding the rest
// of the vehicle's materials or requiring an image loader in the test process.
async function wheelGroups() {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    "draco3d.decoder": await draco.createDecoderModule(),
  });
  const model = await io.read(fileURLToPath(path)), root = new Group();
  for (const node of model.getRoot().listNodes().filter(n => /^WHEEL_[FR][LR]$/.test(n.getName()))) {
    const group = new Group();
    group.name = node.getName();
    group.matrix.fromArray(node.getWorldMatrix()).decompose(group.position, group.quaternion, group.scale);
    root.add(group);
    for (const source of node.getMesh().listPrimitives()) {
      const geometry = new BufferGeometry();
      geometry.setAttribute("position", new BufferAttribute(source.getAttribute("POSITION").getArray(), 3));
      geometry.setIndex(new BufferAttribute(source.getIndices().getArray(), 1));
      const mesh = new Mesh(geometry);
      mesh.material.name = source.getMaterial().getName();
      group.add(mesh);
    }
  }
  return root;
}

test("FR-S keeps each cambered wheel, brake disc and optional rim concentric through steering and reverse", async t => {
  if (statSync(path).size < 300) return t.skip("Fetch the BRZ Git LFS model.");
  const root = await wheelGroups(), workshop = root.clone(true);
  root.updateMatrixWorld(true);
  const imported = root.children.map(node => [node, node.matrixWorld.clone()]);
  const rig = prepareBrzGarageWheels(root);
  prepareWorkshopHubs(workshop, "brz");
  prepareWorkshopHubs(workshop, "brz");
  assert.equal(workshop.children.length, 4);
  for (const wheel of rig.wheels) {
    const tag = wheel.corner.toUpperCase(), hub = workshop.getObjectByName("WHEEL_" + tag);
    const spinner = hub.getObjectByName("SPIN_" + tag);
    const fit = workshopWheelFit(hub);
    assert.ok(fit.axle.distanceTo(wheel.axle) < 1e-8);
    assert.ok(Math.abs(fit.radius - wheel.radius) < 1e-8);
    assert.ok(hub.position.distanceTo(wheel.carrier.position) < 1e-8);
    const source = spinner.children[0];
    assert.equal(source.name, "WHEEL_" + tag + "_SOURCE");
    const before = source.getWorldPosition(new Vector3());
    spinner.quaternion.setFromAxisAngle(fit.axle, Math.PI);
    assert.ok(before.distanceTo(source.getWorldPosition(new Vector3())) > .04,
      "the off-center GLB origin must orbit the real axle, not the other way around");
  }
  root.updateMatrixWorld(true);
  assert.equal(rig.wheels.length, 4);
  for (const [node, matrix] of imported) {
    assert.ok(matrix.elements.every((v, i) => Math.abs(node.matrixWorld.elements[i] - v) < 1e-7), node.name);
  }

  // Measure peak-to-peak hub-cap runout independently of the pivot fit.
  // The uncorrected tilted tire AABB gave 1.38–1.46 mm on the shipping GLB.
  for (const { spin, carrier, axle } of rig.wheels) {
    const logo = spin.children[0].children.find(mesh => mesh.material.name.endsWith("_logo"));
    const center = new Box3().setFromObject(logo, true).getCenter(new Vector3());
    assert.ok(center.sub(carrier.position).cross(axle).length() * 2 < .0004, "center cap exceeds 0.4 mm runout");
  }
  const release = applyGarageRims(root, "brz", "turbine");
  try {
    for (const wheel of rig.wheels) {
      const { carrier, spin, radius, axle } = wheel;
      const face = spin.getObjectByName("Garage rim");
      assert.ok(face);
      assert.ok(Math.abs(radius - .326) < .0001);
      const original = spin.children[0];
      assert.equal(original.children.length, wheel.front ? 7 : 6);
      const rotor = original.children.find(mesh => mesh.material.name.endsWith("_EXT_Disc"));
      const pivot = rotor.worldToLocal(carrier.position.clone());
      for (const steering of [-.48, 0, .48]) {
        carrier.rotation.y = wheel.front ? steering : 0;
        const axis = axle.clone().applyQuaternion(carrier.quaternion);
        for (const angle of [0, .63, Math.PI / 2, Math.PI, Math.PI * 1.7, -2.4]) {
          spin.quaternion.setFromAxisAngle(axle, angle);
          assert.ok(rotor.localToWorld(pivot.clone()).distanceTo(carrier.position) < 1e-7);
          assert.ok(face.getWorldPosition(new Vector3()).sub(carrier.position).cross(axis).length() < 1e-7);
          const normal = new Vector3(0, 0, 1).applyQuaternion(face.getWorldQuaternion(new Quaternion()));
          assert.ok(normal.dot(axis) * Math.sign(carrier.position.x) > .999999);
        }
      }
    }
    rig.setTravel(0);
    const start = { x: -3, z: .8, yaw: 0 };
    rig.follow(start, false);
    rig.follow({ ...start, z: .95 }, true);
    for (const { spin, radius, axle } of rig.wheels)
      assert.ok(spin.quaternion.angleTo(new Quaternion().setFromAxisAngle(axle, .15 / radius)) < 1e-6);
    rig.follow(start, true);
    for (const { spin } of rig.wheels) assert.ok(spin.quaternion.angleTo(new Quaternion()) < 1e-6);
    rig.follow({ ...start, z: .95, yaw: .02 }, true);
    for (const { carrier, front } of rig.wheels) assert.equal(carrier.rotation.y > .2, front);
    const [fl, fr, rl, rr] = rig.wheels;
    assert.ok(fl.angle < fr.angle && rl.angle < rr.angle, "outer tires cover more ground");
    rig.follow(start, false);
    for (const { spin } of rig.wheels) assert.ok(spin.quaternion.angleTo(new Quaternion()) < 1e-6);
  } finally {
    release();
  }
});

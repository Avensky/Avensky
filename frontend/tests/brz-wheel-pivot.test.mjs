import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { statSync } from "node:fs";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import draco from "draco3dgltf";
import { Box3, BufferAttribute, BufferGeometry, Group, Mesh, Matrix4, Quaternion, Vector3 } from "three";
import { prepareBrzGarageWheels, extractBrzWheels, seatBrzContact } from "../src/vehicles/tools/brzWheelRig.ts";
import { prepareWorkshopHubs, workshopWheelFit } from "../src/vehicles/tools/workshopHubs.ts";
import { fitMovingHub, seatFactoryHub } from "../src/vehicles/tools/factoryWheelFit.ts";
import { measureVisualReference, solveVisualAlignment } from "../src/vehicles/tools/visualAlignment.ts";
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

function tireWidth(node, axis, transform) {
  const tire = node.children.find(mesh => /tyre|tire/i.test(mesh.material.name));
  const position = tire.geometry.attributes.position, v = new Vector3();
  const matrix = transform.clone().multiply(tire.matrix);
  let min = Infinity, max = -Infinity;
  for (let i = 0; i < position.count; ++i) {
    const x = v.fromBufferAttribute(position, i).applyMatrix4(matrix).dot(axis);
    min = Math.min(min, x);
    max = Math.max(max, x);
  }
  return max - min;
}

test("FR-S keeps each cambered wheel, brake disc and optional rim concentric through steering and reverse", async t => {
  if (statSync(path).size < 300) return t.skip("Fetch the BRZ Git LFS model.");
  const root = await wheelGroups(), workshop = root.clone(true), live = root.clone(true);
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
    const source = spinner.getObjectByName("WHEEL_" + tag + "_SOURCE");
    assert.equal(source.name, "WHEEL_" + tag + "_SOURCE");
    const before = source.getWorldPosition(new Vector3());
    spinner.quaternion.setFromAxisAngle(fit.axle, Math.PI);
    assert.ok(before.distanceTo(source.getWorldPosition(new Vector3())) > .04,
      "the off-center GLB origin must orbit the real axle, not the other way around");
  }
  root.updateMatrixWorld(true);
  assert.equal(rig.wheels.length, 4);
  for (const [node, matrix] of imported) {
    // Undo only the calibrated dimensions and ride height in the tilted
    // axle frame. The complete imported transform must then be recovered.
    const { carrier, axle, radius } = rig.wheels.find(w => w.source === node);
    const original = tireWidth(node, axle, matrix);
    const current = tireWidth(node, axle, node.matrixWorld);
    assert.ok(Math.abs(current - .215) < .00001);
    const aspect = .326 / .3125;
    const center = carrier.position.clone();
    center.y += (.018 + .330 - .3125) * radius / .3125;
    const frame = new Quaternion().setFromUnitVectors(new Vector3(1, 0, 0), axle);
    const recovered = new Matrix4().compose(center, frame, new Vector3(original / current, aspect, aspect))
      .multiply(new Matrix4().makeRotationFromQuaternion(frame.invert()))
      .multiply(new Matrix4().makeTranslation(carrier.position.clone().negate()))
      .multiply(node.matrixWorld);
    assert.ok(matrix.elements.every((v, i) => Math.abs(recovered.elements[i] - v) < 1e-7), node.name);
  }

  // The live reference moves the body once. Snapshot corrections must then
  // keep the same visual center as the workshop throughout suspension travel.
  const active = extractBrzWheels(live, true);
  for (const wheel of active) seatFactoryHub("brz", wheel.corner, wheel.carrier.position);
  const body = new Group();
  const ref = measureVisualReference(body, live, active.map(w => w.carrier));
  const parked = measureVisualReference(root, root, rig.wheels.map(w => w.carrier));
  const alignment = solveVisualAlignment(ref, { nominal_wheel_center_y: -.330, wheel_radius: .330 });
  body.rotation.set(.21, -.45, .36);
  body.position.set(70, 9, -230);
  for (const { corner, radius, front } of active) {
    const sign = corner[1] === "l" ? 1 : -1;
    const x = sign * (front ? .800 : .842), z = front ? 1.313 : -1.299;
    for (const hydraulic of [true, false]) for (const travel of [-.065, 0, .055, .091]) {
      const y = -.330 + travel;
      const center = body.localToWorld(new Vector3(
        hydraulic ? x : sign * (front ? .84 : .89), y, hydraulic ? z : front ? 1.38 : -1.22,
      ));
      fitMovingHub("brz", corner, body, center);
      seatBrzContact(body, center, radius);
      body.worldToLocal(center);
      assert.ok(Math.abs(center.y - radius - (y - .330)) < 1e-7);
      center.y -= alignment.offset[1];
      assert.ok(center.distanceTo(new Vector3(x, parked.source[1] + travel, z)) < .00005);
    }
  }

  // Measure peak-to-peak hub-cap runout independently of the pivot fit.
  // The uncorrected tilted tire AABB gave 1.38-1.46 mm on the shipping GLB.
  for (const { source, carrier, axle } of rig.wheels) {
    const logo = source.children.find(mesh => mesh.material.name.endsWith("_logo"));
    const center = new Box3().setFromObject(logo, true).getCenter(new Vector3());
    assert.ok(center.sub(carrier.position).cross(axle).length() * 2 < .0004, "center cap exceeds 0.4 mm runout");
  }
  const release = applyGarageRims(root, "brz", "turbine");
  try {
    for (const wheel of rig.wheels) {
      const { carrier, spin, radius, axle } = wheel;
      const face = spin.getObjectByName("Garage rim");
      assert.ok(face);
      assert.ok(Math.abs(radius - .3125) < .0001);
      const original = wheel.source;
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

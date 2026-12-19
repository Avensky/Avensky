import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import definitions from "../../avenlab-server/src/assets/staging-test-vehicles.json" with { type: "json" };
import { Matrix4, PropertyBinding, Vector3 } from "three";
import { roadModels } from "../scripts/garage-parts.mjs";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { prepareVehicleVisual } from "../src/vehicles/tools/vehicleMaterials.ts";
import { prepareWorkshopHubs, workshopWheelFit } from "../src/vehicles/tools/workshopHubs.ts";
import { extractWheelAssembly, applyBackendWheelPose } from "../src/vehicles/tools/vehicleVisualRig.ts";
import { applyGarageRims, supportsGarageRims } from "../src/vehicles/cosmetics/garageRims.ts";
import { RIM_STYLES } from "../src/vehicles/cosmetics/garageStyles.ts";

// Independently measure the center of each side of the actual tire. Sample
// the furthest projected point in evenly spaced directions. The first Fourier
// component gives the center offset, cancelling symmetric tread detail.
// Opposite axial slopes expose camber errors even when the midpoint is exact.
function tireError(hub, spin, axis, wholeWheel = false) {
  const inverse = hub.matrixWorld.clone().invert();
  const points = [];
  spin.traverse(part => {
    if (!part.isMesh) return;
    assert.doesNotMatch(part.material.name, /call?iper|^cal_m$/i);
    if (!wholeWheel && !/tyre|tire|^wheel\.0$|Wheel1A/i.test(part.material.name)) return;
    // The Fortuner has a separate asymmetric raised sidewall decoration.
    if (part.material.name === "fortuner_tire_side") return;
    const transform = new Matrix4().multiplyMatrices(inverse, part.matrixWorld);
    const positions = part.geometry.getAttribute("position");
    for (let i = 0; i < positions.count; i++)
      points.push(new Vector3().fromBufferAttribute(positions, i).applyMatrix4(transform));
  });
  assert.ok(points.length > 0, "missing tire");
  const y = new Vector3(0, 1, 0).addScaledVector(axis, -axis.y).normalize();
  const z = new Vector3().crossVectors(axis, y);
  const samples = 96;
  // A single-piece truck wheel includes projecting hub hardware. Use a
  // shallower slope there to keep both samples on the rubber shoulder.
  const slopeLimit = wholeWheel ? .5 : 1;
  return Math.max(...[-slopeLimit, 0, slopeLimit].map(slope => {
    let dy = 0, dz = 0;
    for (let i = 0; i < samples; i++) {
      const angle = 2 * Math.PI * i / samples;
      const c = Math.cos(angle), s = Math.sin(angle);
      const normal = axis.clone().multiplyScalar(slope).addScaledVector(y, c).addScaledVector(z, s);
      let support = -Infinity;
      for (const p of points) support = Math.max(support, normal.dot(p));
      dy += support * c;
      dz += support * s;
    }
    return 2 * Math.hypot(dy, dz) / samples;
  }));
}

function checkRim({ hub, spin, axis, side }) {
  const rim = spin.getObjectByName("Garage rim");
  assert.ok(rim, "replacement must be mounted on the spinning part");
  const relative = hub.matrixWorld.clone().invert().multiply(rim.matrixWorld);
  const center = new Vector3().setFromMatrixPosition(relative);
  const normal = new Vector3(0, 0, 1).transformDirection(relative);
  assert.ok(center.cross(axis).length() < 1e-6, "rim orbits its hub");
  assert.ok(side * normal.dot(axis) > .99999999, "rim face tilted or reversed");
  const size = new Vector3().setFromMatrixScale(relative);
  assert.ok(Math.abs(Math.abs(size.x) - Math.abs(size.y)) < 1e-6, "elliptical rim");
  assert.ok(size.x > .1 && size.x < .43, "unexpected rim size");
}

for (const [model, url] of roadModels) test(model + " stock and replacement wheel axes", async t => {
  const bytes = await readFile(url);
  if (bytes.toString("ascii", 0, 4) !== "glTF") {
    if (process.env.REQUIRE_GARAGE_GLB === "1") assert.fail("Missing LFS model " + model);
    return t.skip("Install the original GLB for " + model);
  }
  const { scene } = await loadVehicleGeometry(bytes);
  const { root } = prepareVehicleVisual(scene, model);
  prepareWorkshopHubs(root, model);
  root.updateWorldMatrix(true, true);
  const wheels = ["FL", "FR", "RL", "RR"].map(corner => {
    const hub = root.getObjectByName("WHEEL_" + corner) ?? root.getObjectByName(corner + "_WHEEL")
      ?? root.getObjectByName("Wheel_" + corner);
    const spin = hub.getObjectByName("SPIN_" + corner) ?? hub.getObjectByName(corner + "_WHEEL_SPIN");
    assert.ok(spin, corner + " independent spinner");
    const axis = workshopWheelFit(hub)?.axle ?? new Vector3(1, 0, 0);
    const error = tireError(hub, spin, axis);
    assert.ok(error < .0005, corner + " tire offset " + (1000 * error).toFixed(4) + " mm");
    if (scene.getObjectByName("SPIN_" + corner)) {
      const live = extractWheelAssembly(scene, { model, corner: corner.toLowerCase(),
        rootNames: ["WHEEL_" + corner], isFixedPart: part => part.name === "CALIPER_" + corner });
      assert.ok(live.axleAxis.distanceTo(axis) < 1e-8);
      const fixed = live.carrier.getObjectByName("CALIPER_" + corner);
      applyBackendWheelPose(live, [5, 7, -10], [0, 0, 1, 0], .37, 0);
      live.carrier.updateMatrixWorld(true);
      const before = fixed?.matrixWorld.clone();
      applyBackendWheelPose(live, [5, 7, -10], [0, 0, 1, 0], .37, 2.1);
      live.carrier.updateMatrixWorld(true);
      if (fixed) assert.ok(fixed.matrixWorld.equals(before));
      assert.ok(tireError(live.carrier, live.spinner, live.axleAxis) < .0005, "moving axle " + corner);
    }
    return { hub, spin, axis, side: Math.sign(hub.position.x) };
  });
  if (!supportsGarageRims(model)) return;
  root.position.set(43, 12, -107);
  root.rotation.set(.18, 1.25, Math.PI);
  root.scale.setScalar(1.35);
  for (const { hub, spin, axis } of wheels) {
    hub.rotateY(.35);
    spin.quaternion.setFromAxisAngle(axis, .73);
  }
  for (const { id } of RIM_STYLES) {
    if (id === "factory") continue;
    const release = applyGarageRims(root, model, id);
    for (const angle of [0, Math.PI / 2, Math.PI, -1.2, 2 * Math.PI]) {
      for (const { spin, axis } of wheels) spin.quaternion.setFromAxisAngle(axis, angle);
      root.updateWorldMatrix(true, true);
      for (const wheel of wheels) checkRim(wheel);
    }
    release();
    assert.equal(root.getObjectByName("Garage rim"), undefined);
  }
});

const trialDir = process.env.AVENSKY_TRIAL_VEHICLES;
if (trialDir) for (const row of definitions) {
  const prefix = "/models/staging-evaluation/vehicles/";
  if (!row.wheels.length || !row.url.startsWith(prefix)) continue;
  test(row.id + " installed wheel centers", async () => {
    const file = join(trialDir, row.url.slice(prefix.length));
    const { scene } = await loadVehicleGeometry(await readFile(file));
    scene.updateMatrixWorld(true);
    for (const { name, left, center } of row.wheels) {
      const mesh = scene.getObjectByName(name) ?? scene.getObjectByName(PropertyBinding.sanitizeNodeName(name));
      assert.ok(mesh, name);
      assert.equal(left, center[0] < 0);
      const hub = { matrixWorld: new Matrix4().makeTranslation(...center) };
      assert.ok(tireError(hub, mesh, new Vector3(1, 0, 0), true) < .0005, name);
    }
  });
}

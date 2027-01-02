// Offline only. Run on the original private rig before baking its portrait:
// node frontend/scripts/garage-wheel-alignment.mjs original.glb aligned.glb
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { Quaternion, Vector3 } from "three";
import { parseGlb, packGlb } from "./derive-exact-glb-image.mjs";
import { loadVehicleGeometry } from "./load-vehicle-geometry.mjs";

// The first harmonic of the silhouette measures the center even on a tire
// with tread blocks. Opposing slopes sample the two shoulders separately.
export function tireProfile(points, axis, slope, samples = 96) {
  const y = new Vector3(0, 1, 0).addScaledVector(axis, -axis.y).normalize();
  const z = new Vector3().crossVectors(axis, y);
  let radius = 0, dy = 0, dz = 0;
  for (let i = 0; i < samples; i++) {
    const angle = 2 * Math.PI * i / samples;
    const c = Math.cos(angle), s = Math.sin(angle);
    const normal = axis.clone().multiplyScalar(slope).addScaledVector(y, c).addScaledVector(z, s);
    let support = -Infinity;
    for (const p of points) support = Math.max(support, normal.dot(p));
    radius += support;
    dy += support * c;
    dz += support * s;
  }
  return { radius: radius / samples, y: 2 * dy / samples, z: 2 * dz / samples };
}

// Single tires on neutral X-axis sockets. A rim cap can stick out farther
// than the tread, so don't center the assembly by its bounding box.
export function fitSingleWheel(points, height) {
  assert(points.length && height > 0, "Expected a mounted wheel above the ground");
  const axis = new Vector3(1, 0, 0);
  const rotation = new Quaternion();
  for (let step = 0; step < 12; step++) {
    const rotated = points.map(p => p.clone().applyQuaternion(rotation));
    const negative = tireProfile(rotated, axis, -.5, 192);
    const positive = tireProfile(rotated, axis, .5, 192);
    const mid = tireProfile(rotated, axis, 0, 192);
    const correction = new Vector3(0, negative.z - positive.z, positive.y - negative.y);
    const error = correction.length();
    if (error < 1e-7) {
      // At slopes ±1/2 the difference in support is the lateral offset.
      const center = new Vector3(positive.radius - negative.radius,
        (negative.y + mid.y + positive.y) / 3, (negative.z + mid.z + positive.z) / 3);
      const scale = height / mid.radius;
      assert(Math.abs(scale - 1) < .025 && center.length() < .03, "Unexpected wheel dimensions");
      return { rotation: rotation.toArray(), translation: center.multiplyScalar(-scale).toArray(),
        scale: [scale, scale, scale] };
    }
    // A small tilt shifts the two shoulder centers in opposite directions.
    // Take a bounded step and remeasure since the supporting vertices change.
    const angle = Math.min(.12, error / (.6 * mid.radius));
    rotation.premultiply(new Quaternion().setFromAxisAngle(correction.normalize(), angle)).normalize();
  }
  throw Error("Wheel shoulders did not converge");
}

export async function alignTatra(bytes) {
  assert.equal(createHash("sha256").update(bytes).digest("hex"),
    "5716ed64d77c1c3bc64098307955d7495bb92a7082c992a937e6bcbf63dd7100", "Expected original Tatra 815 rig");
  const { doc, bin } = parseGlb(bytes);
  const { scene } = await loadVehicleGeometry(bytes);
  for (const name of ["TatraFrontLeft", "TatraFrontRight"]) {
    const hub = scene.getObjectByName(name);
    assert.equal(hub.children.length, 3);
    const points = [];
    for (const part of hub.children) {
      const position = part.geometry.getAttribute("position");
      for (let i = 0; i < position.count; i++)
        points.push(new Vector3().fromBufferAttribute(position, i));
    }
    // Keep the registered hub and steering pivot fixed. All three child
    // meshes use the same local frame and must roll as one rigid wheel.
    const fit = fitSingleWheel(points, hub.position.y);
    const socket = doc.nodes.find(n => n.name === name);
    for (const index of socket.children) Object.assign(doc.nodes[index], fit);
  }
  doc.nodes.find(n => n.name === "Tatra815Credit").extras.changes += " Aligned and centered both front wheels.";
  return packGlb(doc, bin);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , source, output] = process.argv;
  assert(source && output, "Supply original and output GLB paths");
  await writeFile(output, await alignTatra(await readFile(source)), { flag: "wx", mode: 0o600 });
}

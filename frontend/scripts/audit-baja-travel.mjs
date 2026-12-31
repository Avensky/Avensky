// Run on a private host with the registered No. 27 derivative. No model data in Git.
import assert from "node:assert/strict";
import { Group, Vector3 } from "three";
import { MeshBVH } from "three-mesh-bvh";
import { stagingTestVehicle } from "../src/vehicles/stagingTestVehicles.ts";
import { normalizedWheels } from "../src/vehicles/tools/normalizedWheels.ts";
import { bajaHubHeight, fitBajaCoilovers, updateBajaSuspension } from "../src/vehicles/tools/bajaWheels.ts";
import { fitBajaPanels } from "../src/vehicles/tools/bajaPanels.ts";

const baja = stagingTestVehicle("review-tacoma-baja");
const point = node => node.getWorldPosition(new Vector3());
const tip = node => node.localToWorld(new Vector3(0, 1, 0));
const near = (a, b) => assert.ok(a.distanceTo(b) < 1e-7, "TT27 linkage separated");
const meshes = node => {
  const list = [];
  node.traverseVisible(m => { if (m.isMesh) list.push(m); });
  return list;
};
const trees = new WeakMap();
function tree({ geometry }) {
  if (!trees.has(geometry)) trees.set(geometry, new MeshBVH(geometry, { indirect: true }));
  return trees.get(geometry);
}
function bounds({ geometry, matrixWorld }) {
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  return geometry.boundingBox.clone().applyMatrix4(matrixWorld);
}

// Test the actual sidewall and tread triangles against the sprung shell,
// seals and moving suspension. Hubs and calipers intentionally mate with the rim.
function contacts(rubber, obstacles, report) {
  const hits = new Set();
  for (const tire of rubber) {
    const box = bounds(tire);
    for (const part of obstacles) {
      if (!box.intersectsBox(bounds(part))) continue;
      report.meshTests++;
      const transform = part.matrixWorld.clone().invert().multiply(tire.matrixWorld);
      if (tree(part).bvhcast(tree(tire), transform, {
        intersectsTriangles(a, b) {
          report.triangleTests++;
          return a.getArea() > 1e-10 && b.getArea() > 1e-10 && a.intersectsTriangle(b);
        },
      })) hits.add(tire.id + "/" + part.id);
    }
  }
  return hits;
}

function checkClearance(root, steering, { pivot, spin, definition }, tag, pose, report) {
  // The donor is scaled to 455 mm before adding the separate 470 mm
  // tread. Pick the full rubber mesh by radius, independent of material names.
  spin.updateWorldMatrix(true, true);
  const wheelFrame = spin.matrixWorld.clone().invert(), vertex = new Vector3();
  const sidewalls = meshes(spin.getObjectByName(tag + "Wheel")).filter(m => {
    const local = wheelFrame.clone().multiply(m.matrixWorld), p = m.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      vertex.fromBufferAttribute(p, i).applyMatrix4(local);
      if (Math.hypot(vertex.y, vertex.z) > .40) return true;
    }
    return false;
  });
  const tread = meshes(spin.getObjectByName(tag + "Rally_blocks"));
  assert.ok(sidewalls.length && tread.length, "Missing TT27 tire layers");
  const rubber = [...sidewalls, ...tread], obstacles = meshes(root);
  // The existing 125 mm droop stop is -105 mm relative to the raised
  // loaded chassis. Compare each newly reachable pose to that same stop
  // with identical wheel rotation, keeping old intersections visible.
  const angles = definition.steers ? [0, -.24, .24] : [0];
  for (const steer of angles) for (const bank of [0, -.087, .087]) for (const roll of [0, .041]) {
    pivot.rotation.set(0, steer, bank, "ZYX");
    spin.rotation.x = roll;
    let atStop;
    for (const mm of [-105, -115, -125, -135, -65, 0, 20, 60, 100, 140, 175]) {
      pose(mm);
      root.updateMatrixWorld(true);
      steering.updateMatrixWorld(true);
      const hits = contacts(rubber, obstacles, report);
      report.poses++;
      if (mm === -105) atStop = hits;
      if (mm >= -105) report.stockContacts += hits.size;
      else {
        report.extensionContacts += hits.size;
        for (const hit of hits) if (!atStop.has(hit)) report.newContacts++;
      }
    }
  }
  pivot.quaternion.identity();
  spin.rotation.x = 0;
}

export async function auditBajaTravel(detailFile) {
  assert.ok(detailFile, "Expected a path to the registered No. 27 GLB");
  const { readFile } = await import("node:fs/promises");
  const { createHash } = await import("node:crypto");
  const { loadVehicleGeometry } = await import("./load-vehicle-geometry.mjs");
  const [receipt] = JSON.parse(await readFile(new URL("./staging-baja-detail.json", import.meta.url)));
  const bytes = await readFile(detailFile);
  assert.equal(bytes.length, receipt.size);
  assert.equal(createHash("sha256").update(bytes).digest("hex"), receipt.sha256);
  const { scene } = await loadVehicleGeometry(bytes);
  scene.updateMatrixWorld(true);
  const original = new Map();
  scene.traverse(o => original.set(o, o.matrix.clone()));
  const undo = fitBajaCoilovers(scene);
  assert.equal(typeof undo, "function");
  assert.equal(fitBajaCoilovers(scene), undefined);
  undo();
  scene.updateMatrixWorld(true);
  for (const [node, matrix] of original) assert.ok(matrix.equals(node.matrix));

  const root = scene.clone(true), steering = new Group();
  assert.ok(fitBajaCoilovers(root));
  assert.ok(fitBajaPanels(root));
  root.updateMatrixWorld(true);
  const hubs = normalizedWheels(root, baja, steering);
  assert.equal(hubs.length, 4);
  const report = { corners: hubs.length, linkageChecks: 0, recoveries: 0, poses: 0,
    meshTests: 0, triangleTests: 0, stockContacts: 0, extensionContacts: 0, newContacts: 0 };
  const loaded = .47 - baja.originY - .020;
  for (const hub of hubs) {
    const { definition, pivot } = hub;
    const tag = (definition.steers ? "F" : "R") + (definition.left ? "R_" : "L_");
    const part = name => root.getObjectByName(tag + name);
    const pin = part("Mount0128"), rod = part("Rod"), coil = part("Coil");
    const top = point(pin).lerp(tip(pin), .460 / pin.scale.y);
    const shaftOffset = tip(part("Halfshaft")).sub(point(pivot));
    const armOffset = tip(part("Upper0")).sub(point(part("Knuckle")));
    const pose = mm => {
      const target = bajaHubHeight(definition.center[1], loaded + mm / 1000, baja.originY, .47, loaded);
      updateBajaSuspension(pivot, target);
      assert.ok(Math.abs(pivot.position.y - (definition.center[1] - .020 + mm / 1000)) < 1e-7);
    };
    pose(0);
    const rest = [point(pivot), point(rod), tip(part("Lower1")), tip(part("Upper1"))];
    let length = Infinity;
    for (let mm = -135; mm <= 175; mm++) {
      pose(mm);
      assert.ok(rod.scale.y < length && coil.scale.y > 0);
      length = rod.scale.y;
      near(point(rod), point(part("Lower1")).lerp(tip(part("Lower1")), .5));
      near(tip(rod), top);
      near(tip(part("Bypass")), top);
      near(tip(part("Foot")), point(coil));
      near(tip(coil), point(part("Hat")));
      near(tip(part("Upper1")), tip(part("Upper0")));
      near(tip(part("Upper0")).sub(point(part("Knuckle"))), armOffset);
      near(tip(part("Halfshaft")).sub(point(pivot)), shaftOffset);
      near(tip(part("Lower0")), tip(part("Lower1")));
      report.linkageChecks++;
    }
    checkClearance(root, steering, hub, tag, pose, report);
    pose(0);
    [point(pivot), point(rod), tip(part("Lower1")), tip(part("Upper1"))]
      .forEach((p, i) => near(p, rest[i]));
    report.recoveries++;
  }
  assert.ok(report.meshTests > 0 && report.triangleTests > 0, "TT27 clearance sweep did not test triangles");
  assert.equal(report.newContacts, 0, JSON.stringify(report));
  return report;
}

if (import.meta.main) console.log(JSON.stringify(await auditBajaTravel(process.argv[2])));

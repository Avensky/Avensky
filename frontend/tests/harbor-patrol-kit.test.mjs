import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  Box3, BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Raycaster, Vector3,
} from "three";
import { prepareHarborRib } from "../src/vehicles/harborRibModel.ts";
import { mountHarborPatrolKit } from "../src/vehicles/tools/harborPatrolKit.ts";

// Match the three vertex counts and the stern seat for the measured tender.
// The real mesh clearance test below uses the published source when available.
function fixture() {
  const parts = new Group(), shared = new MeshStandardMaterial();
  for (const [name, count] of [["boat_rubber", 865], ["boat_floor", 36], ["boat_engine", 235]]) {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(new Float32Array(count * 3), 3));
    geometry.setAttribute("uv", new Float32BufferAttribute(new Float32Array(count * 2), 2));
    geometry.setIndex([0, 1, 2]);
    const part = new Mesh(geometry, shared);
    part.name = name;
    parts.add(part);
  }
  parts.children[1].geometry.attributes.position.setXYZ(1, .902, .536, -3.454);
  return new Group().add(parts);
}

test("Harbor Patrol rejects incomplete, shifted, or unprepared donors without changing materials", () => {
  const root = fixture(), parts = root.children[0], [hull, deck, engine] = parts.children;
  const saved = hull.material;
  parts.remove(engine);
  assert.equal(mountHarborPatrolKit(root), undefined);
  parts.add(engine);
  parts.position.x += .1;
  assert.equal(mountHarborPatrolKit(root), undefined);
  parts.position.x = 0;
  assert.equal(mountHarborPatrolKit(new Group().add(root)), undefined);
  assert.equal(hull.material, saved);
  assert.equal(deck.material, saved);
  assert.equal(engine.material, saved);
  assert.equal(root.children.length, 1);
});

test("Harbor Patrol stays local to a single RIB and restores stock after reduced or flashing lights", () => {
  const root = fixture(), sibling = root.clone(true);
  root.position.set(23, 18, -105);
  root.rotation.y = 1.7;
  root.scale.setScalar(.7);
  root.updateMatrixWorld(true);
  const parts = root.children[0].children;
  const original = parts.map(p => [p.geometry, p.material]);
  const kit = mountHarborPatrolKit(root);
  assert.ok(kit);
  assert.equal(mountHarborPatrolKit(root), undefined);
  parts.forEach((p, i) => {
    assert.notEqual(p.material, original[i][1]);
    assert.equal(sibling.getObjectByName(p.name).material, original[i][1]);
  });
  const red = root.getObjectByName("Patrol red"), blue = root.getObjectByName("Patrol blue");
  assert.ok(!red.visible && !blue.visible);
  assert.equal(kit.update(0, true, false), true);
  assert.ok(red.visible && blue.visible && red.material.opacity > blue.material.opacity);
  kit.update(1 / 3, true, false);
  assert.ok(red.material.opacity < blue.material.opacity);
  assert.equal(kit.update(.8, true, true), false);
  assert.equal(red.material.opacity, blue.material.opacity);
  assert.equal(kit.update(1, false, false), false);
  assert.ok(!red.visible && !blue.visible);
  kit.dispose();
  kit.dispose();
  assert.equal(root.children.length, 1);
  assert.equal(root.getObjectByName("Patrol lightbar"), undefined);
  parts.forEach((p, i) => {
    assert.equal(p.geometry, original[i][0]);
    assert.equal(p.material, original[i][1]);
  });
});

const sourcePath = process.env.AVENSKY_BURKE_GLB;
test("Burke LOD0 tender supports the stern arch and leaves the driver's sightline clear", {
  skip: !sourcePath && "set AVENSKY_BURKE_GLB to the published Burke model.glb",
}, async () => {
  const { loadVehicleGeometry } = await import("../scripts/load-vehicle-geometry.mjs");
  const bytes = await readFile(sourcePath);
  assert.equal(createHash("sha256").update(bytes).digest("hex"),
    "07694cc67ab0daaabc568702884b91eee7af01e658f9f8401f6c4457d1671239");
  const { scene } = await loadVehicleGeometry(bytes);
  assert.equal(mountHarborPatrolKit(scene), undefined);
  const rib = prepareHarborRib(scene), kit = mountHarborPatrolKit(rib);
  assert.ok(kit);
  rib.updateMatrixWorld(true);
  const deck = rib.getObjectByName("boat_floor");
  const kitRoot = rib.getObjectByName("Harbor Patrol equipment");
  const bar = new Box3().setFromObject(rib.getObjectByName("Patrol lightbar"), true);
  assert.ok(Math.abs(bar.min.y - 2.407) < .001);
  assert.ok(Math.abs(bar.getCenter(new Vector3()).z + 2.85) < .001);
  for (const x of [-.754, .754]) for (const z of [-3.18, -2.59]) {
    const ray = new Raycaster(new Vector3(x, .45, z), new Vector3(0, 1, 0));
    const pad = ray.intersectObject(kitRoot)[0], floor = ray.intersectObject(deck)[0];
    assert.ok(Math.abs(pad.point.y - floor.point.y) < .001);
  }
  const eye = new Vector3(.45, 1.75, -2.2);
  for (const dx of [-.3, 0, .3]) {
    const ray = new Raycaster(eye, new Vector3(dx, 0, 1).normalize());
    assert.equal(ray.intersectObject(rib).length, 0);
  }
  kit.dispose();
  assert.equal(rib.getObjectByName("boat_rubber").material, scene.getObjectByName("boat_rubber").material);
});

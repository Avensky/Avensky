import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Group, Vector3 } from "three";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { fitAe86Wink } from "../src/vehicles/tools/ae86Wink.ts";
import { AE_HINGE } from "../src/vehicles/tools/roadLensData.ts";

test("AE86 winks move lid, reflector, housing and lens together under the existing hinge", async t => {
  const path = new URL("../public/models/vehicles/land/sports-cars/ae86/model.glb", import.meta.url);
  const bytes = await readFile(path).catch(error => { if (error.code !== "ENOENT") throw error; });
  if (bytes?.toString("ascii", 0, 4) !== "glTF") {
    if (process.env.REQUIRE_GARAGE_GLB === "1") assert.fail("Missing AE86 model");
    return t.skip("Requires the stock AE86");
  }
  const { scene } = await loadVehicleGeometry(bytes);
  const lid = scene.getObjectByName("Headlights"), glass = scene.getObjectByName("HeadlightLenses");
  const pivot = lid.clone(true);
  assert.equal(fitAe86Wink(pivot), undefined, "do not move a partial assembly");
  pivot.attach(glass.clone(true));
  // The workshop attaches the four draws directly to its presentation hinge.
  const garage = new Group();
  garage.position.fromArray(AE_HINGE);
  for (const mesh of [...lid.children, glass]) garage.attach(mesh.clone(false));
  const axis = new Vector3(1, 0, 0), open = -Math.PI / 3;
  for (const group of [pivot, garage]) {
    assert.equal(group.children.length, 4);
    const stock = group.children.map(mesh => mesh.geometry);
    const rig = fitAe86Wink(group);
    assert.ok(rig);
    const copies = new Set();
    for (const [both, left, right] of [[open,0,open], [open,open,0], [0,0,open], [0,open,0],
      [open/2,open/4,open/2], [open,open,open]]) {
      group.rotation.x = both;
      rig.set(left - both, right - both);
      group.updateMatrixWorld(true);
      for (const [k, mesh] of group.children.entries()) {
        const g = mesh.geometry;
        if (left === both && right === both) assert.ok(g === stock[k]);
        else copies.add(g);
        const before = stock[k].attributes, point = new Vector3(), normal = new Vector3(), actual = new Vector3();
        const sides = new Set();
        for (let i = 0; i < before.position.count; i += 13) {
          point.fromBufferAttribute(before.position, i).add(mesh.position);
          const angle = point.x > 0 ? left : right;
          sides.add(Math.sign(point.x));
          point.applyAxisAngle(axis, angle).add(group.position);
          actual.fromBufferAttribute(g.attributes.position, i).applyMatrix4(mesh.matrixWorld);
          assert.ok(actual.distanceTo(point) < 1e-6, mesh.name);
          normal.fromBufferAttribute(before.normal, i).applyAxisAngle(axis, angle);
          actual.fromBufferAttribute(g.attributes.normal, i).applyAxisAngle(axis, both);
          assert.ok(actual.distanceTo(normal) < 1e-6, mesh.name);
        }
        assert.equal(sides.size, 2);
      }
    }
    assert.equal(copies.size, 4);
    let releases = 0;
    copies.forEach(g => g.addEventListener("dispose", () => releases++));
    rig.set(0, open);
    rig.dispose();
    rig.dispose();
    assert.equal(releases, 4);
    group.children.forEach((mesh, i) => assert.ok(mesh.geometry === stock[i]));
  }
});

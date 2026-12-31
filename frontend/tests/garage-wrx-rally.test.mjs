import assert from "node:assert/strict";
import test from "node:test";
import { Box3, BoxGeometry, Group, Mesh, Raycaster, Vector3 } from "three";
import { factoryRally, fullRally, rallyDonor, WRX_STI } from "../src/vehicles/cosmetics/wrxRallyChoice.ts";
import { mountRallyHardware } from "../src/vehicles/tools/wrxRally.ts";
import { roadMetadata } from "../src/vehicles/stagingTestVehicles.ts";

function car() {
  const root = new Group();
  for (const [name, x, y, z, w, h, d] of [
    ["Plane090", 0, .94, 1.6, 1.42, .3, 1.16],
    ["Door_Bottom", 0, .31, 0, 1.8, .14, 1.98],
    ["Plane123", 0, .62, -2, 1.84, .64, .8],
    ["Rear_Spoiler_Fins", 0, 1.32, -2.08, 1.3, .28, .4],
    ["Rear_Spoiler_Top", 0, 1.44, -2.19, 1.23, .06, .28],
  ]) {
    const part = new Mesh(new BoxGeometry(w,h,d));
    part.name = name;
    part.position.set(x,y,z);
    root.add(part);
  }
  return root;
}

test("only the measured STI can use the rally mounts", () => {
  const digest = roadMetadata.get(WRX_STI).sha256;
  assert.equal(rallyDonor(WRX_STI, digest), true);
  assert.equal(rallyDonor("review-wrx-sti-spec-c", digest), false);
  assert.equal(rallyDonor(WRX_STI, "unmeasured"), false);
  const model = car();
  model.remove(model.getObjectByName("Plane090"));
  assert.equal(mountRallyHardware(model, fullRally), undefined);
  assert.ok(model.getObjectByName("Rear_Spoiler_Top").visible);
  assert.equal(model.children.length, 4);
});

test("independent equipment toggles restore the original car, even in a transformed garage", () => {
  const root = car(), peer = root.clone();
  const top = root.getObjectByName("Rear_Spoiler_Top");
  const parent = new Group();
  parent.position.set(4,1,-9);
  parent.rotation.y = .84;
  parent.scale.setScalar(.65);
  parent.add(root);
  const original = root.children.slice();
  for (let mask=0; mask<8; mask++) {
    const lamps = !!(mask&1), flaps = !!(mask&2), spoiler = !!(mask&4);
    const kit = mountRallyHardware(root, { lamps, flaps, spoiler });
    assert.equal(Boolean(kit), !!mask);
    assert.equal(top.visible, !spoiler);
    assert.ok(peer.getObjectByName("Rear_Spoiler_Top").visible);
    assert.equal(!!root.getObjectByName("Rally optic"), lamps);
    assert.equal(!!root.getObjectByName("Rally rubber"), flaps);
    if (!kit) continue;
    const pieces = root.getObjectByName("Avensky Rally hardware").children;
    assert.ok(pieces.length <= 6);
    let disposed = 0;
    for (const {geometry, material} of pieces) {
      geometry.addEventListener("dispose", () => disposed++);
      material.addEventListener("dispose", () => disposed++);
    }
    kit.dispose();
    assert.equal(disposed, 2*pieces.length);
    assert.deepEqual(root.children, original);
    assert.ok(top.visible);
  }
  top.visible = false;
  mountRallyHardware(root, fullRally).dispose();
  assert.equal(top.visible, false);
});

test("four forward lenses follow the light switch and clear the factory lamp area", () => {
  const root = car();
  const kit = mountRallyHardware(root, { ...factoryRally, lamps: true });
  const lens = root.getObjectByName("Rally optic");
  kit.setLights(false);
  assert.equal(lens.material.emissiveIntensity, 0);
  kit.setLights(true);
  assert.ok(lens.material.emissiveIntensity > 0);
  const box = new Box3().setFromObject(lens, true);
  assert.ok(box.min.y > .87 && box.max.y < 1.24);
  for (const x of [-.37, -.157, .157, .37]) {
    const ray = new Raycaster(new Vector3(x,1.1,3),new Vector3(0,0,-1));
    assert.ok(ray.intersectObject(lens).length, "lens must face forward");
  }
  kit.dispose();
});

test("the four mud flaps stay clear of rolling envelopes through steering and travel", () => {
  const root = car();
  const kit = mountRallyHardware(root, { ...factoryRally, flaps: true });
  const pos = root.getObjectByName("Rally rubber").geometry.getAttribute("position");
  const corners = new Set();
  for (let i=0; i<pos.count; ++i) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const front = z > 0;
    assert.ok(y > .115 && y < .36);
    corners.add([Math.sign(x), Math.sign(z)].join());
    // Circumscribe the rotating tire in the horizontal plane. The bound
    // applies to every steering angle and every vertical displacement.
    const sweep = front ? Math.hypot(.39,.15) : .39;
    assert.ok(z < (front ? 1.39 : -1.4) - sweep);
  }
  assert.equal(corners.size, 4);
  kit.dispose();
});

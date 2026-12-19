import assert from "node:assert/strict";
import test from "node:test";
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Vector3 } from "three";
import { applyGarageRims, supportsGarageRims } from "../src/vehicles/cosmetics/garageRims.ts";
import { RIM_STYLES } from "../src/vehicles/cosmetics/garageStyles.ts";

// The Sierra export shares its rim paint with trim. Wheel routing must use
// both the material slot and the wheel assembly, never a global color edit.
function sierra() {
  const root = new Group();
  const paint = new MeshStandardMaterial({color: "#151515"});
  paint.name = "BlackPaint";
  const geometry = new BoxGeometry(.2, .52, .52);
  const trim = new Mesh(geometry, paint);
  root.add(trim);
  const wheels = ["FL", "FR", "RL", "RR"].map((name, idx) => {
    const spin = new Group();
    spin.name = "SPIN_" + name + "_GEO";
    spin.position.set(idx % 2 ? .85 : -.85, .34, idx < 2 ? 1.4 : -1.4);
    const rim = new Mesh(geometry, paint);
    const tire = new Mesh(geometry, Object.assign(new MeshStandardMaterial(), {name:"Tyre"}));
    const disc = new Mesh(geometry, Object.assign(new MeshStandardMaterial(), {name:"Breaks"}));
    spin.add(rim, tire, disc);
    root.add(spin);
    return {spin, rim, tire, disc};
  });
  return {root, paint, trim, wheels};
}

test("stock rim color is independent from trim, rubber and brakes and restores the actual source", () => {
  const {root, paint, trim, wheels} = sierra();
  const before = wheels.map(({tire, disc}) => [tire.material, disc.material]);
  const release = applyGarageRims(root, "sierra", "factory", "#f25a30");
  assert.equal(trim.material, paint);
  assert.equal(paint.color.getHexString(), "151515");
  for (const [i, {rim, tire, disc}] of wheels.entries()) {
    assert.equal(rim.material.color.getHexString(), "f25a30");
    assert.equal(rim.children.length, 0);
    assert.equal(tire.material, before[i][0]);
    assert.equal(disc.material, before[i][1]);
  }
  release();
  for (const {rim} of wheels) assert.equal(rim.material, paint);
});

test("each garage design follows the original rolling node, faces outward and releases its shared resources once", () => {
  const {root, wheels, paint, trim} = sierra();
  root.rotation.y = 2;
  root.scale.setScalar(3);
  root.position.set(8, -2, 15);
  for (const {id} of RIM_STYLES) {
    if (id === "factory") continue;
    const release = applyGarageRims(root, "sierra", id, "#46ade6");
    const custom = wheels[0].rim.children[0];
    assert.ok(custom instanceof Mesh, id);
    const {geometry, material} = custom;
    assert.equal(material[0].color.getHexString(), "46ade6");
    assert.equal(trim.material, paint);
    const disposals = [geometry, ...material].map(resource => {
      let count = 0;
      resource.addEventListener("dispose", () => count++);
      return () => count;
    });
    for (const {rim, spin} of wheels) {
      const face = rim.children[0];
      assert.equal(rim.material.visible, false);
      assert.equal(face.geometry, geometry);
      assert.equal(face.material[0], material[0]);
      assert.ok(face.position.x * spin.position.x > 0);
      assert.ok(new Vector3(0,0,1).applyQuaternion(face.quaternion).x * spin.position.x > 0);
      const spokeTip = new Vector3(0, .9, 0);
      const beforeSpin = face.localToWorld(spokeTip.clone());
      spin.rotation.x += .25;
      assert.ok(face.localToWorld(spokeTip).distanceTo(beforeSpin) > .1);
      assert.ok(face.getWorldPosition(new Vector3()).distanceTo(spin.localToWorld(face.position.clone())) < 1e-6);
    }
    release();
    release();
    for (const count of disposals) assert.equal(count(), 1);
    for (const {rim} of wheels) {
      assert.equal(rim.material, paint);
      assert.equal(rim.children.length, 0);
    }
  }
});

test("factory, unsupported models and incomplete assemblies leave every material alone", () => {
  const {root, wheels, paint} = sierra();
  assert.equal(supportsGarageRims("sierra"), true);
  assert.equal(supportsGarageRims("toString"), false);
  applyGarageRims(root, "sierra", "factory", "factory");
  applyGarageRims(root, "unsupported", "five", "#12fdec");
  root.remove(wheels[0].spin);
  applyGarageRims(root, "sierra", "five", "#12fdec");
  for (const {rim} of wheels) {
    assert.equal(rim.material, paint);
    assert.equal(rim.children.length, 0);
  }
});

test("live carriers use the moving body's centreline with steering and spin in world space", () => {
  const {root, wheels, paint} = sierra();
  const body = new Group();
  body.position.set(80, 2, -51);
  body.rotation.set(.06, 2.85, .04);
  root.add(body);
  body.updateMatrix();
  for (const {spin} of wheels) {
    spin.position.applyMatrix4(body.matrix);
    spin.quaternion.copy(body.quaternion);
    spin.rotateY(.21);
    spin.rotateX(1.8);
  }
  const release = applyGarageRims(root, "sierra", "wire", "factory", body);
  root.updateMatrixWorld(true);
  for (const {rim} of wheels) {
    const face = rim.children[0];
    const relative = body.matrixWorld.clone().invert().multiply(face.matrixWorld);
    const side = new Vector3().setFromMatrixPosition(relative).x;
    const outward = new Vector3(0, 0, 1).transformDirection(relative);
    assert.ok(side * outward.x > .8);
  }
  release();
  for (const {rim} of wheels) {
    assert.equal(rim.material, paint);
    assert.equal(rim.children.length, 0);
  }
});


import test from "node:test";
import assert from "node:assert/strict";
import { Box3, BoxGeometry, Group, Mesh, MeshStandardMaterial, Vector3 } from "three";
import { cargoEquipment, equipmentBounds } from "../src/vehicles/tools/cargoEquipment.ts";
import { supportsWorkPrint, workPanels } from "../src/vehicles/cosmetics/workPanel.ts";

function group(parent, name, ...position) {
  const part = new Group();
  part.name = name;
  if (position.length) part.position.set(...position);
  parent.add(part);
  return part;
}

function medium() {
  const root = new Group();
  const base = group(root, "SKU0281_MediumTruck01", 0, 1.77372, 0);
  base.rotation.x = -Math.PI / 2;
  base.scale.setScalar(.01);
  const left = group(base, "DoorL", 125.9, 394.4, 43.73);
  const right = group(base, "DoorR", -125.9, 394.4, 43.73);
  const arm = group(base, "Elevator01", 0, 362.32, -125.794);
  arm.rotation.x = Math.PI / 2;
  group(arm, "Elevator01_MediumTruck01_0");
  const tray = group(arm, "Elevator02", 0, -4.30789, -57.23508);
  group(tray, "Elevator02_MediumTruck01_0");
  return { root, left, right, arm, tray };
}

test("the liftgate clears the doors, reaches both stops and returns without drift", () => {
  const {root, left, right, arm, tray} = medium();
  const rig = cargoEquipment("stage-medium-truck", root);
  const snapshot = () => {
    root.updateMatrixWorld(true);
    return [left, right, arm, tray].flatMap(n => n.matrixWorld.elements);
  };
  const start = snapshot(), poses = [];
  for (let i = 0; i <= 500; i++) {
    rig.set(i/500);
    poses.push(snapshot());
    const toe = tray.localToWorld(new Vector3(0,158.473,4.706));
    assert.ok(toe.y > 0 && toe.z > -5.85);
    if (i <= 105) assert.ok(left.quaternion.w === 1 && right.quaternion.w === 1);
    if (i === 310) {
      const top = tray.localToWorld(new Vector3(0,6.302,7.739));
      assert.ok(Math.abs(top.y - .971) < .001);
      assert.ok(left.quaternion.z < 0 && right.quaternion.z > 0);
    }
    if (i === 500) assert.ok(toe.y < .003);
  }
  for (let i = 500; i >= 0; i--) {
    rig.set(i / 500);
    assert.deepEqual(snapshot(), poses[i]);
  }
  rig.set(.62);
  rig.reset();
  assert.deepEqual(snapshot(), start);
  tray.position.z += 4;
  assert.equal(cargoEquipment("stage-medium-truck", root), undefined);
});

test("separate cargo doors open rearward and leave unrelated vehicles alone", () => {
  for (const [id, a, b] of [
    ["stage-heavy-truck-01", "BigTruck0102DoorL", "BigTruck0102DoorR"],
    ["review-sprinter-2006", "Porte_2", "Porte_1"],
  ]) {
    const root = new Group(), front = group(root, "Porte_avnt_1");
    const left = group(root, a, 1,0,0);
    assert.equal(cargoEquipment(id, root), undefined);
    const right = group(root, b, -1,0,0);
    const rig = cargoEquipment(id, root);
    rig.set(1);
    assert.ok(left.localToWorld(new Vector3(-1,0,0)).z < -.99);
    assert.ok(right.localToWorld(new Vector3(1,0,0)).z < -.99);
    assert.equal(front.rotation.y, 0);
    assert.equal(cargoEquipment("stage-van", root), undefined);
    rig.reset();
    assert.equal(left.quaternion.w, 1);
    assert.equal(right.quaternion.w, 1);
  }
});

test("clearances expand only the preview framing, never the geometry reference", () => {
  const box = new Box3(new Vector3(-1.46,0,-4.25), new Vector3(1.46,3.55,4.25));
  const copy = box.clone();
  assert.equal(equipmentBounds(box, "stage-medium-truck").min.z, -5.85);
  assert.ok(equipmentBounds(box, "stage-heavy-truck-03").max.y > 5.6);
  assert.ok(equipmentBounds(box, "stage-garbage-truck").min.z <= -5.35);
  assert.deepEqual(equipmentBounds(box,"stage-van"), copy);
  assert.deepEqual(box, copy);
});

test("Sprinter prints are restricted to the solid cargo shell", () => {
  const root = new Group();
  const body = new Mesh(new BoxGeometry(2,2,6),new MeshStandardMaterial());
  body.name = "Carrosserie";
  root.add(body);
  assert.ok(supportsWorkPrint("review-sprinter-2006"));
  assert.equal(workPanels(root,"review-sprinter-2006").length,2);
  body.name = "Porte_1";
  assert.deepEqual(workPanels(root,"review-sprinter-2006"),[]);
});

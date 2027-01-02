import test from "node:test";
import assert from "node:assert/strict";
import { Box3, BoxGeometry, Group, Mesh, MeshStandardMaterial, Vector3 } from "three";
import { cargoEquipment, equipmentBounds } from "../src/vehicles/tools/cargoEquipment.ts";
import { worldWorkEquipment } from "../src/vehicles/tools/worldWorkEquipment.ts";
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

test("world liftgate matches the cargo floor byte and stows on stale or unrelated samples", () => {
  const {root,arm,tray,left} = medium(), vehicle = "stage-medium-truck";
  assert.equal(worldWorkEquipment(root, "stage-city-bus", "a"), undefined);
  assert.ok(worldWorkEquipment(root, "stage-van", "a"));
  const work = worldWorkEquipment(root, vehicle, "a");
  const sample = Object.freeze({id:"a", vehicle_id:vehicle, work_pose:158});
  const pose = () => [arm,tray,left].map(node => [...node.position.toArray(),...node.quaternion.toArray()]);
  const start = pose();
  const checkParked = () => assert.deepEqual(pose(), start);
  for (const invalid of [
    {id:"b"}, {vehicle_id:"stage-heavy-truck-01"}, {work_pose:undefined},
    {work_pose:-1}, {work_pose:256}, {work_pose:NaN}, {work_pose:Infinity},
  ]) {
    work.update(sample, 100, 1/60);
    assert.ok(Math.abs(arm.rotation.x - (90 + 45.5) * Math.PI / 180) < 1e-9);
    assert.ok(left.quaternion.z < 0);
    work.update({...sample,...invalid}, 100, 1/60);
    checkParked();
  }
  work.update(sample, 100, 1/60);
  work.reset();
  checkParked();
});

test("independent door rigs follow interpolated poses, reverse gently and return exactly", () => {
  for (const [vehicle, a, b] of [
    ["stage-heavy-truck-01","BigTruck0102DoorL","BigTruck0102DoorR"],
    ["review-sprinter-2006","Porte_2","Porte_1"],
  ]) {
    const root = new Group(), door = group(root,a,1,0,0);
    group(root,b,-1,0,0);
    const other = root.clone(true);
    const work = worldWorkEquipment(root, vehicle, "a");
    const show = work_pose => work.update({id:"a", vehicle_id:vehicle, work_pose},25,1/60);
    show(0);
    show(127.5);
    const angle = () => -2*Math.asin(door.quaternion.y)*180/Math.PI;
    assert.ok(angle() > 0 && angle() < 46);
    for (let i=0; i<30; i++) show(127.5);
    assert.ok(Math.abs(angle()-46) < 1e-9);
    assert.equal(other.getObjectByName(a).quaternion.w,1);
    show(0);
    assert.ok(angle() > 0 && angle() < 46);
    for (let i=0; i<30; i++) show(0);
    assert.equal(door.quaternion.w,1);
  }
});

test("clearances expand only the preview framing, never the geometry reference", () => {
  const box = new Box3(new Vector3(-1.46,0,-4.25), new Vector3(1.46,3.55,4.25));
  const copy = box.clone();
  assert.equal(equipmentBounds(box, "stage-medium-truck").min.z, -5.85);
  assert.ok(equipmentBounds(box, "stage-heavy-truck-03").max.y > 5.6);
  assert.ok(equipmentBounds(box, "stage-garbage-truck").min.z <= -5.35);
  assert.equal(equipmentBounds(box,"stage-van").min.z, -5.4);
  assert.equal(equipmentBounds(box,"stage-heavy-truck-02").min.z, -6.35);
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

import assert from "node:assert/strict";
import test from "node:test";
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial } from "three";
import { cleanModel3Wheels } from "../src/vehicles/tools/model3WheelMarks.ts";

const id = "review-model-3-realistic-graphics";
function hub(name, left) {
  const g = new BufferGeometry();
  const p = new Float32BufferAttribute(new Float32Array(2618 * 3), 3);
  for (let i = 0; i < p.count; i++) p.setXYZ(i, i < 1309 ? left : .127578, .012, .009);
  g.setAttribute("position", p);
  g.setIndex(Array.from({ length: 14544 }, (_, i) => (i < 7272 ? 0 : 1309) + i % 1309));
  const mesh = new Mesh(g, new MeshStandardMaterial({ name: "movsteer_1.0.1" }));
  mesh.name = name;
  return mesh;
}

function brake(name, x) {
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute([
    x,-.178,-.058, x,-.151,-.058, x,-.151,.077, x,-.178,.077,
  ], 3));
  g.setAttribute("uv", new Float32BufferAttribute([.0721,.8015, .0721,.9845, .9513,.9845, .9513,.8015], 2));
  g.setIndex([0,1,2,0,2,3]);
  const mesh = new Mesh(g, new MeshStandardMaterial({ name: "hub_rf.1" }));
  mesh.name = name;
  return mesh;
}

test("Model 3 hides only the paired emblems and front print quads, then restores visibility", () => {
  const root = new Group(), front = hub("Object_458", -1.977582);
  const marks = [front, hub("Object_473", -1.944744), brake("Object_17", .109567), brake("Object_22", -.097067)];
  const trim = front.clone(), cap = front.clone(), cast = marks[2].clone();
  trim.name = "Object_448";
  cap.material = new MeshStandardMaterial({ name: "wheels.1" });
  cast.material = new MeshStandardMaterial({ name: "hub_rf.0" });
  root.add(...marks, trim, cap, cast);
  const materials = root.children.map(mesh => mesh.material);
  const restore = cleanModel3Wheels(id, root);
  assert.ok(marks.every(m => !m.visible));
  assert.ok(trim.visible && cap.visible && cast.visible && trim.material.visible);
  root.children.forEach((mesh, i) => assert.equal(mesh.material, materials[i]));
  restore();
  assert.ok(marks.every(m => m.visible));
  front.visible = false;
  restore();
  assert.equal(front.visible, false);
});

test("Split hub views keep their shared positions and reject mixed or changed geometry", () => {
  const root = new Group(), pair = hub("Object_458", -1.977161);
  const halves = [0, 7272].map(start => {
    const mesh = pair.clone();
    mesh.geometry = new BufferGeometry().setAttribute("position", pair.geometry.attributes.position);
    mesh.geometry.setIndex(Array.from(pair.geometry.index.array.subarray(start, start + 7272)));
    return mesh;
  });
  const mixed = halves[0].clone();
  mixed.geometry = halves[0].geometry.clone();
  mixed.geometry.index.setX(300, 1310);
  const changes = hub("Object_473", -1.944744), quad = brake("Object_17", .109567), off = pair.clone();
  changes.geometry.attributes.position.setZ(2031, .062);
  quad.geometry.attributes.uv.setY(3, .5);
  off.visible = false;
  root.add(...halves, mixed, changes, quad, off);
  assert.equal(cleanModel3Wheels("review-model-3-standard-source", root), undefined);
  const restore = cleanModel3Wheels(id, root);
  assert.ok(halves.every(mesh => !mesh.visible && mesh.geometry.attributes.position === pair.geometry.attributes.position));
  assert.ok(mixed.visible && changes.visible && quad.visible);
  restore();
  assert.ok(halves.every(mesh => mesh.visible));
  assert.equal(off.visible, false);
});

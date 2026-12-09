import assert from "node:assert/strict";
import test from "node:test";
import {
  Bone,
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  Skeleton,
  SkinnedMesh,
  Uint16BufferAttribute,
  Vector3,
} from "three";
import { contacts, dominantBone, nearestSurface, surface } from "../scripts/rook-fit/contact.mjs";
import { poseField } from "../scripts/rook-fit/drape.mjs";

function triangle(points) {
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(points, 3));
  g.setIndex([0, 1, 2]);
  return g;
}

test("skinned triangle crosses a face between vertices and clears after the next pose", () => {
  const base = new Mesh(triangle([-1, -1, 0, 1, -1, 0, 0, 1, 0]));
  const g = triangle([0, 0, -1, 0, 0, 1, 0, 2, 1]);
  g.setAttribute("skinIndex", new Uint16BufferAttribute(Array(12).fill(0), 4));
  g.setAttribute("skinWeight", new Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4));
  const bone = new Bone(),
    cloth = new SkinnedMesh(g);
  bone.name = "middle_03_l";
  cloth.add(bone);
  cloth.bind(new Skeleton([bone]));
  const before = g.attributes.position.array.slice();
  const a = surface(base),
    b = surface(cloth);
  a.update();
  b.update();
  assert.deepEqual(contacts(a, b), [[0, 0]]);
  assert.equal(nearestSurface(a, b).distance, 0);
  bone.position.z = 2;
  cloth.updateMatrixWorld(true);
  b.update();
  assert.deepEqual(contacts(a, b), []);
  const nearest = nearestSurface(a, b);
  assert.equal(nearest.distance, 1);
  assert.equal(dominantBone(cloth, nearest.face), "middle_03_l");
  b.update((p) => (p.z -= 2), "vest");
  assert.equal(nearestSurface(a, b).distance, 0);
  assert.deepEqual(contacts(a, b), [[0, 0]]);
  assert.deepEqual(g.attributes.position.array, before);
  assert.throws(() => b.update((p) => (p.x = NaN)), /Nonfinite/);
});

function rig() {
  const root = new Group();
  for (const [i, side] of ["r", "l"].entries()) {
    const sign = i ? 1 : -1;
    for (const [name, x, y, z] of [
      ["thigh", 0.1, 0.93, 0],
      ["calf", 0.1, 0.98, 0.4],
      ["upperarm", 0.178, 1.43, 0],
      ["lowerarm", 0.31, 1.21, 0],
    ]) {
      const bone = new Bone();
      bone.name = name + "_" + side;
      bone.position.set(x * sign, y, z);
      root.add(bone);
    }
  }
  root.updateMatrixWorld(true);
  return root;
}

test("lap correction separates layers without pulling the back or sleeve onto the knee", () => {
  const field = poseField(rig());
  const p = new Vector3(0.12, 0.9, 0.18);
  const vest = field(p.clone(), p, "vest"),
    shirt = field(p.clone(), p, "shirt");
  assert(vest.y > shirt.y && shirt.y > p.y);
  assert.deepEqual(field(p.clone(), p, "shirt", 1), p);
  const back = new Vector3(0.1, 0.88, -0.1);
  assert.deepEqual(field(back.clone(), back, "vest"), back);
  assert.deepEqual(field(p.clone(), p, "gorget"), p);
});

test("world position, scale and yaw do not change the correction, and both legs agree", () => {
  const root = rig(),
    p = new Vector3(0.12, 0.9, 0.18);
  const expected = poseField(root)(p.clone(), p, "vest");
  const right = new Vector3(-0.12, 0.9, 0.18);
  const mirrored = poseField(root)(right.clone(), right, "vest");
  mirrored.x *= -1;
  assert(mirrored.distanceTo(expected) < 1e-8);
  root.position.set(23, 5, -14);
  root.rotation.y = 1.1;
  root.scale.setScalar(1.5);
  root.updateMatrixWorld(true);
  const actual = poseField(root)(root.localToWorld(p.clone()), p, "vest");
  assert(actual.distanceTo(root.localToWorld(expected)) < 1e-8);
});

test("a hand at the side slit presses cloth inward without moving the hand or cuff", () => {
  const root = rig();
  const wrist = new Bone();
  wrist.name = "hand_l";
  wrist.position.set(0.24, 0.9, 0.02);
  root.add(wrist);
  for (const finger of ["thumb", "index", "middle", "ring", "pinky"])
    for (const n of ["01", "02", "03"]) {
      const bone = new Bone();
      bone.name = finger + "_" + n + "_l";
      wrist.add(bone);
    }
  root.updateMatrixWorld(true);
  const p = new Vector3(0.224, 0.9, 0.02),
    original = wrist.position.clone();
  const field = poseField(root);
  const pressed = field(p.clone(), p, "vest");
  assert(pressed.x < p.x && pressed.x >= p.x - 0.056);
  assert.deepEqual(field(p.clone(), p, "shirt", 1), p);
  assert.deepEqual(wrist.position, original);
});

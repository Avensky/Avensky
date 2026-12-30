import assert from "node:assert/strict";
import test from "node:test";
import { Bone, BufferAttribute, BufferGeometry, Group, MeshStandardMaterial, Skeleton, SkinnedMesh } from "three";
import { fitWreckerLamps } from "../src/vehicles/tools/wreckerLamps.ts";

// Synthetic paired apertures, each with a 19-edge perimeter and 16 subdivided sectors.
function truck() {
  const root = new Group(), armature = new Group(), lod = new Group(), bone = new Bone();
  armature.name = "Armature";
  lod.name = "towtruck_LOD0";
  bone.name = "ROOT_towtruck";
  const g = new BufferGeometry(), index = new Uint16Array(15648);
  const attr = (name, width) => {
    const a = new BufferAttribute(new Float32Array(6403 * width), width);
    g.setAttribute(name, a);
    return a;
  };
  const p = attr("position", 3), uv = attr("uv", 2), w = attr("skinWeight", 4);
  attr("skinIndex", 4);
  let offset = 0;
  for (const side of [-1, 1]) {
    const start = side < 0 ? 1 : 101;
    for (let i = 0; i < 36; i++) {
      const r = i === 0 ? 0 : i < 20 ? 1 : .6, t = (i - 1) * Math.PI * 2 / 19;
      p.setXYZ(start + i, .0177 + side * (.80 + .09 * r * Math.cos(t)), .9 + .19 * r * Math.sin(t), 2.42);
      uv.setXY(start + i, .69, side < 0 ? .71 : .85);
      w.setX(start + i, 1);
    }
    for (let i = 0; i < 19; i++) {
      const a = start + 1 + i, b = start + 1 + (i + 1) % 19, middle = start + 20 + i;
      const tri = i < 16 ? [start,a,middle,a,b,middle,b,start,middle] : [start,a,b];
      index.set(tri, offset);
      offset += tri.length;
    }
  }
  g.setIndex(new BufferAttribute(index, 1));
  const body = new SkinnedMesh(g, new MeshStandardMaterial({ name: "Tow | body Material" }));
  root.add(armature.add(lod.add(body), bone));
  body.bind(new Skeleton([bone]));
  return { root, body, g };
}

test("red wrecker replaces both printed panels and restores their shared skin", () => {
  const { root, body, g } = truck(), original = g.index.array.slice();
  root.position.set(80, -6, 17);
  root.rotation.y = 1.4;
  const restore = fitWreckerLamps(root), lamps = root.getObjectByName("W09_headlamps");
  assert.equal(lamps.parent, root);
  assert.equal(fitWreckerLamps(root), undefined);
  assert.equal(lamps.children.length, 3);
  const lens = lamps.children.find(m => m.material.userData.opticalCover);
  assert.equal(lens.geometry.attributes.position.count, 306);
  assert.equal(lens.material.opacity, .14);
  assert.ok(lens.material.transparent && !lens.material.depthWrite && !lens.material.userData.cabinWindow);
  for (let i = 0; i < 306; i += 3) {
    assert.equal(body.geometry.index.getX(i), body.geometry.index.getX(i + 1));
    assert.equal(body.geometry.index.getX(i), body.geometry.index.getX(i + 2));
  }
  assert.deepEqual(body.geometry.index.array.slice(306), original.slice(306));
  let freed = 0;
  for (const resource of [body.geometry, ...lamps.children.flatMap(m => [m.geometry, m.material])])
    resource.addEventListener("dispose", () => freed++);
  restore();
  restore();
  assert.equal(freed, 7);
  assert.equal(body.geometry, g);
  assert.deepEqual(g.index.array, original);
  assert.equal(lamps.parent, null);
});

test("unrecognized truck, mixed skin weights, and shifted atlas retain the original lamps", () => {
  for (const change of [
    m => { m.material.name = "TRX"; },
    m => m.geometry.attributes.skinWeight.setX(1, .5),
    m => m.geometry.attributes.uv.setY(2, .3),
    m => m.geometry.attributes.position.setZ(4, 2.0),
    m => { m.parent.name = "other"; },
  ]) {
    const { root, body, g } = truck();
    change(body);
    assert.equal(fitWreckerLamps(root), undefined);
    assert.equal(body.geometry, g);
  }
});

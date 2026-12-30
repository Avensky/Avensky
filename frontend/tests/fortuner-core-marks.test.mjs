import assert from "node:assert/strict";
import test from "node:test";
import { BufferGeometry, Float32BufferAttribute, Mesh, MeshStandardMaterial } from "three";
import { removeFortunerMarks } from "../src/vehicles/tools/fortunerCoreMarks.ts";

function chrome(name, count, indices) {
  const source = new BufferGeometry();
  source.setAttribute("position", new Float32BufferAttribute(count * 3, 3));
  source.setIndex(Array.from({length: indices}, (_,i) => i % 60));
  const mesh = new Mesh(source, new MeshStandardMaterial({name:"fortuner_ext_chrome"}));
  mesh.name = name;
  return mesh;
}

test("Fortuner hides a dedicated grille emblem only after validating all indexed positions", () => {
  const mesh = chrome("TRIM_GEO_3", 633, 3204);
  const position = mesh.geometry.attributes.position;
  for (let i = 0; i < 60; i++) position.setXYZ(i, 0, 0, 2.35);
  const restore = removeFortunerMarks(mesh);
  assert.equal(mesh.visible, false);
  restore();
  assert.equal(mesh.visible, true);
  position.setZ(59, 2.1);
  assert.equal(removeFortunerMarks(mesh), undefined);
  assert.equal(mesh.visible, true);
});

test("Fortuner keeps the chrome strip and restores the original shared geometry", () => {
  const mesh = chrome("BODYWORK_GEO_3", 2069, 9111);
  const source = mesh.geometry, index = source.index, position = source.attributes.position;
  const removed = new Set();
  for (const [a,b,v,x,y,z] of [
    [121,319,71, 0,.25,-2.32], [587,611,387, .11,.18,-2.35],
    [791,996,521, -.11,.18,-2.35], [996,997,71, 0,.25,-2.32],
    [1207,1282,853, -.6,.01,-2.26],
  ]) {
    for (let i = a*3; i < b*3; i++) {
      index.setX(i, v+i%3);
      position.setXYZ(v+i%3, x, y, z);
      removed.add(i);
    }
  }
  const original = [...index.array];
  const restore = removeFortunerMarks(mesh);
  assert.deepEqual([...mesh.geometry.index.array], original.filter((_,i) => !removed.has(i)));
  assert.equal(mesh.geometry.attributes.position, position);
  assert.deepEqual([...source.index.array], original);
  assert.equal(removeFortunerMarks(mesh), undefined);
  restore();
  assert.equal(mesh.geometry, source);
  index.setX(996*3, 70);
  assert.equal(removeFortunerMarks(mesh), undefined);
  assert.equal(mesh.geometry, source);
});

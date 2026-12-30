import assert from "node:assert/strict";
import test from "node:test";
import { BufferGeometry, Float32BufferAttribute, Mesh, MeshStandardMaterial } from "three";
import { removeCamaroEmblem } from "../src/vehicles/tools/camaroEmblem.ts";

test("the Camaro front badge cut preserves adjacent triangles, materials and the original cache", () => {
  const source = new BufferGeometry();
  const positions = new Float32BufferAttribute(3461 * 3, 3), uv = new Float32BufferAttribute(3461 * 2, 2);
  source.setAttribute("position", positions);
  source.setAttribute("uv", uv);
  const indices = Array.from({length:8181}, (_,i) => i % 1500);
  const cut = new Set();
  for (const [first,last] of [[2,15],[1604,1626],[1640,1644],[1648,1661],[1681,1700]]) {
    const start = first === 2 ? 1800 : 2100;
    for (let i = first*3; i < (last+1)*3; ++i) {
      const vertex = start + i % 3;
      indices[i] = vertex;
      positions.setXYZ(vertex, .012,.71,2.27);
      uv.setXY(vertex, first === 2 ? .948 : .8491, first === 2 ? .787 : .8599);
      cut.add(i);
    }
  }
  source.setIndex(indices);
  const atlas = new MeshStandardMaterial({name:"misc.001"});
  const mesh = new Mesh(source, atlas);
  mesh.name = "FRONT_BUMPER_2";
  const restore = removeCamaroEmblem(mesh);
  assert.equal(mesh.geometry.index.count, 7953);
  assert.deepEqual([...mesh.geometry.index.array], indices.filter((_,i) => !cut.has(i)));
  assert.equal(mesh.material, atlas);
  assert.equal(mesh.geometry.attributes.position, positions);
  assert.equal(removeCamaroEmblem(mesh), undefined);
  restore();
  assert.equal(mesh.geometry, source);
  assert.deepEqual([...source.index.array], indices);
  mesh.name = "FRONT_BUMPER";
  assert.equal(removeCamaroEmblem(mesh), undefined);
  mesh.name = "FRONT_BUMPER_2";
  uv.setXY(1800, .4, .5);
  assert.equal(removeCamaroEmblem(mesh), undefined);
  assert.equal(mesh.geometry, source);
});

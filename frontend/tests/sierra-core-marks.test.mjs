import test from "node:test";
import assert from "node:assert/strict";
import { BufferAttribute, BufferGeometry, Mesh, MeshStandardMaterial } from "three";
import { removeSierraMarks } from "../src/vehicles/tools/sierraCoreMarks.ts";

function part(node, name, vertices, indices) {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(vertices * 3), 3));
  geometry.setIndex(new BufferAttribute(new Uint16Array(indices), 1));
  const mesh = new Mesh(geometry, new MeshStandardMaterial({name}));
  mesh.name = node;
  return mesh;
}

test("Sierra grille, tailgate and script cuts keep adjacent trim and cached geometry intact", () => {
  for (const [node, slot, count, indices, start, end, v, x, y, z] of [
    [8, "chrome", 9842, 29934, 191, 959, 273, 0, -.08, -2.815],
    [8, "chrome", 9842, 29934, 959, 1766, 726, 0, .11, -2.835],
    [8, "chrome", 9842, 29934, 3004, 3970, 2994, 0, .01, 2.889],
    [4, "BlackPaint", 9599, 31065, 5600, 6066, 5451, 0, .01, 2.89],
    [22, "Plastic_Red", 271, 840, 48, 259, 96, .15, .13, -2.835],
  ]) {
    const m = part("TRIM_GEO_" + node, slot, count, indices);
    const g = m.geometry, a = g.index.array;
    a.fill(v, start * 3, end * 3);
    a[start * 3 - 1] = 12;
    a[end * 3] = 14;
    g.attributes.position.setXYZ(v,x,y,z);
    const copy = m.clone();
    const undo = removeSierraMarks(copy);
    assert.equal(copy.geometry.index.count, indices - 3 * (end-start));
    assert.deepEqual([...copy.geometry.index.array.slice(start * 3 - 1, start * 3 + 1)], [12,14]);
    assert.equal(g.index.count, indices);
    assert.equal(copy.geometry.attributes.position, g.attributes.position);
    undo();
    assert.equal(copy.geometry, g);
    a[end * 3 - 1] = v-1;
    assert.equal(removeSierraMarks(copy), undefined);
    a[end * 3 - 1] = v;
    g.attributes.position.setZ(v, z+.05);
    assert.equal(removeSierraMarks(copy), undefined);
  }
});

test("Sierra wheel lettering is scoped to the exact hub draw", () => {
  const wheel = part("SPIN_FL_GEO_4","GMC_RED",116,540);
  const undo = removeSierraMarks(wheel);
  assert.equal(wheel.visible,false);
  undo();
  assert.equal(wheel.visible,true);
  assert.equal(removeSierraMarks(part("SPIN_FL_GEO_4","GMC_RED",116,537)),undefined);
  assert.equal(removeSierraMarks(part("INTERIOR_GEO_14","GMC_RED",22,36)),undefined);
});

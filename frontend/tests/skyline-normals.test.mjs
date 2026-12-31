import test from "node:test";
import assert from "node:assert/strict";
import { BufferGeometry, Float32BufferAttribute, Mesh, MeshStandardMaterial } from "three";
import { smoothSkylinePaint } from "../src/vehicles/tools/skylineNormals.ts";

test("R34 smooths side highlights across UV seams, preserving hard creases, liners and the cached shell", () => {
  const geometry = new BufferGeometry();
  const pos = new Float32BufferAttribute(11926 * 3, 3);
  const normal = new Float32BufferAttribute(11926 * 3, 3);
  const paint = new MeshStandardMaterial({name:"rNissan_SkylineGTRR34F2_1999Paint_Material1"});
  for (let i = 0; i < 5; i++) pos.setXYZ(i,.86,.08,-1.32);
  normal.setXYZ(0,.98,.199,0);
  normal.setXYZ(1,.98,-.199,0);
  normal.setXYZ(3,-1,0,0);
  normal.setXYZ(4,0,1,0);
  // Separate the hard crease from both source normals by over 35 degrees.
  normal.setXYZ(2,.72,0,.694);
  geometry.setAttribute("position",pos);
  geometry.setAttribute("normal",normal);
  geometry.setAttribute("uv",new Float32BufferAttribute(11926 * 2,2));
  geometry.setIndex(Array(40641).fill(0));
  const mesh = new Mesh(geometry,paint);
  const before = normal.array.slice();
  const release = smoothSkylinePaint(mesh);
  assert.equal(typeof release,"function");
  const result = mesh.geometry;
  assert.notEqual(result,geometry);
  assert.equal(result.index,geometry.index);
  assert.equal(result.attributes.uv,geometry.attributes.uv);
  assert.equal(result.attributes.position,pos);
  for (const i of [0,1]) {
    assert.equal(result.attributes.normal.getX(i),1);
    assert.equal(result.attributes.normal.getY(i),0);
    assert.equal(result.attributes.normal.getZ(i),0);
  }
  assert.equal(result.attributes.normal.getX(3),-1);
  assert.equal(result.attributes.normal.getY(4),1);
  assert.ok(result.attributes.normal.getZ(2) > .69);
  assert.deepEqual(normal.array,before);
  const other = new Mesh(geometry,paint);
  const releaseOther = smoothSkylinePaint(other);
  assert.notEqual(result.attributes.normal.array,other.geometry.attributes.normal.array);
  release();
  assert.equal(mesh.geometry,geometry);
  releaseOther();
  assert.equal(other.geometry,geometry);
  mesh.material = new MeshStandardMaterial({name:"lamp"});
  assert.equal(smoothSkylinePaint(mesh),undefined);
  mesh.material = paint;
  mesh.geometry = new BufferGeometry();
  assert.equal(smoothSkylinePaint(mesh),undefined);
});

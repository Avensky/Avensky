import assert from "node:assert/strict";
import test from "node:test";
import { BufferAttribute, BufferGeometry, Mesh, MeshStandardMaterial } from "three";
import { removeCx30Marks } from "../src/vehicles/tools/cx30Marks.ts";

function trim(name, slot, vertices, count, sections) {
  const positions = new BufferAttribute(new Float32Array(vertices * 3), 3);
  const indices = new Uint16Array(count);
  for (const [start,end,v,x,y,z] of sections) {
    positions.setXYZ(v,x,y,z);
    indices.fill(v,start*3,end*3);
  }
  indices[0]=2;
  indices[count-1]=3;
  const geometry=new BufferGeometry();
  geometry.setAttribute("position",positions);
  geometry.setIndex(new BufferAttribute(indices,1));
  const mesh=new Mesh(geometry,new MeshStandardMaterial({name:slot}));
  mesh.name=name;
  return mesh;
}

const chrome = ()=>trim("bottom001_1","chrome",2725,13464,[
  [2721,3029,1650,.5,.02,-2.04],
  [3029,3288,1850,0,-.15,2.11],
  [3288,3548,2000,0,.21,-2.10],
  [3548,3757,2200,-.5,.01,-2.04],
]);
const backing = ()=>trim("bottom001","black",16639,80433,[
  [17564,17716,11340,0,-.15,2.11],
  [17716,18706,11750,-.5,.01,-2.04],
]);

test("CX30 removes six isolated emblem and script components without mutating shared trim",()=>{
  for (const [mesh,count] of [[chrome(),10356],[backing(),77007]]) {
    const original=mesh.geometry, copy=mesh.clone();
    const undo=removeCx30Marks(mesh);
    assert.equal(copy.geometry,original);
    assert.equal(mesh.geometry.attributes.position,original.attributes.position);
    assert.equal(mesh.geometry.index.count,count);
    assert.equal(mesh.geometry.index.getX(0),2);
    assert.equal(mesh.geometry.index.getX(count-1),3);
    assert.ok(!mesh.geometry.index.array.some(v=>v>3));
    assert.equal(removeCx30Marks(mesh),undefined);
    undo();
    assert.equal(mesh.geometry,original);
  }
});

test("a moved island, changed topology or a neighboring shared slot is left untouched",()=>{
  for (const tweak of [
    m=>m.geometry.attributes.position.setY(1850,1),
    m=>m.geometry.index.setX(2721*3,9),
    m=>{m.material.name="lamp";},
    m=>{m.name="bottom001_2";},
  ]) {
    const mesh=chrome(), original=mesh.geometry;
    tweak(mesh);
    assert.equal(removeCx30Marks(mesh),undefined);
    assert.equal(mesh.geometry,original);
  }
});

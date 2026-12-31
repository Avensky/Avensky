import test from "node:test";
import assert from "node:assert/strict";
import { BufferGeometry, Float32BufferAttribute, Mesh, MeshStandardMaterial } from "three";
import { cleanRoadMarks } from "../src/vehicles/tools/roadIdentity.ts";

test("Skyline removes the raised grille letter and headrest label only on the matching trim", () => {
  for (const [node, slot, count, indices, ranges, x,y,z] of [
    [3,"Coloured",11073,31164,[[9973,10249,10638],[10295,10296,10986]],0,-.05,2.19],
    [9,"InteriorA",16327,41235,[[1409,1411,1363]],-.35,.4,-.387],
  ]) {
    const original = new BufferGeometry();
    const position = new Float32BufferAttribute(count*3,3);
    original.setAttribute("position", position);
    original.setIndex(Array.from({length:indices}, (_,i)=>i%32));
    for (const [start,end,first] of ranges) {
      for (let i=start*3;i<end*3;i++) {
        original.index.setX(i,first+i%3);
        position.setXYZ(first+i%3,x,y,z);
      }
    }
    const name = "rNissan_SkylineGTRR34F2_1999"+slot+"_Material1";
    const mesh = new Mesh(original,new MeshStandardMaterial({name}));
    mesh.name = "Object_1373001_"+node;
    const clone = mesh.clone();
    const source = [...original.index.array];
    const release = cleanRoadMarks(clone,"skyline34");
    assert.equal(clone.geometry.index.count,indices);
    for (let i=0;i<indices;i++) {
      const mark = ranges.some(([start,end]) => i>=start*3 && i<end*3);
      assert.equal(clone.geometry.index.getX(i),mark ? source[0] : source[i]);
    }
    assert.deepEqual([...original.index.array], source);
    assert.equal(clone.geometry.attributes.position,position);
    release();
    assert.equal(clone.geometry, original);
    position.setZ(ranges.at(-1)[2],z+.04);
    const undo = cleanRoadMarks(clone,"skyline34");
    assert.equal(clone.geometry, original);
    undo();
  }
});

import test from "node:test";
import assert from "node:assert/strict";
import { BufferGeometry, Float32BufferAttribute, Mesh, MeshStandardMaterial } from "three";
import { cleanRoadMarks } from "../src/vehicles/tools/roadIdentity.ts";

function trim(node, name, size, marks) {
  const g = new BufferGeometry();
  const position = new Float32BufferAttribute(size * 3, 3);
  g.setAttribute("position", position);
  g.setIndex(Array.from({length: size}, (_, i) => i));
  for (const [a,b,x,y,z] of marks) {
    for (let i=a; i<b; i++) position.setXYZ(i,x,y,z);
  }
  const mesh = new Mesh(g, new MeshStandardMaterial({name}));
  mesh.name = "TRIM_GEO_" + node;
  return mesh;
}

test("Mini strips the two wings, side marks, rear letters and grille S without losing surrounding trim", () => {
  for (const [node, name, count, marks] of [
    [1, "Brightwork", 34740, [
      [0,5613,0,.13,-1.83], [5613,11226,0,-.02,1.81], [23070,23703,-.82,.02,.73],
      [23703,24336,.82,.02,.73], [29712,33726,-.45,-.10,-1.81],
    ]],
    [2, "ExteriorBlack", 74775, [[2694,2922,0,.13,-1.83], [2922,3150,0,-.02,1.81]]],
    [3, "BumperTrim", 11637, [[9666,10299,.32,-.16,1.87]]],
  ]) {
    const m = trim(node,name,count,marks);
    const original = m.geometry;
    const instance = m.clone();
    const undo = cleanRoadMarks(instance,"mini");
    assert.deepEqual([...instance.geometry.index.array],
      [...original.index.array].filter(v => !marks.some(([start,end]) => v >= start && v < end)));
    assert.equal(instance.geometry.attributes.position, original.attributes.position);
    assert.equal(original.index.count,count);
    undo();
    assert.equal(instance.geometry,original);
    original.attributes.position.setZ(marks.at(-1)[1]-1,0);
    const restore = cleanRoadMarks(instance,"mini");
    assert.equal(instance.geometry,original);
    restore();
  }
});

test("Mini only removes the red insert draw with all four emblems in place", () => {
  const red = trim(8,"BadgeRed",600,[
    [0,150,-.47,-.1,-1.81], [150,300,.32,-.16,1.87],
    [300,450,-.82,.02,.73], [450,600,.82,.02,.73],
  ]);
  const undo = cleanRoadMarks(red,"mini");
  assert.equal(red.visible,false);
  undo();
  assert.equal(red.visible,true);
  red.geometry.attributes.position.setX(599,.71);
  const restore = cleanRoadMarks(red,"mini");
  assert.equal(red.visible,true);
  restore();
});

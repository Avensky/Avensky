import assert from "node:assert/strict";
import test from "node:test";
import { gardenBrush } from "../src/world/palmGarden.ts";
import { hidePlantProxies, plantPlacements } from "../src/world/palmPlacements.ts";

test("Archived tree silhouettes cannot return on model unload or a tree-only page", () => {
  for (const compact of [false,true]) for (const mixed of [false,true]) {
    const b=gardenBrush(71, compact);
    if (mixed) b.tri(12,[0,0,0],[1,0,0],[0,1,0]);
    b.palm([1,2,3],8);
    b.tree([4,5,6],7);
    const layers=b.finish();
    try {
      const roots=plantPlacements(layers);
      assert.deepEqual(roots.map(p=>[p.kind,p.x,p.y,p.z]),[["palm",1,2,3],["tree",4,5,6]]);
      assert.ok(roots.every(p=>p.radius>0 && p.height>0));
      hidePlantProxies(layers,new Set(roots));
      hidePlantProxies(layers,new Set());
      assert.equal(layers.length,1);
      assert.equal(layers[0].geometry.getAttribute("position").count,mixed?3:0);
      assert.equal(layers[0].geometry.getIndex(),null);
    } finally { for (const l of layers) l.geometry.dispose(); }
  }
});

import assert from "node:assert/strict";
import test from "node:test";
import { gardenBrush } from "../src/world/palmGarden.ts";
import { archiveTreeMeshes, hidePlantProxies, plantPlacements } from "../src/world/palmPlacements.ts";

test("Archived tree silhouettes cannot return on model unload or a tree-only page", () => {
  for (const compact of [false,true]) for (const mixed of [false,true]) {
    const b=gardenBrush(71, compact);
    if (mixed) b.tri(12,[0,0,0],[1,0,0],[0,1,0]);
    b.palm([1,2,3],8);
    b.tree([4,5,6],7);
    const layers=b.finish();
    try {
      const original=new Set(plantPlacements(layers));
      archiveTreeMeshes(layers);
      archiveTreeMeshes(layers);
      const roots=plantPlacements(layers).sort((a,b)=>a.x-b.x);
      assert.deepEqual(new Set(roots),original);
      assert.deepEqual(roots.map(p=>[p.kind,p.x,p.y,p.z]),[["palm",1,2,3],["tree",4,5,6]]);
      assert.ok(roots.every(p=>p.radius>0 && p.height>0));
      hidePlantProxies(layers,new Set(roots));
      hidePlantProxies(layers,new Set());
      assert.equal(layers.reduce((n,l)=>n+l.geometry.getAttribute("position").count,0),mixed?3:0);
      assert.ok(layers.every(l=>l.geometry.getIndex()===null));
    } finally { for (const l of layers) l.geometry.dispose(); }
  }
});

test("Rebasing preserves adjacent brush spans and shared pavement",()=>{
  const b=gardenBrush(73);
  b.tree([1,2,3],6);
  b.bush([2,2,3],1,false);
  b.palm([3,2,3],8);
  b.tri(12,[0,0,0],[1,0,0],[0,1,0]);
  const layers=b.finish();
  try {
    archiveTreeMeshes(layers);
    const roots=plantPlacements(layers);
    const count=()=>layers.reduce((n,{geometry:g})=>n+Math.min(g.getAttribute("position").count,g.drawRange.count),0);
    assert.equal(roots.length,3);
    const before=count();
    assert.ok(before>3);
    hidePlantProxies(layers,new Set(roots));
    assert.equal(count(),3);
    hidePlantProxies(layers,new Set());
    assert.equal(count(),before);
  } finally {for(const l of layers) l.geometry.dispose();}
});

import assert from "node:assert/strict";
import test from "node:test";
import {Triangle,Vector3} from "three";
import plan from "../../avenlab-server/src/world/palmExit4.json" with {type:"json"};
import {exit4Blocks} from "../src/world/palmExit4.ts";
import {exit4Center,exit4PlantHeight} from "../src/world/palmExit4Surface.ts";
import {elevation} from "../src/world/palmNorthGarden.ts";
import {plantPlacements} from "../src/world/palmPlacements.ts";
import {gardenSpecies} from "../src/world/palmVegetation.ts";

test("Both planting beds have continuous soil and exclude every level of pavement",()=>{
  assert.equal(exit4PlantHeight(0,0),undefined);
  for(const face of plan.road)assert.equal(exit4PlantHeight(...exit4Center(face)),undefined);
  // Probe across the seam between the curved ramp bank and bridge fill.
  for(const [w,e,n,s] of [[7412,7455,15438,15455],[7626,7688,15499,15530],[7648,7674,15530,15545]]) {
    for(let x=w;x<=e;x+=2)for(let z=n;z<=s;z+=2)
      assert.ok(Number.isFinite(exit4PlantHeight(x,z)),"missing soil at "+[x,z]);
  }
});

test("Coronado keeps the same mature plants in both ramp interiors across streamed detail changes",()=>{
  const blocks=[...exit4Blocks().values()];
  function planting(full,instances) {
    const layers=blocks.flatMap(page=>page.build(full,instances));
    const sites=plantPlacements(layers).sort((a,b)=>a.x-b.x || a.z-b.z);
    for(const {geometry} of layers)geometry.dispose();
    return sites;
  }
  const plants=planting(true,false);
  blocks.reverse();
  assert.deepEqual(planting(true,true),plants);
  assert.deepEqual(planting(false,true),plants);
  assert.equal(new Set(plants.map(p=>[p.x,p.z].join())).size,plants.length);
  for(const side of [plants.filter(p=>p.x<7500),plants.filter(p=>p.x>7600)]) {
    const kinds=new Set(side.map(gardenSpecies));
    for(const id of ["datePalm","helios","sycamore","agave","laurel","oleander"])assert.ok(kinds.has(id),id);
    assert.ok(side.some(p=>p.kind==="palm" && p.height>12));
    assert.ok(side.some(p=>p.kind==="tree" && p.height>7));
  }

  // Project both levels of asphalt. Check the entire crown plus a margin
  // for the walking surface and shoulders, including between road stations.
  const pavement=plan.road.map(face=>new Triangle(...face.map(([x,,z])=>new Vector3(x,0,z))));
  const root=new Vector3(),nearest=new Vector3();
  for(const {x,y,z,radius} of plants) {
    assert.ok(Math.abs(y-elevation(plan.soil,x,z))<.002,"root off the bank at "+[x,z]);
    // Match the BRZ test over the dirt crest, including full-size foliage.
    if(z>=15494 && z<=15552)assert.ok(Math.abs(x-7659)-radius>=2,"blocked hill at "+[x,z]);
    root.set(x,0,z);
    const margin=(radius+3)**2;
    assert.ok(pavement.every(tri=>root.distanceToSquared(tri.closestPointToPoint(root,nearest))>margin),
      "blocked shoulder at "+[x,z]);
  }
});

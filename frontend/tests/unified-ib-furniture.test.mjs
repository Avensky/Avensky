import test from "node:test";
import assert from "node:assert/strict";
import { furnitureSites, furnitureBatches, padSize } from "../src/world/ibFurniture.ts";
import road from "../../avenlab-server/src/world/ibEighth.json" with {type:"json"};
import plan from "../../avenlab-server/src/world/ibFurniture.json" with {type:"json"};

test("8th furniture batches preserve one site owner and keep access to the walk",()=>{
  const batches=furnitureBatches();
  assert.equal(furnitureSites.length,6);
  assert.equal(new Set(furnitureSites.map(s=>s.id)).size,6);
  assert.equal(Array.from(batches.values()).flat().length,6);
  assert.ok(batches.size<furnitureSites.length);
  for(const model of plan.models)assert.equal(furnitureSites.filter(s=>s.model.kind===model.kind).length,2);
  for(const batch of batches.values()){
    assert.ok(batch.every(s=>s.block===batch[0].block && s.model===batch[0].model));
  }
  for(const site of furnitureSites){
    const {x,y,z,yaw,model}=site;
    const [cx,h]=road.guides[2].find(p=>p[2]===z);
    assert.ok(Math.cos(yaw)*(cx-x)>0);
    assert.ok(Math.abs(x-cx)-padSize[0]/2-3.85-.18>1.5);
    assert.ok(y-h>=.12 && y-h<.16);
    assert.ok(model.size[0]<padSize[0] && model.size[2]<padSize[2]);
    assert.ok(Math.abs(z-15060.43)>12 && Math.abs(z-15462.94)>12);
    assert.ok(road.lamps.every(([u,,v])=>Math.hypot(u-x,v-z)>2));
    assert.ok(furnitureSites.every(o=>site===o || Math.hypot(o.x-x,o.z-z)>2));
  }
});

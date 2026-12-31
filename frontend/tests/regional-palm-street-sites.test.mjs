import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { avenueBrush, palmLampSites } from "../src/world/palmAvenue.ts";
import { gardenBrush } from "../src/world/palmGarden.ts";
import { hidePlantProxies, plantPlacements } from "../src/world/palmPlacements.ts";
import { palmStreetSites } from "../src/world/palmStreetSites.ts";

function draw(t, sites, instances, seed) {
  const g=avenueBrush(), garden=gardenBrush(seed,true);
  g.tri(2,[0,0,0],[0,0,1],[1,0,0]);
  for(const site of sites)site.draw(g,garden,instances);
  // Drawing a recorded site cannot advance an unrelated block's sequence.
  assert.equal(garden.random(),gardenBrush(seed,true).random());
  const layers=g.finish(), anchor=layers[0].geometry;
  t.after(()=>layers.forEach(({geometry})=>geometry.dispose()));
  layers.push(...garden.finish(anchor));
  const lamps=palmLampSites(layers);
  const plants=plantPlacements(layers).sort((a,b)=>a.x-b.x || a.z-b.z);
  if(instances) {
    assert.equal(layers.length,1);
    hidePlantProxies(layers,new Set(plants));
    assert.equal(anchor.getIndex(),null);
    assert.equal(anchor.drawRange.count,Infinity);
    assert.equal(anchor.attributes.position.count,3);
  }
  return {lamps,plants,layers};
}

test("Replaying the compact street brush preserves every lamp and canopy without hidden meshes",t=>{
  const sites=palmStreetSites();
  const direct=draw(t,sites.toReversed(),true,12);
  const original=draw(t,sites,false,97);
  assert.deepEqual(direct.lamps.toReversed(),original.lamps);
  assert.deepEqual(direct.plants,original.plants);
  // Frozen after fitting the north approaches and connectors. An off-by-one in a skipped
  // branch draw moves every subsequent lamp even across street boundaries.
  const digest=value=>createHash("sha256").update(JSON.stringify(value)).digest("hex");
  assert.equal(digest(original.lamps),"4994c10a61079a97f7e117d2657ce473be0d4687e4100c67ece75ebd63d24fbb");
  assert.equal(digest(original.plants),"a1880325bead45874f1fd2e5386e39c587836c7cfd5366407458b02cbcb02b7d");
  const count=original.layers.slice(1).reduce((sum,l)=>sum+l.geometry.attributes.position.count/3,0);
  assert.equal(count,118904);
  const last=draw(t,sites.slice(-1),true,0);
  assert.equal(last.plants.length,2);
  assert.deepEqual(last.lamps,[original.lamps.at(-1)]);
  for(const p of last.plants)assert.ok(original.plants.some(o=>o.x===p.x && o.z===p.z && o.height===p.height));
});

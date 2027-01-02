import test from "node:test";
import assert from "node:assert/strict";
import { Group } from "three";
import { createPalmStreetlights } from "../src/world/palmStreetlights.ts";
import { ibFurnitureInstallations, bindPalmInstallation, ibEighthInstallations } from "../src/world/regionalSurface.ts";
import { eighthBlocks } from "../src/world/ibEighth.ts";
import mesh from "../../avenlab-server/src/world/ibEighth.json" with {type:"json"};

const manifest = {
  map_revision: "60cf963c1bfc50b45c19c9d8dadf60392f7368ac81520fa9ee47d3c4ea159f87",
  manifest_sha256: "d9d4cc503932af299a2be07db0b65a7da645462234b87f99931b7e263dda543f",
  collision_sha256: "3120008244452b3ae9a5c2d899f2563d4e42435ff78ba9e3e4a63b926ee2e14c",
  street_ground: 1,
};
const native = { ...manifest, source: "regional_mixed", exit_5a: true, halted: false };
const extended = { ...native, ib_ground: 1 };


test("8th needs a matching live native deck and ground, even on a cached manifest",()=>{
  const current=bindPalmInstallation(manifest,{native:{...extended,ib_eighth:1}});
  assert.ok(ibEighthInstallations.has(current));
  for(const changes of [{ib_ground:0},{ib_eighth:undefined},{ib_eighth:true},{halted:true}]){
    const old=bindPalmInstallation(current,{native:{...extended,ib_eighth:1,...changes}});
    assert.ok(!ibEighthInstallations.has(old));
  }
});

test("stream each Elm and 8th triangle once and preserve the road at distance",()=>{
  const blocks=eighthBlocks();
  for(const full of [false,true]){
    let count=0;
    for(const block of blocks.values())for(const {geometry} of block.build(full,false)){
      count+=geometry.getAttribute("position").count/3;
      geometry.dispose();
    }
    assert.equal(count,mesh.faces.filter(([layer])=>full || layer!==4).length);
  }
});

test("only matching IB rooms show the solid furniture",()=>{
  const live={...extended,ib_eighth:1,ib_furniture:1};
  const current=bindPalmInstallation(manifest,{native:live});
  assert.ok(ibFurnitureInstallations.has(current));
  for(const changes of [{ib_eighth:0},{ib_furniture:undefined},{ib_furniture:true},{halted:true}]){
    assert.ok(!ibFurnitureInstallations.has(bindPalmInstallation(current,{native:{...live,...changes}})));
  }
});

test("8th lamps stream into one instanced batch and release without ghosts",()=>{
  const root=new Group(),life=new AbortController(),rig=createPalmStreetlights(root,life.signal);
  const cells=[...eighthBlocks().values()].map(b=>[b.key,b.build(true,false)]);
  for(let i=0;i<2;i++){
    for(const [key,layers] of cells)rig.replace(key,layers);
    rig.tick(4338,15230,i*100,0);
    const batches=root.children.filter(o=>o.isInstancedMesh);
    assert.equal(batches.length,1);
    assert.equal(batches[0].count,14);
    for(const [key] of cells)rig.replace(key,[]);
    rig.tick(4338,15230,i*100+50,0);
    assert.equal(batches[0].count,0);
  }
  life.abort();
  assert.equal(root.children.length,0);
  for(const [,layers] of cells)for(const layer of layers)layer.geometry.dispose();
});

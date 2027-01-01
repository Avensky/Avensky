import test from "node:test";
import assert from "node:assert/strict";
import { bindPalmInstallation, ibEighthInstallations } from "../src/world/regionalSurface.ts";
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

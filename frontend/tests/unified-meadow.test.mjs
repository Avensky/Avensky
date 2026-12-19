import test from "node:test";
import assert from "node:assert/strict";
import map from "../../avenlab-server/src/assets/blocks/binational_practice_colliders.json" with {type:"json"};
import {plantingGround} from "../src/worldBuilder/generation/coastalPlanting.ts";
import {regionalMeadow,meadowModels,meadowPath,nearMeadow} from "../src/worldBuilder/generation/regionalMeadow.ts";
import {landCoverAt,waterAt} from "../src/worldBuilder/generation/binationalGeo.ts";
import {hasAssetUrl} from "../src/assets/assetPaths.ts";

const ground=plantingGround(map.authored_layout.objects,true);
const x=228,z=-3572;
function finish(job) {
  let result=job.next();
  assert.equal(result.done,false);
  while(!result.done) result=job.next();
  return result.value;
}

test("Peñasquitos grows only on dry surveyed grassland with bounded, repeatable return visits",()=>{
  const collect=regionalMeadow(ground), full=finish(collect(x,z,34,1650));
  assert.ok(full.length>300 && full.length<=1650);
  assert.deepEqual(new Set(full.map(p=>p.model)),new Set(meadowModels));
  for(const p of full){
    assert.equal(p.y,ground.surface(p.x,p.z));
    assert.equal(landCoverAt(p.x,p.z),30);
    assert.equal(waterAt(p.x,p.z),false);
    assert.equal(ground.blocked(p.x,p.y,p.z,p.size),false);
    assert.ok(Math.hypot(x-p.x,z-p.z)<=34);
  }
  const partial=collect(x+8,z,34,1650);
  partial.next();
  const fast=finish(collect(x,z,17,300));
  assert.ok(fast.length>0 && fast.length<=300);
  assert.deepEqual(finish(collect(0,0,17,300)),[]);
  assert.equal(nearMeadow(0,0,34),false);
  assert.deepEqual(finish(collect(x,z,34,1650)),full);
});

test("housing, paving and missing ground stay bare, incomplete releases omit the optional layer",()=>{
  assert.deepEqual(finish(regionalMeadow(ground)(503,-3373,17,300)),[]);
  assert.deepEqual(finish(regionalMeadow({...ground,blocked:()=>true})(x,z,17,300)),[]);
  assert.deepEqual(finish(regionalMeadow({...ground,surface:()=>undefined})(x,z,17,300)),[]);
  const release={id:"test",paths:{}};
  for(const name of meadowModels){
    assert.equal(hasAssetUrl(meadowPath(name),release),false);
    release.paths[meadowPath(name)]=true;
  }
  assert.ok(meadowModels.every(m=>hasAssetUrl(meadowPath(m),release)));
});

test("grassland windows also populate both mountain districts and Baja",()=>{
  const collect=regionalMeadow(ground);
  for(const [x,z] of [[-1170,-1697],[2114,-546],[2190,3010]]){
    assert.ok(nearMeadow(x,z,30));
    const plants=finish(collect(x,z,30,300));
    assert.ok(plants.length>0 && plants.length<=300,"empty window at "+[x,z]);
    for(const p of plants){
      assert.equal(landCoverAt(p.x,p.z),30);
      assert.equal(waterAt(p.x,p.z),false);
    }
  }
});

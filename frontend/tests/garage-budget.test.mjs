import test from "node:test";
import assert from "node:assert/strict";
import {softwareGarage,softwareDpr} from "../src/game/preview/garageBudget.ts";
import {collectGarageFixtures} from "../src/game/preview/garageFixtures.ts";
import {BoxGeometry,Group,Mesh,MeshStandardMaterial} from "three";
import {mergeGeometries} from "three/addons/utils/BufferGeometryUtils.js";

test("only software renderers use the bounded drawing buffer",()=>{
  for(const [name,limited] of [["ANGLE (Google, Vulkan SwiftShader Device)",true],["llvmpipe",true],["AMD Radeon",false],["WebGL",false]]){
    let calls=0;
    const renderer={getContext(){calls++;return {getExtension:()=>null,getParameter:()=>name}}};
    assert.equal(softwareGarage(renderer),limited);
    assert.equal(softwareGarage(renderer),limited);
    assert.equal(calls,1);
  }
  assert.equal(softwareDpr(640,480),1);
  assert.ok(softwareDpr(2048,1009)**2*2048*1009<=900001);
});
test("a 12-bulb bank keeps all glow quads and only one light on software",()=>{
  const root=new Group();root.name="Cube.001";
  const boxes=Array.from({length:12},(_,i)=>new BoxGeometry(.1,.1,.1).translate(i,1,2));
  const mesh=new Mesh(mergeGeometries(boxes),new MeshStandardMaterial({name:"LIGHT",emissive:0xffffff}));
  root.add(mesh);
  for(const limited of [true,false]){
    const fixtures=collectGarageFixtures(root,limited);
    assert.equal(fixtures.lights.children.filter(c=>c.isPointLight).length,limited?1:12);
    assert.equal(fixtures.lights.children.find(c=>c.isInstancedMesh).count,12);
    fixtures.dispose();
  }
  mesh.geometry.dispose();mesh.material.dispose();boxes.forEach(g=>g.dispose());
});

import {garageContextAvailable} from "../src/game/preview/garageBudget.ts";
test("the garage rejects missing, blocked and lost WebGL before renderer setup",()=>{
  for(const getContext of [()=>null,()=>{throw Error("blocked")},()=>({isContextLost:()=>true})])
    assert.equal(garageContextAvailable({getContext}),false);
  assert.equal(garageContextAvailable({getContext:type=>type==="webgl2"&&{isContextLost:()=>false}}),true);
});

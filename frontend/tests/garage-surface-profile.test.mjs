import {test} from "node:test";
import assert from "node:assert/strict";
import {MeshStandardMaterial,Texture,ShaderLib} from "three";
import {frontCover,clearLamp,finishBareRim,finishWheel,missingWheelFinish} from "../src/vehicles/tools/fleetFinish.ts";
import {garageSurfaces} from "../src/vehicles/tools/garageSurfaces.ts";

test("only the front cover gets optical glass",()=>{
  for(const [id,name] of [["sierra","glass_clear"],["landcruiser","lamp_glass"],["mini","HeadlightLens"]]){
    const m=new MeshStandardMaterial({name});
    assert.ok(frontCover(id,m,"LAMPS_GEO"));
    assert.equal(frontCover(id,m,"tail_light"),false);
    clearLamp(m);
    assert.equal(m.depthWrite,false);
    assert.equal(m.opacity,.14);
    m.map=new Texture();
    assert.equal(frontCover(id,m,"LAMPS_GEO"),false);
  }
});
test("bare rims share a grain texture but separate colors, tires and maps are preserved",()=>{
  const a=new MeshStandardMaterial({name:"Rim"});
  const b=new MeshStandardMaterial({name:"rim_face",color:0x434343});
  assert.equal(missingWheelFinish(a,"wheel"),"alloy");
  finishWheel(a,"alloy");finishBareRim(b);
  assert.ok(a.roughnessMap);
  const shader={...ShaderLib.standard,uniforms:{}};
  a.onBeforeCompile(shader,{});
  assert.match(shader.vertexShader,/alloyPosition=position/);
  assert.match(shader.fragmentShader,/fwidth\(brushing\)/);
  assert.equal(a.roughnessMap,b.roughnessMap);
  assert.equal(b.color.getHex(),0x434343);
  const painted=new MeshStandardMaterial({name:"rim",map:new Texture()});
  finishBareRim(painted);assert.equal(painted.roughnessMap,null);
  assert.equal(missingWheelFinish(painted,"wheel"),undefined);
  assert.equal(missingWheelFinish(new MeshStandardMaterial({name:"tire"}),"tread"),"rubber");
});
test("packed garage finishes keep distinct shader programs and axle and optical calibration",()=>{
  const keys=new Set();
  for(const layer of ["glass","trim","blower"]){
    const m=new MeshStandardMaterial();
    garageSurfaces(m,"charger70",layer);
    const shader={...ShaderLib.standard,uniforms:{}};
    m.onBeforeCompile(shader,{});
    keys.add(m.customProgramCacheKey());
    assert.equal(shader.uniforms.opticalCenter.value.w,2.4135);
    assert.equal(shader.uniforms.axleCenters.value.y,1.631879);
    assert.match(shader.fragmentShader,/surfacePoint/);
    assert.match(shader.vertexShader,/surfacePoint=position/);
  }
  assert.equal(keys.size,3);
});

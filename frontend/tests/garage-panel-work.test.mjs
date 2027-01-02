import assert from "node:assert/strict";
import test from "node:test";
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Texture } from "three";
import { mountWeave } from "../src/vehicles/cosmetics/carbonWeave.ts";
import { workPanels } from "../src/vehicles/cosmetics/workPanel.ts";
import { applyWorkPrint } from "../src/vehicles/cosmetics/workPrint.ts";

function fixture() {
  const root=new Group();
  function box(name,w,h,l,y,z){
    const mesh=new Mesh(new BoxGeometry(w,h,l), new MeshStandardMaterial({name}));
    mesh.position.set(0,y,z);
    root.add(mesh);
    return mesh;
  }
  const body=box("body",2.5,2.8,10,1.8,0);
  const window=box("glass",2.54,1.2,9.9,2.6,0);
  const tire=box("tire",2.8,1.2,1.6,.6,-3);
  const door=box("window",2.6,3,1,1.8,2.5);
  return {root,body,window,tire,door};
}
function compile(material) {
  const shader={uniforms:{},vertexShader:"#include <begin_vertex>",
    fragmentShader:"#include <color_fragment>\n#include <roughnessmap_fragment>"};
  material.onBeforeCompile(shader,{});
  return shader;
}
test("trial prints stay on the clear band between wheels, windows and door glass",()=>{
  const {root,body,window,tire,door}=fixture();
  const original=root.children.map(m=>m.material);
  root.scale.setScalar(.24);root.rotation.y=.75;root.position.x=35;
  const panels=workPanels(root,"stage-city-bus");
  assert.equal(panels.length,2);
  for (const panel of panels) {
    assert.equal(panel.mesh,body);
    assert.ok(panel.center.y+panel.height/2<2);
    assert.ok(panel.center.z-panel.width/2> -2.21);
    assert.ok(panel.center.z+panel.width/2<2.01);
  }
  const texture=new Texture();
  const clear=applyWorkPrint(panels,texture,"rodeo-rose","centerpiece");
  assert.notEqual(body.material,original[0]);
  assert.deepEqual([window.material,tire.material,door.material],original.slice(1));
  const shader=compile(body.material);
  assert.equal(shader.uniforms.workTexture.value,texture);
  assert.ok(shader.uniforms.workPatch1);
  clear();clear();
  assert.deepEqual(root.children.map(m=>m.material),original);
});
test("an inward-facing cargo skin inside the depth gate stays unprinted",()=>{
  const {root,body}=fixture();
  root.children.forEach(mesh=>mesh.position.x=5);
  const [right,left]=workPanels(root,"stage-van");
  // Both panels sit at positive X on an off-center donor. The measured side
  // selects the exterior, even if the interior also faces the camera.
  assert.ok(left.center.x>0 && right.center.x>0);
  const original=body.material, texture=new Texture();
  for(const panels of [[left],[right],[left,right],[right,left]]){
    const clear=applyWorkPrint(panels,texture,"rodeo-rose","centerpiece");
    const {fragmentShader,uniforms}=compile(body.material);
    assert.deepEqual(uniforms.workSides.value,[panels[0].side,panels[1]?.side ?? 0]);
    assert.ok(fragmentShader.includes("cross(dFdx(workPoint),dFdy(workPoint)).x"));
    for(const i of panels.keys()){
      assert.ok(fragmentShader.includes(`if (workFacing*workSides[${i}] <= 0.0) mask = 0.0;`));
    }
    clear();
    assert.equal(body.material,original);
  }
  texture.dispose();
});
test("unfitted, transparent and motorcycle shells never acquire trial graphics",()=>{
  const {root,body}=fixture();
  assert.deepEqual(workPanels(root,"stage-motorcycle"),[]);
  assert.deepEqual(workPanels(root,"brz"),[]);
  body.material.transparent=true;
  assert.deepEqual(workPanels(root,"stage-city-bus"),[]);
  body.material.transparent=false;
  body.name="ExcavatorBoom";
  assert.deepEqual(workPanels(root,"stage-zbl-excavator"),[]);
});
test("the same design scales up on continuous freight panels",()=>{
  const {root,body}=fixture();
  const bus=workPanels(root,"stage-city-bus")[0];
  root.clear().add(body);
  const trailer=workPanels(root,"stage-semi-truck-white-trailer")[0];
  assert.ok(Math.abs(trailer.center.z)<.09);
  assert.ok(trailer.height>bus.height && trailer.width>bus.width);
});
test("weave is gated by the saved pigment and restores previous shader hooks",()=>{
  const {root,body,window}=fixture();
  const old=body.material.onBeforeCompile, glass=window.material.onBeforeCompile;
  const weave=mountWeave(root,"brz");
  const shader=compile(body.material);
  assert.equal(shader.uniforms.avWeave.value,false);
  weave.update({roofColor:"#292E34"});
  assert.equal(shader.uniforms.avWeave.value,true);
  assert.match(shader.fragmentShader,/fwidth/);
  assert.equal(window.material.onBeforeCompile,glass);
  weave.update({});
  assert.equal(shader.uniforms.avWeave.value,false);
  weave.dispose();
  assert.equal(body.material.onBeforeCompile,old);
});

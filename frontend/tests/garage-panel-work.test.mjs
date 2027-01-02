import assert from "node:assert/strict";
import test from "node:test";
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Raycaster, Texture, Vector3 } from "three";
import { mountWeave } from "../src/vehicles/cosmetics/carbonWeave.ts";
import { workPanels } from "../src/vehicles/cosmetics/workPanel.ts";
import { applyWorkPrint, servicePatch } from "../src/vehicles/cosmetics/workPrint.ts";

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

import { workServices, workChoice, serviceAspect } from "../src/vehicles/cosmetics/workServices.ts";
import fleet from "../../avenlab-server/src/assets/regional-work-fleet.json" with {type:"json"};

const hosts = {
  "stage-van":["water-service","public-works","parcel-delivery","plumbing","pest-control"],
  "stage-heavy-truck-03":["public-works"],
  "stage-garbage-truck":["sanitation"],
};

test("service artwork stays on its admitted hosts and restores the prior print and crop",()=>{
  const art={art:"rodeo-rose",crop:"diamond"};
  for (const [host,options] of Object.entries(hosts)){
    assert.ok(fleet.includes(host));
    assert.deepEqual(workServices(host).map(s=>s.id),options);
    for(const {id,label,url} of workServices(host)){
      assert.ok(decodeURIComponent(url).includes(label.toUpperCase()));
      const selected=workChoice(host,{...art,service:id});
      assert.deepEqual(selected,{...art,service:id});
      assert.deepEqual(workChoice(host,JSON.parse(JSON.stringify(selected))),selected);
      assert.deepEqual(workChoice(host,{...selected,service:undefined}),art);
      assert.deepEqual(workChoice("stage-city-bus",selected),art);
    }
  }
  assert.deepEqual(workChoice("stage-van",{service:"sanitation"}),{art:"",crop:"centerpiece"});
  assert.deepEqual(workChoice("stage-van",{service:"https://example.com"}),workChoice(""));
  assert.deepEqual(workChoice("stage-van",{service:"water-service"}),{...workChoice(""),service:"water-service"});
  // Sprinter remains a trial cosmetic host outside the regional fleet.
  assert.equal(fleet.includes("review-sprinter-2006"),false);
  assert.deepEqual(workServices("review-sprinter-2006").map(s=>s.id),["electrician","hvac"]);
  assert.deepEqual(workServices("stage-city-bus"),[]);
});

test("a service needs opposite panels and reads left to right on both, without changing a second copy",()=>{
  const {root,body}=fixture(), other=root.clone(true), stock=body.material;
  const panels=workPanels(root,"stage-van"),mark=workServices("stage-van")[0];
  const texture=new Texture();
  for(const invalid of [[panels[0]],[panels[0],panels[0]]]){
    applyWorkPrint(invalid,texture,"","centerpiece",mark);
    assert.equal(body.material,stock);
  }
  const restore=applyWorkPrint(panels,texture,"","centerpiece",mark);
  assert.notEqual(body.material,stock);
  assert.equal(other.children[0].material,stock);
  const shader=compile(body.material);
  for(const [i,panel] of panels.entries()){
    const span=shader.uniforms["workPatch"+i].value[3];
    assert.equal(Math.sign(span),panel.side);
    assert.ok(Math.abs(span)<panel.width && Math.abs(span)/serviceAspect<panel.height);
    assert.ok(shader.fragmentShader.includes("-p.z/workPatch"+i+".w"));
  }
  restore();restore();
  assert.equal(body.material,stock);
});

// Optional exact geometry check. Use the same private directory as garage-wheel-axes.
if (process.env.AVENSKY_TRIAL_VEHICLES) for (const host of Object.keys(hosts)) {
  test(host+" service artwork clears the actual moving equipment",async()=>{
    const {readFile}=await import("node:fs/promises");
    const {join}=await import("node:path");
    const {loadVehicleGeometry}=await import("../scripts/load-vehicle-geometry.mjs");
    const {prepareTrialSurfaces}=await import("../src/vehicles/tools/trialSurfaces.ts");
    const {serviceEquipment}=await import("../src/vehicles/tools/serviceEquipment.ts");
    const bytes=await readFile(join(process.env.AVENSKY_TRIAL_VEHICLES,"traffic",host.slice(6)+".glb"));
    const {scene:root}=await loadVehicleGeometry(bytes);
    root.updateMatrixWorld(true);
    const undo=prepareTrialSurfaces(host,root);
    const panels=workPanels(root,host);
    assert.deepEqual(panels.map(p=>p.side),[1,-1]);
    const rig=serviceEquipment(host,root);
    if(host!=="stage-van")assert.ok(rig);
    const ray=new Raycaster();
    for(const pose of rig?[0,.5,1]:[0]){
      rig?.set(pose);
      root.updateMatrixWorld(true);
      for(const panel of panels){
        const {side,mesh}=panel;
        const {center,span:signed,slope}=servicePatch(panel);
        const span=Math.abs(signed);
        assert.ok(span>.8);
        for(let i=0;i<24;i++)for(let j=0;j<12;j++){
          ray.set(new Vector3(4*side,center.y+((j+.5)/12-.5)*span/serviceAspect,
            center.z+((i+.5)/24-.5)*span),new Vector3(-side,0,0));
          const hit=ray.intersectObject(root,true).find(h=>h.object.visible);
          assert.ok(hit?.object===mesh && Math.abs(hit.point.x-center.x-slope*(hit.point.y-center.y))<.035);
        }
      }
    }
    rig?.reset();undo();
  });
}

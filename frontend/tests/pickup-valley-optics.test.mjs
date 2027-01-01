import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial,
  SpotLight, Texture } from "three";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { VehicleFlags } from "../src/store/input/protocol/inputMasks.ts";
import { valleyId } from "../src/vehicles/valley/optics.ts";
import { bindLampFit, fittedBeamHeight, fittedBeamMounts } from "../src/vehicles/tools/completeRoadLamps.ts";
import { applyHeadlightBeam } from "../src/vehicles/tools/headlightBeam.ts";
import { auditReviewLamps } from "../src/vehicles/tools/reviewLamps.ts";
import { prepareReviewLampDraw } from "../src/vehicles/tools/reviewLampDraw.ts";
import { SERVICE_BRAKE_LAMP } from "../src/vehicles/tools/roadLensData.ts";
import { bindFocus } from "../src/vehicles/lightbody/runtime.mjs";

// Synthetic four-corner rig. Each side shares front and rear turn material.
// Keep the real atlas and its authored projector coordinates in the GLB.
function fixture() {
  const root = new Group(), atlas = new Texture();
  const make = (role, pairs) => {
    const xyz = [], uv = [], index = [];
    for (const [x,z] of pairs) {
      const i = xyz.length / 3;
      xyz.push(x,1,z,x+.1,1,z,x,1.1,z);
      uv.push(.1,.1,.2,.1,.1,.2);
      index.push(i,i+1,i+2);
    }
    const g = new BufferGeometry();
    g.setAttribute("position",new Float32BufferAttribute(xyz,3));
    g.setAttribute("uv",new Float32BufferAttribute(uv,2));
    g.setIndex(index);
    const mesh = new Mesh(g,new MeshStandardMaterial({name:role,map:atlas}));
    mesh.name = role;
    root.add(mesh);
    return mesh;
  };
  make("low", [[1,2],[-1,2]]).material.userData.lampLayout =
    Array.from({length:8}, () => [1,1,2,2]);
  make("stop", [[1,-2],[-1,-2]]);
  make("reverse", [[1,-2],[-1,-2]]);
  make("turnL", [[1,2],[1,-2]]);
  make("turnR", [[-1,2],[-1,-2]]);
  make("beaconL", [[1,2]]);
  return root;
}

function checkDraw(root) {
  const original = [];
  root.traverse(m => { if (m.isMesh) original.push([m,m.material,m.geometry]); });
  const result = auditReviewLamps(valleyId,root);
  assert.ok(result?.ok && result.headlights > 0 && result.brakes > 0);
  const draw = prepareReviewLampDraw(valleyId,root);
  assert.ok(draw);
  const {geometry,material} = draw.mesh;
  const attr = geometry.attributes.lampState;
  const before = material.uniforms.lensAtlas.value;
  assert.ok(before.isTexture);
  let lost = false;
  before.addEventListener("dispose", () => { lost = true; });
  const F = VehicleFlags;
  for (const [flags,cluster,t,back,expected] of [
    [F.HEADLIGHTS,0,0,false,[1,0,0,0]],
    [F.BLINKER_LEFT,8,.1,false,[2,0,2,0]],
    [F.BLINKER_LEFT,0,.65,false,[0,0,1,0]],
    [F.BLINKER_RIGHT,SERVICE_BRAKE_LAMP,.35,true,[0,1,0,2]],
    [F.HAZARDS,0,.1,false,[0,0,2,2]],
    [F.HAZARDS,0,.6,false,[0,0,1,1]],
    [0,0,0,true,[0,0,0,0]],
    [0,0,0,false,[0,0,0,0]],
  ]) {
    draw.update(flags,cluster,t,back);
    assert.deepEqual([...attr.array],expected);
    assert.equal(material.uniforms.reversePower.value,Number(back));
    assert.equal(draw.mesh.visible,Boolean(back || expected[0] || expected[1] || expected[2]===2 || expected[3]===2));
    const version = attr.version;
    draw.update(flags,cluster,t,back);
    assert.equal(attr.version,version);
  }
  const release = bindLampFit("valley-view",valleyId,geometry,0,root.position);
  const mounts = fittedBeamMounts("valley-view",valleyId);
  assert.equal(mounts.length,2);
  assert.ok(mounts[0][0]<0 && mounts[1][0]>0 && mounts.every(p=>p[2]>0));
  assert.equal(fittedBeamMounts("valley-view","different-model"),undefined);
  root.position.y+=.05;
  assert.equal(fittedBeamHeight("valley-view",valleyId),root.position.y);
  release();
  assert.equal(fittedBeamMounts("valley-view",valleyId),undefined);
  draw.dispose();
  assert.equal(lost,false);
  for(const [m,mat,g] of original){
    assert.equal(m.material,mat);
    assert.equal(m.geometry,g);
  }
}

test("Valley garage and drive share the same isolated lamp states and ride-following mounts",()=>{
  const model = fixture();
  const parent = new Group();
  parent.position.set(5,1,3);
  parent.rotation.y = 1;
  parent.add(model);
  model.position.y=.07;
  checkDraw(model);
});

test("Missing lens metadata, mixed atlases and collapsed UVs cannot light unrelated surfaces",()=>{
  for (const change of [
    m=>{ delete m.getObjectByName("low").material.userData.lampLayout; },
    m=>{ m.getObjectByName("turnL").material.map=new Texture(); },
    m=>{ m.getObjectByName("stop").geometry.attributes.uv.array.fill(0); },
    m=>{ m.getObjectByName("reverse").visible=false; },
    m=>{ m.getObjectByName("turnR").position.x=2; },
  ]) {
    const model=fixture();
    change(model);
    assert.equal(prepareReviewLampDraw(valleyId,model),undefined);
  }
});

test("Valley road beams change focus and restore their original light maps",()=>{
  const lights = [new SpotLight(0xffffff,100,10),new SpotLight(0xffffff,100,10)];
  const rig=bindFocus(lights);
  rig.apply(true,false);
  const low=lights[0].map;
  for(const light of lights) applyHeadlightBeam(light,true,false);
  rig.apply(true,true);
  for(const light of lights){
    applyHeadlightBeam(light,true,true);
    assert.notEqual(light.map,low);
    assert.ok(light.intensity>100&&light.distance>10);
    applyHeadlightBeam(light,false,false);
    assert.equal(light.intensity,0);
    assert.equal(light.distance,10);
  }
  rig.dispose();
  for(const light of lights)assert.equal(light.map,null);
});

test("Released Valley GLB supplies complete independent lenses",{
  skip:!process.env.AVENSKY_VALLEY_GLB,
},async()=>{
  const {scene}=await loadVehicleGeometry(await readFile(process.env.AVENSKY_VALLEY_GLB));
  checkDraw(scene.clone(true));
});

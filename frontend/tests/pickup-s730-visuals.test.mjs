import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, ShaderLib, Texture, Uint8BufferAttribute,
} from "three";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { measureS730Lamps, s730BeamMounts, s730LensMaterial } from "../src/vehicles/s730/optics.ts";
import { prepareS730Surfaces } from "../src/vehicles/s730/surfaces.ts";

function mesh(name,material) {
  return Object.assign(new Mesh(new BufferGeometry(),new MeshStandardMaterial({name:material})),{name});
}

test("S730 trims cabin glass and lenses independently and follows the detached steering carrier",()=>{
  const root=new Group(), steering=new Group();
  const window=mesh("Body_windowglass","windowglass"), lens=mesh("Body_redglass","redglass");
  const mirror=mesh("Body_mirror","mirror"), paint=mesh("Body_carpaint","carpaint");
  const unrelated=mesh("RearLinks_black","black"), cap=mesh("Wheel_FR_black","black");
  const rubber=mesh("Wheel_FL_tire","tire"), cab=mesh("Body_interior","interior");
  cap.material=unrelated.material;
  root.add(window,lens,mirror,paint,unrelated,cab);
  steering.add(cap,rubber);
  rubber.material.map=new Texture();
  rubber.geometry.setAttribute("position",new Float32BufferAttribute([0,.51,0],3));
  rubber.geometry.setAttribute("uv",new Float32BufferAttribute([.75,.25],2));
  cab.geometry.setAttribute("position",new Float32BufferAttribute([0,0,0],3));
  cab.geometry.setAttribute("color",new Float32BufferAttribute([1,1,1],3));
  cab.material.vertexColors=true;
  const originals=[...root.children,...steering.children].map(m=>[m,m.material]);
  const restore=prepareS730Surfaces(root,steering,root);
  assert.equal(window.material.userData.cabinWindow,true);
  assert.equal(lens.material.userData.cabinWindow,undefined);
  assert.ok([window,lens].every(m=>m.material.transparent && !m.material.depthWrite && m.material.forceSinglePass));
  assert.equal(mirror.material.userData.mirrorFace,true);
  assert.notEqual(cap.material,unrelated.material);
  assert.match(rubber.material.customProgramCacheKey(),/s730-tireF/);
  for(const [m,source] of originals) {
    if([paint,unrelated,cab].includes(m)) assert.equal(m.material,source);
    if(m===rubber) assert.equal(m.material.map,source.map);
  }
  restore();
  for(const [m,source] of originals) assert.equal(m.material,source);
  cab.geometry.setAttribute("_avpart",new Uint8BufferAttribute([7,0,0,0],4));
  const reset=prepareS730Surfaces(root);
  const shader={...ShaderLib.standard};
  cab.material.onBeforeCompile(shader);
  assert.match(shader.vertexShader,/vCabPart=_avpart.x/);
  assert.match(shader.fragmentShader,/needleMask/);
  reset();
});

test("S730 overlays require the complete projector, marker, turn and rear circuits",()=>{
  const partial=new Group().add(mesh("Body_low","low"),mesh("Body_stop","stop"));
  assert.equal(measureS730Lamps(partial),undefined);
  assert.equal(s730LensMaterial(new BufferGeometry()),undefined);
  assert.ok(s730BeamMounts[0][0]<0 && s730BeamMounts[1][0]>0);
});

test("S730 fitted surfaces remain local and all twelve lamp slots keep their measured banks",{
  skip:!process.env.AVENSKY_S730_GLB,
},async()=>{
  const {scene}=await loadVehicleGeometry(await readFile(process.env.AVENSKY_S730_GLB));
  const root=scene.clone();
  const owners=[];
  root.traverse(m=>{if(m.isMesh)owners.push([m,m.material,m.geometry]);});
  const restore=prepareS730Surfaces(root);
  assert.equal(owners.filter(([m,mat])=>m.material!==mat).length,18);
  assert.equal(owners.filter(([m])=>m.material.userData.cabinWindow).length,1);
  for(const [m,original,g] of owners) {
    assert.equal(m.geometry,g);
    assert.equal(scene.getObjectByName(m.name).material,original);
    if(m.material.name==="tire") {
      assert.ok(m.material.map);
      assert.equal(m.material.map,original.map);
      assert.equal(g.attributes.uv.count,g.attributes.position.count);
    }
  }
  root.rotation.y=.4;
  root.position.set(-30,5,210);
  const {geometry,headlights,brakes}=measureS730Lamps(root);
  assert.equal(headlights,166);
  assert.equal(brakes,2352);
  assert.equal(geometry.index.count/3,11476);
  assert.equal(new Set(geometry.attributes.lensRole.array).size,14);
  const material=s730LensMaterial(geometry);
  assert.equal(material.uniforms.reversePower.value,0);
  assert.equal(material.depthWrite,false);
  const fixture=root.getObjectByName("Body_marker");
  fixture.visible=false;
  assert.equal(measureS730Lamps(root),undefined);
  fixture.visible=true;
  root.getObjectByName("Body_turnL").position.x-=2;
  assert.equal(measureS730Lamps(root),undefined);
  material.dispose();
  geometry.dispose();
  restore();
  for(const [m,original] of owners) assert.equal(m.material,original);
});

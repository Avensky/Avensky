import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial,
  NoColorSpace, ShaderLib, SRGBColorSpace, Texture } from "three";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { fitSupra98Surfaces } from "../src/vehicles/tools/supra98Surfaces.ts";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";

function component(name, material, verts, count) {
  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute(new Float32Array(verts*3),3));
  geo.setAttribute("uv", new Float32BufferAttribute(new Float32Array(verts*2),2));
  geo.setIndex(Array(count).fill(0));
  const mesh = new Mesh(geo,new MeshStandardMaterial({name:material}));
  mesh.name=name;
  return mesh;
}
function program(mesh) {
  const shader={...ShaderLib.standard, uniforms:{}};
  mesh.material.onBeforeCompile(shader);
  return shader;
}
function checkMaps(mesh, role) {
  const {map, normalMap} = mesh.material;
  assert.equal(map.name, "A80 "+role+" albedo");
  assert.equal(map.colorSpace,SRGBColorSpace);
  assert.equal(normalMap.colorSpace,NoColorSpace);
  assert.ok(new Set(map.image.data).size > 20);
  assert.ok(new Set(normalMap.image.data).size > 20);
  assert.equal(map.image.width,normalMap.image.width);
  assert.ok(map.generateMipmaps && normalMap.generateMipmaps);
  assert.match(program(mesh).vertexShader,/vMapUv = vNormalMapUv/);
}

test("A80 shares mapped wheel relief, preserves authored surfaces and undoes only its own work",()=>{
  const a = component("wheel004","wheel.0",1200,4824);
  const b = component("wheel005","wheel.0",1200,4824);
  const rim = component("wheel005_1","wheel.1",4671,12354);
  const donor = component("wheel006","wheel.0",1200,4824);
  donor.material.roughnessMap=new Texture();
  const saved=[a,b,rim,donor].map(m=>m.material);
  const root=new Group().add(a,b,rim,donor);
  const release=fitSupra98Surfaces(root);
  checkMaps(a,"rubber"); checkMaps(rim,"rim");
  assert.equal(a.material,b.material);
  assert.notEqual(a.material.map,rim.material.map);
  assert.equal(donor.material,saved[3]);
  release();
  [a,b,rim,donor].forEach((m,i)=>assert.equal(m.material,saved[i]));
});

test("red and amber reflectors sample shadowed spotlights only, independently of lamp power",()=>{
  const signal=component("bumper_f0001_2","Toyota_Supra_Light_2",191,330);
  const marker=component("body002_2","Toyota_Supra_Light_2",90,162);
  const head=component("head_light001_1","Toyota_Supra_Light_2",2172,7470);
  const release=fitSupra98Surfaces(new Group().add(signal,marker,head));
  for(const mesh of [signal,marker]){
    const {fragmentShader:f}=program(mesh);
    const gain=f.indexOf("dot(geometryViewDir, directLight.direction)");
    assert.ok(f.indexOf("getSpotLightInfo(")>0);
    assert.ok(f.indexOf("getShadow(")>f.indexOf("getSpotLightInfo("));
    assert.ok(gain>f.indexOf("getShadow(") && gain<f.indexOf("getDirectionalLightInfo("));
    assert.equal(f.split("reflectedLight.directDiffuse += diffuseColor.rgb * directLight.color").length,2);
  }
  assert.match(program(head).fragmentShader,/#include <lights_fragment_begin>/);
  release();
});

test("all four installed wheels and all interior surfaces use the matching maps",async t=>{
  const bytes = await readFile(new URL("../public/models/vehicles/land/sports-cars/supra-1998/model.glb",import.meta.url));
  if (bytes.toString("ascii",0,4) !== "glTF" && process.env.REQUIRE_GARAGE_GLB !== "1") return t.skip("Install A80");
  const {scene}=await loadVehicleGeometry(bytes);
  const release=prepareTrialSurfaces("stage-supra-1998",scene);
  for(const name of ["int","stiv_r34_steering_wheel","door_lf_ok001","door_rf_ok001"])
    checkMaps(scene.getObjectByName(name),"cabin");
  for(const name of ["wheel004","wheel005","wheel006","wheel007"]){
    checkMaps(scene.getObjectByName(name),"rubber");
    checkMaps(scene.getObjectByName(name+"_1"),"rim");
  }
  assert.equal(scene.getObjectByName("int_2").material.map,null);
  release();
});

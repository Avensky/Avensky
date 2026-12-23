import test from "node:test";
import assert from "node:assert/strict";
import {Group, Mesh, MeshStandardMaterial, Texture} from "three";
import {normalizedRoad, roadMetadata, isFleetGround} from "../src/vehicles/stagingTestVehicles.ts";
import {prepareTrialSurfaces} from "../src/vehicles/tools/trialSurfaces.ts";
import {applyTrialPaint, finishes} from "../src/vehicles/cosmetics/trialFinish.ts";

const cars = [
  ["trueno-ae86-project-d","Mesa 86",8,"sprinter:MAT__AE86_Carpaint_004",2],
  ["camry-stock-car-nascar-2015","Mission 500",1,"camry:Vehicle_Exterior_mm_ext1",0],
  ["bmw-m3-e46-gtr-2005","Palomar R",3,"m:MAT_Carpaint_Blue1",12],
  ["supra-jza80-bomex","Solana GT",17,"T:Toyota_SupraMKIVF1_1994TexturedA_Material1",5],
  ["supra-jza80-versus","Solana GT-S",20,"supra:FnF_SupraMKIVF2_1994Paint_Material1",4],
  ["corvette-stingray-harlows","Torrey V8",9,"Main_Decal",19]
];
for (const [key,label,panel,name,badge] of cars) test(label+" keeps its road profile and reversible finish",()=>{
  const id = "review-"+key;
  const car = normalizedRoad.find(v=>v.id===id);
  assert.equal(car.label,"Avensky "+label);
  assert.equal(roadMetadata.get(id).make,"Avensky");
  assert.ok(isFleetGround(car) && car.mass>0 && car.maxSpeed>0 && car.frontAxle>car.rearAxle);
  const root = new Group();
  function part(slot, name) {
    const source = new MeshStandardMaterial({map:new Texture()});
    source.name = name;
    source.userData.avenlab = {id:"material_"+slot};
    const mesh = new Mesh(undefined,source);
    root.add(mesh);
    return [mesh,source];
  }
  const [body,original] = part(panel,name);
  const [logo,shared] = part(badge,"Badges");
  const undo = prepareTrialSurfaces(id,root);
  const stock = body.material;
  assert.equal(stock.map,null);
  assert.ok(original.map && shared.visible);
  if (badge===19) assert.equal(logo.material.visible,false);
  else {
    const shader = {fragmentShader:"#include <map_fragment>"};
    logo.material.onBeforeCompile(shader);
    assert.match(shader.fragmentShader,/fract\(vMapUv\)/);
    if (badge===0) assert.match(shader.fragmentShader,/discard;/);
    assert.equal(logo.material.map,shared.map);
  }
  for (const finish of Object.keys(finishes)) {
    const reset=applyTrialPaint(root,id,{finish,color:"#cc7711"});
    assert.equal(body.material.color.getHex(),0xcc7711);
    reset();
    assert.equal(body.material,stock);
  }
  undo();
  assert.equal(body.material,original);
  assert.equal(logo.material,shared);
});

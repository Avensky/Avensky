import test from "node:test";
import assert from "node:assert/strict";
import { Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, ShaderLib, Texture } from "three";
import { stagingTestVehicle, roadMetadata } from "../src/vehicles/stagingTestVehicles.ts";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";
import { createVehicleMaterial } from "../src/vehicles/tools/vehicleMaterials.ts";
import { applyTrialPaint, finishes } from "../src/vehicles/cosmetics/trialFinish.ts";

test("reflective faces follow the scene without changing trim, lights or the cached model", () => {
  const source = new MeshPhysicalMaterial({ name: "AE86:MI_Mirror1", roughness: 1, specularIntensity: 0 });
  const root = new Group();
  const a = new Mesh(undefined, source), b = new Mesh(undefined, source);
  const trim = ["Mirror Housing", "RearMirror_Light", "mirror_inside.0", "mirror_frame", "red_reflector", "mirror.001"]
    .map(name => new MeshStandardMaterial({ name }));
  trim.push(new MeshStandardMaterial({ name: "mirror", map: new Texture() }),
    new MeshStandardMaterial({ name: "mirror", transparent: true, opacity: .5 }),
    new MeshStandardMaterial({ name: "headlight_reflector", emissive: 0xfff100 }));
  const untouched = new Mesh(undefined, trim);
  root.add(a,b,untouched);
  const restore = prepareTrialSurfaces("review-trueno-ae86-pandem-v1",root);
  assert.equal(a.material,b.material);
  assert.ok(a.material.userData.mirrorFace && a.material.metalness > .9 && a.material.roughness < .08);
  assert.equal(a.material.specularIntensity,1);
  assert.equal(untouched.material,trim);
  assert.equal(source.roughness,1);
  let disposed=0;
  a.material.addEventListener("dispose", () => disposed++);
  restore(); restore();
  assert.equal(disposed,1);
  assert.equal(a.material,source);
  const hero = createVehicleMaterial(new MeshStandardMaterial({name:"Mirror_Glass"}),false,"brz");
  assert.ok(hero.userData.mirrorFace && hero.roughness < .08);
});

test("Marisma silver reflectors use solid backing and keep red tail cups separate", () => {
  const id = "review-civic-ek9-spoon";
  assert.equal(stagingTestVehicle(id).label,"Marisma R");
  assert.equal(roadMetadata.get(id).make,"Avensky");
  const root = new Group();
  const source = new MeshPhysicalMaterial({name:"reflector_main", map:new Texture(), normalMap:new Texture(),
    transparent:true, depthWrite:false, specularIntensityMap:new Texture()});
  const rear = source.clone();
  rear.name = "reflector_taillights";
  const lamp = new Mesh(undefined,[source,rear]);
  root.add(lamp);
  const restore = prepareTrialSurfaces(id,root);
  const [cup,tail]=lamp.material;
  assert.ok(cup.depthWrite && !cup.transparent && cup.metalness > .7);
  assert.ok(!cup.normalMap && !cup.specularIntensityMap && cup.userData.opticalInsert);
  assert.ok(tail.color.r > tail.color.b && tail.metalness < cup.metalness);
  assert.ok(source.transparent && source.map && source.normalMap && source.specularIntensityMap);
  restore();
  assert.deepEqual(lamp.material,[source,rear]);
});

test("Solana Apex retains its saved ID, reversible metallic livery and intact optics", () => {
  const id = "review-gr-supra-lb-silhouette";
  assert.equal(stagingTestVehicle(id).label,"Solana Apex");
  assert.equal(roadMetadata.get(id).make,"Avensky");
  const root = new Group();
  const add = (slot, part) => {
    const m = new MeshPhysicalMaterial({ name: "GR:Toyota_LBGRSupraRewardRecycled_2020"+part,
      map: new Texture(), transparent:true, depthWrite:false });
    m.userData.avenlab={id:"material_"+slot};
    const mesh = new Mesh(undefined,m);
    root.add(mesh);
    return mesh;
  };
  const body=add(19,"PaintC_Material1"), badge=add(11,"BadgeA"), print=add(21,"Textured2A_Material1");
  const wheel=add(3,"_Wheel1A"), light=add(17,"LightB_Material1");
  const originals=root.children.map(m=>m.material);
  const release=prepareTrialSurfaces(id,root);
  const stock=body.material;
  assert.ok(!stock.transparent && stock.depthWrite && !stock.map && !print.material.map);
  assert.ok(badge.material.visible && !badge.material.map && !badge.material.normalMap);
  assert.ok(originals[1].map && originals[0].map);
  const mark = { ...ShaderLib.standard };
  badge.material.onBeforeCompile(mark);
  assert.match(mark.fragmentShader,/apexBadge/);
  assert.equal(light.material,originals[4]);
  assert.equal(wheel.material.map,originals[3].map);
  assert.equal(stock.color.getHexString(),"087047");
  for (const finish of Object.keys(finishes)) {
    const reset=applyTrialPaint(root,id,{color:"#ad1823",finish});
    const shader={vertexShader:ShaderLib.standard.vertexShader,fragmentShader:ShaderLib.standard.fragmentShader};
    body.material.onBeforeCompile(shader);
    assert.match(shader.vertexShader,/apexPanel = vec3/);
    assert.match(shader.fragmentShader,/apexPanel\.y/);
    assert.equal(body.material.color.getHexString(),"ad1823");
    assert.equal(print.material.color.getHexString(),"ad1823");
    assert.equal(body.material.customProgramCacheKey(),stock.customProgramCacheKey());
    reset();
    assert.equal(body.material,stock);
  }
  release();
  root.children.forEach((mesh,i)=>assert.equal(mesh.material,originals[i]));
});

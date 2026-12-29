import test from "node:test";
import assert from "node:assert/strict";
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, MeshPhysicalMaterial, Texture, ShaderLib, Box3, Vector3 } from "three";
import { liveries, trialDesign, heroDesign } from "../src/vehicles/cosmetics/avenskyFinishes.ts";
import { applyTrialPaint } from "../src/vehicles/cosmetics/trialFinish.ts";
import { prepareRoadFinish } from "../src/vehicles/cosmetics/debrand.ts";
import { mountRallyLamps, rallyBase } from "../src/vehicles/cosmetics/rallyKit.ts";
import { readRunningGear, installRunningGear, standardGear, wheelSeats } from "../src/vehicles/cosmetics/trialWheels.ts";
import { fittedWheel } from "../src/vehicles/cosmetics/fittedWheel.ts";
import { initialWheels } from "../src/game/heroes/wheelStudio.ts";
import { roadMetadata, stagingTestVehicle } from "../src/vehicles/stagingTestVehicles.ts";
import { normalizeHeroAppearance } from "../src/vehicles/cosmetics/heroLoadouts.ts";

const retired="review-wrx-sti-spec-c";
test("only the stock STI can host the reversible rally option, with paired solid mounts",()=>{
  assert.equal(stagingTestVehicle(retired),undefined);
  assert.equal(roadMetadata.get(rallyBase).index,32);
  assert.equal(roadMetadata.get(rallyBase).label,"Avensky Cuyamaca R");
  const scene=new Group(), car=new Group();
  scene.add(car);scene.rotation.y=.6;scene.position.x=51;scene.scale.setScalar(.81);
  const body=new Mesh(new BoxGeometry(1.9,1.5,4.5),new MeshStandardMaterial());
  body.name="Front";car.add(body);
  assert.equal(mountRallyLamps(car,retired),undefined);
  const kit=mountRallyLamps(car,rallyBase);
  assert.ok(kit);
  assert.equal(body.children.length,2);
  assert.equal(mountRallyLamps(car,rallyBase),undefined);
  const light=car.getObjectByName("rally emitter").material;
  const lens=car.getObjectByName("rally lens").material;
  assert.ok(lens.transparent && !lens.depthWrite);
  kit.setLights(true);assert.ok(light.emissiveIntensity>1);
  kit.setLights(false);assert.equal(light.emissiveIntensity,0);
  kit.dispose();kit.dispose();
  assert.equal(body.children.length,0);
  body.name="front_grille";
  assert.equal(mountRallyLamps(car,rallyBase),undefined);
  body.name="Front";
  const block=new Mesh(new BoxGeometry(.2,1.3,.05),new MeshStandardMaterial());
  block.name="front_window";block.position.set(.29,0,2.28);car.add(block);
  assert.equal(mountRallyLamps(car,rallyBase),undefined);
  assert.equal(body.children.length,0);
});

test("all Avensky finishes round trip and only touch body paint on shared multi-material panels",()=>{
  const car=new Group(), factory=new MeshPhysicalMaterial({name:"Car Paint",map:new Texture()}),
    glass=new MeshStandardMaterial({name:"Window Glass",transparent:true}),
    tire=new MeshStandardMaterial({name:"Tire Rubber"});
  const original=[factory,glass,tire];
  const host=new Mesh(new BoxGeometry(),original);
  car.add(host);
  for(const p of liveries){
    const standard=normalizeHeroAppearance({...heroDesign(p,{hood:true,trunk:true}),plateText:"COVE"},"brz");
    assert.equal(standard.body,p.body);
    assert.equal(standard.hoodAccent,p.accent);
    assert.equal(standard.plateText,"COVE");
    const release=applyTrialPaint(car,rallyBase,trialDesign(p));
    const [paint,g,t]=host.material;
    assert.equal(paint.map,factory.map);
    assert.equal(paint.color.getHexString(),p.body.slice(1));
    assert.equal(g,glass);assert.equal(t,tire);
    const shader={...ShaderLib.physical,uniforms:{}};
    paint.onBeforeCompile(shader);
    assert.ok(shader.vertexShader.includes("avenCarPoint = "));
    assert.equal(shader.uniforms.avenStripe.value.getHexString(),p.accent.slice(1));
    assert.ok(shader.fragmentShader.includes("diffuseColor.rgb=mix"));
    release();
    assert.equal(host.material,original);
    assert.equal(factory.color.getHexString(),"ffffff");
  }
});

test("a Primary panel takes an Avensky design while a painted rim keeps its own finish",()=>{
  const car=new Group(),shell=new MeshStandardMaterial({name:"Primary"}),rim=new MeshStandardMaterial({name:"Rim_Paint"});
  const panel=new Mesh(new BoxGeometry(),[shell,rim]);
  car.add(panel);
  const release=applyTrialPaint(car,rallyBase,trialDesign(liveries[0]));
  assert.notEqual(panel.material[0],shell);
  assert.equal(panel.material[1],rim);
  release();
  assert.equal(panel.material[0],shell);
});

test("suppress only dedicated badge leaves and preserve the shared grille, gauges and glass",()=>{
  const root=new Group(), material=new MeshStandardMaterial({name:"emblem"});
  const parts=["Front Logo","Logo.002","rear_badge","front_grille","logo_holder","badge_light","steering_wheel"].map(name=>{
    const mesh=new Mesh(new BoxGeometry(),material);mesh.name=name;root.add(mesh);return mesh;
  });
  const release=prepareRoadFinish(root);
  assert.deepEqual(parts.map(p=>p.visible),[false,false,false,true,true,true,true]);
  assert.equal(material.visible,true);
  release();assert.ok(parts.every(m=>m.visible));
});

test("badge masks are local and calibrated rubber retains textured tread and color",()=>{
  const root=new Group(), slot=new MeshStandardMaterial({name:"MakerBadgeA_Material1",alphaTest:.25});
  const body=new MeshStandardMaterial({name:"Car Paint"});
  const rubber=new MeshStandardMaterial({name:"Tire Rubber",map:new Texture(),metalness:.9,roughness:.25});
  const protectedMesh=new Mesh(new BoxGeometry(),slot);
  protectedMesh.name="grille support";
  const old=[body,slot,rubber],panel=new Mesh(new BoxGeometry(),old);
  root.add(protectedMesh,panel);
  const release=prepareRoadFinish(root);
  assert.equal(panel.material[1].visible,false);
  assert.equal(panel.material[0],body);
  assert.equal(protectedMesh.material.visible,true);
  assert.equal(panel.material[2].metalness,0);
  assert.equal(panel.material[2].map,rubber.map);
  assert.ok(panel.material[2].roughness>.7);
  assert.equal(rubber.metalness,.9);
  release();
  assert.equal(panel.material,old);
});

test("a complete four-corner swap keeps hub centers, rolling radii, brake hardware and factory restore",()=>{
  const car=new Group();
  const profile={frontTrack:1.6,rearTrack:1.6,frontAxle:1.4,rearAxle:-1.4,wheelRadius:.36};
  for(const x of [-.8,.8])for(const z of [-1.4,1.4]){
    for(const [name,width,diameter] of [["Rim",.2,.5],["Tire",.23,.72],["Brake Disc",.03,.3]]){
      const mesh=new Mesh(new BoxGeometry(width,diameter,diameter),new MeshStandardMaterial());
      mesh.position.set(x,.36,z);mesh.name=name;car.add(mesh);
    }
  }
  const seats=wheelSeats(car,profile);
  assert.equal(seats?.length,4);
  assert.equal(readRunningGear({...standardGear,rim:"__proto__"}),undefined);
  for(const rim of ["rally","wire","turbine","steel","mesh"]){
    const release=installRunningGear(seats,readRunningGear({...standardGear,rim}));
    const swaps=car.children.filter(m=>m.name.startsWith("Avensky"));
    assert.equal(swaps.length,4);
    assert.equal(new Set(swaps.map(m=>m.geometry)).size,1);
    for(const mesh of swaps) {
      const box=new Box3().setFromObject(mesh,true);
      assert.ok(Math.abs(box.getSize(new Vector3()).y-.72)<.0001);
      assert.ok(Math.abs(box.getCenter(new Vector3()).y-.36)<.0001);
    }
    assert.equal(car.children.filter(m=>m.visible&&m.name==="Brake Disc").length,4);
    release();assert.equal(car.children.length,12);
    assert.ok(car.children.every(m=>m.visible));
  }
  car.children[0].name="shared_body";
  assert.equal(wheelSeats(car,profile),undefined);
});

test("resolved tread maps are shared and survive until the last rig is removed",t=>{
  const doc=globalThis.document,path=globalThis.Path2D;
  t.after(()=>{globalThis.document=doc;globalThis.Path2D=path;});
  globalThis.Path2D=class {};
  globalThis.document={createElement(){return {getContext(){return {fillRect(){},scale(){},stroke(){}};}};}};
  const w=initialWheels("brz").front;
  const a=fittedWheel(w,1.4,1,0),b=fittedWheel({...w,tread:"street"},1.42,1,0);
  const map=a.mesh.material.at(-1).map;let released=0;
  map.addEventListener("dispose",()=>released++);
  assert.equal(map,b.mesh.material.at(-1).bumpMap);
  a.dispose();a.dispose();assert.equal(released,0);
  b.dispose();assert.equal(released,1);
});

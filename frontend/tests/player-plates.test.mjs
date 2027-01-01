import assert from "node:assert/strict";
import test from "node:test";
import { Box3, BufferGeometry, Group, Mesh, MeshStandardMaterial, PlaneGeometry, Vector3 } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { mountLicensePlate } from "../src/vehicles/cosmetics/licensePlate.ts";
import { plateHolders } from "../src/vehicles/cosmetics/plateFits.ts";
import { displayPlate, plateOverrides, playerRegistration, STOCK_PLATE } from "../src/vehicles/cosmetics/plateStyle.ts";
import { trialPlateMounts } from "../src/vehicles/cosmetics/trialPlateFit.ts";

function textCalls(t) {
  const calls = [], noop = () => {};
  const old = globalThis.document;
  globalThis.document = {createElement: () => {
    const canvas = {};
    canvas.getContext = () => ({
      canvas, clearRect:noop, save:noop, beginPath:noop, roundRect:noop, clip:noop, fillRect:noop,
      createLinearGradient:()=>({addColorStop:noop}), stroke:noop, arc:noop, fill:noop, restore:noop,
      fillText(text) { calls.push([text,this.fillStyle]); },
    });
    return canvas;
  }};
  t.after(() => { if (old) globalThis.document=old; else delete globalThis.document; });
  return calls;
}

test("the default follows the display name without creating a saved customization", () => {
  const issued=playerRegistration("  Álba_Ríos! ");
  assert.equal(issued,"ALBA RIO");
  assert.equal(playerRegistration("  Alex-35"),"ALEX-35");
  assert.equal(playerRegistration("name@example.org"),"PLAYER");
  assert.equal(playerRegistration("💡"),"PLAYER");
  assert.equal(playerRegistration(),"PLAYER");
  const original=Object.freeze({...STOCK_PLATE});
  assert.deepEqual(displayPlate(original,issued),{...STOCK_PLATE,plateText:issued});
  assert.equal(displayPlate({plateText:"ACE 21"},issued).plateText,"ACE 21");
  assert.equal(displayPlate({plateInk:"#ffaa00"},issued).plateInk,"#ffaa00");
  assert.deepEqual(plateOverrides(original),{});
});

test("all measured holders share one San Diego design and keep explicit registrations", t=>{
  const labels=textCalls(t);
  for(const model of ["brz","camaro","ae86","charger70","skyline34","supra","supra-1998","mini",
    "cx30","fortuner","landcruiser","sierra","enforcer","interceptor","timecar",
    "stage-nissan-gt-r-black-edition","review-camry-xv70-hybrid","review-fortuner-sigma4"]) {
    const root=new Group();
    for(const {mesh,vertices,indices} of plateHolders(model)) {
      const host=new Mesh(new BufferGeometry(),new MeshStandardMaterial());
      host.name=mesh;
      host.geometry.setAttribute("position",{count:vertices});
      host.geometry.setIndex({count:indices});
      root.add(host);
    }
    const plate=mountLicensePlate(root,model,displayPlate(undefined,"RIVER"));
    assert.ok(plate,model);
    assert.deepEqual(labels.at(-4),["S A N   D I E G O","#163660"]);
    assert.deepEqual(labels.at(-1),["RIVER","#163660"]);
    const rear=root.getObjectByName("custom-rear-plate");
    assert.ok(rear);
    const texture=rear.material.map;
    assert.ok(plate.update(displayPlate({plateText:"R-34",plateInk:"#cc3300"},"RIVER")));
    assert.deepEqual(labels.at(-1),["R-34","#cc3300"]);
    assert.ok(plate.update(displayPlate(STOCK_PLATE,"ALEX")));
    assert.deepEqual(labels.at(-1),["ALEX","#163660"]);
    assert.equal(rear.material.map,texture);
    plate.dispose();
    assert.equal(root.getObjectByName("custom-rear-plate"),undefined);
  }
});

test("a trial car can have both dealer plates in one transformed draw", t=>{
  textCalls(t);
  const root=new Group(), pivot=new Group();
  pivot.position.set(.02,.6,0);
  pivot.rotation.x=Math.PI/2;
  root.add(pivot);
  const sides=[-1,1].map(side=>new PlaneGeometry(.305,.15).rotateX(-Math.PI/2).translate(0,side*2.12,0));
  const host=new Mesh(mergeGeometries(sides),new MeshStandardMaterial({name:"Kit6_ManufacturerPlate"}));
  pivot.add(host);
  const plate=mountLicensePlate(root,"review-test",{plateText:"PILOT"},true);
  assert.ok(plate);
  assert.equal(host.children.length,2);
  root.updateMatrixWorld(true);
  for (const [side,name] of [[1,"front"],[-1,"rear"]]) {
    const mesh=host.getObjectByName("custom-"+name+"-plate");
    const center=new Box3().setFromObject(mesh,true).getCenter(new Vector3());
    assert.ok(center.distanceTo(new Vector3(.02,.6,side*2.1215))<1e-5);
  }
  plate.dispose();
  assert.equal(host.children.length,0);
});

test("an unlabelled rear mount requires a supported continuous surface outside lenses and glass", ()=>{
  const root=new Group();
  const panel=new Mesh(new PlaneGeometry(.9,.45).rotateX(.18),new MeshStandardMaterial({name:"rear bumper"}));
  panel.position.set(0,.59,-2.04);
  root.add(panel);
  const [mount]=trialPlateMounts(root,"review-test");
  assert.equal(mount.host,panel);
  assert.ok(Math.abs(mount.face.slope-Math.tan(.18))<1e-4);
  panel.material.name="tail lamp";
  assert.deepEqual(trialPlateMounts(root,"review-test"),[]);
  panel.material.name="bumper";
  panel.scale.x=.3;
  assert.deepEqual(trialPlateMounts(root,"review-test"),[]);
  assert.equal(mountLicensePlate(root,"tank",{plateText:"PILOT"}),undefined);
});

import { AMBULANCE_ID } from "../src/vehicles/emergency/emergencyLenses.ts";
test("private ambulance tags use one player texture and never fall back to a guessed bumper",t=>{
 const calls=textCalls(t),root=new Group();
 const original=["front","rear"].map(side=>new MeshStandardMaterial({name:"AvenskyPlayerPlate:"+side}));
 const plates=original.map(material=>new Mesh(new PlaneGeometry(.3,.15,8,4),material));
 root.add(plates[0]);
 assert.equal(mountLicensePlate(root,AMBULANCE_ID,{plateText:"RESCUE1"},true),undefined);
 root.add(plates[1]);
 const clone=root.clone(true);
 const one=mountLicensePlate(root,AMBULANCE_ID,{plateText:"RESCUE1"},true,"garage");
 assert.ok(one);assert.equal(calls.at(-1)[0],"RESCUE1");
 assert.equal(plates[0].material,plates[1].material);
 assert.equal(plates[0].material.map.flipY,false);
 assert.equal(plates[0].material.emissiveIntensity,.22);
 const two=mountLicensePlate(clone,AMBULANCE_ID,{plateText:"RESCUE2"},true);
 assert.ok(two);assert.equal(calls.at(-1)[0],"RESCUE2");
 assert.notEqual(clone.children[0].material.map,plates[0].material.map);
 one.update({plateText:"ALPHA"});assert.equal(calls.at(-1)[0],"ALPHA");
 one.dispose();assert.equal(plates[0].material,original[0]);assert.equal(plates[1].material,original[1]);
 two.dispose();assert.equal(clone.children[0].material,original[0]);
});

test("optional private fitted plate GLB mounts the two exact authored surfaces",
 {skip:!process.env.AVENSKY_PRIVATE_PLATE_GLB},async t=>{
 const {readFile}=await import("node:fs/promises");
 const {GLTFLoader}=await import("three/addons/loaders/GLTFLoader.js");
 const {default:sharp}=await import("sharp");
 const oldSelf=globalThis.self,oldBitmap=globalThis.createImageBitmap;
 globalThis.self=globalThis;
 globalThis.createImageBitmap=async blob=>{
   const {width,height}=await sharp(Buffer.from(await blob.arrayBuffer())).metadata();return {width,height,close(){}};
 };
 let scene;
 try{
   const b=await readFile(process.env.AVENSKY_PRIVATE_PLATE_GLB);
   scene=(await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),"")).scene;
 }finally{
   if(oldSelf===undefined)delete globalThis.self;else globalThis.self=oldSelf;
   if(oldBitmap===undefined)delete globalThis.createImageBitmap;else globalThis.createImageBitmap=oldBitmap;
 }
 const tags=[];
 scene.traverse(o=>{if(o.isMesh&&o.material.name.startsWith("AvenskyPlayerPlate:"))tags.push(o);});
 assert.equal(tags.length,2);
 const stock=tags.map(o=>o.material);
 const calls=textCalls(t);
 const registration=mountLicensePlate(scene,AMBULANCE_ID,{plateText:"RESCUE1"},true);
 assert.ok(registration);assert.equal(calls.at(-1)[0],"RESCUE1");
 assert.equal(tags[0].material,tags[1].material);
 registration.dispose();assert.deepEqual(tags.map(o=>o.material),stock);
});

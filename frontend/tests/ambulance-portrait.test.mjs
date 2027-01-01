import test from "node:test";
import assert from "node:assert/strict";
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Texture } from "three";
import { AMBULANCE_ID } from "../src/vehicles/emergency/emergencyLenses.ts";
import { fleetPortraitReady, portraitModel } from "../src/game/preview/patrolPortrait.ts";

test("ambulance capture waits for painted released geometry, but not a second inspection",()=>{
 const state={id:AMBULANCE_ID,inspecting:false,painted:true,illustrated:false,view:"Exterior",existing:false};
 assert.equal(fleetPortraitReady(state),true);
 for(const patch of [{painted:false},{illustrated:true},{view:"Engine"},{id:"unreleased"},{id:"brz",existing:true}]){
  assert.equal(fleetPortraitReady({...state,...patch}),false);
 }
 assert.equal(fleetPortraitReady({...state,id:"brz",existing:true,inspecting:true}),true);
});

test("ambulance portrait uses independent neutral materials and never owns source geometry or textures",()=>{
 const root=new Group(),geometry=new BoxGeometry(),texture=new Texture();
 const lens=new MeshStandardMaterial({name:"AvenskyEmergencyLens:center:0",map:texture,emissiveIntensity:3.6});
 const paint=new MeshStandardMaterial({name:"EMS white",color:0xffffff,map:texture});
 paint.customProgramCacheKey=()=>"showroom-rim";
 const plate=new MeshStandardMaterial({map:texture,emissiveMap:texture});plate.userData.ambulanceRegistration=true;
 const mesh=new Mesh(geometry,[paint,lens,lens,plate]);root.add(mesh);
 const snapshot=portraitModel(root,AMBULANCE_ID), copy=snapshot.clone.children[0];
 assert.equal(copy.geometry,geometry);
 assert.equal(copy.material[0].map,texture);
 assert.equal(copy.material[1],copy.material[2]);
 assert.equal(copy.material[1].emissiveIntensity,0);
 assert.equal(lens.emissiveIntensity,3.6);
 assert.equal(copy.material[3].map,null);assert.equal(copy.material[3].emissiveMap,null);assert.equal(plate.map,texture);
 assert.notEqual(copy.material[0],paint);
 assert.notEqual(copy.material[0].customProgramCacheKey(),"showroom-rim");
 let disposed=0,sourceDisposed=0;
 copy.material[0].addEventListener("dispose",()=>disposed++);
 copy.material[1].addEventListener("dispose",()=>disposed++);
 lens.addEventListener("dispose",()=>sourceDisposed++);
 paint.addEventListener("dispose",()=>sourceDisposed++);
 snapshot.dispose();assert.equal(disposed,2);assert.equal(sourceDisposed,0);
 // A legacy registration remains private when a part is reused on another chassis.
 // All non-plate slots, including repeated lens bindings, still share their sources.
 const other=portraitModel(root,"brz"), otherMesh=other.clone.children[0];
 assert.equal(otherMesh.geometry,geometry);
 assert.equal(otherMesh.material.length,mesh.material.length);
 for (const i of [0,1,2]) assert.equal(otherMesh.material[i],mesh.material[i]);
 const masked=otherMesh.material[3];
 assert.notEqual(masked,plate);
 assert.equal(masked.map,null);
 assert.equal(masked.emissiveMap,null);
 assert.equal(masked.emissiveIntensity,0);
 let maskedDisposed=0;
 masked.addEventListener("dispose",()=>maskedDisposed++);
 for (const resource of [geometry,texture,plate]) resource.addEventListener("dispose",()=>sourceDisposed++);
 other.dispose();
 assert.equal(maskedDisposed,1);
 assert.equal(sourceDisposed,0);
 assert.equal(mesh.material[3],plate);
 assert.equal(plate.map,texture);
 assert.equal(plate.emissiveMap,texture);
 assert.equal(plate.emissiveIntensity,1);
 geometry.dispose();texture.dispose();paint.dispose();lens.dispose();plate.dispose();
});

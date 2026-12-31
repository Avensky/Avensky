import test from 'node:test';
import assert from 'node:assert/strict';
import {Group,Mesh,BoxGeometry,MeshStandardMaterial,Box3,Vector3} from 'three';
import {ambulanceTravelHeight,mountAmbulanceWheel} from '../src/vehicles/emergency/ambulanceWheelRig.ts';
import {vehicleDirectory} from '../src/game/alpha/vehicleDirectory.ts';
import {workshopResults} from '../src/game/heroes/workshopGroups.ts';
import {garageCatalog} from '../src/game/heroes/garageAccess.ts';
import {measureAmbulanceRig} from '../scripts/measure-ambulance-driving-rig.mjs';

test('nominal and bounded hub travel preserves fitted tire positions',()=>{
 assert.equal(ambulanceTravelHeight(.47,-.933,-.933),.47);
 assert.ok(Math.abs(ambulanceTravelHeight(.47,-.833,-.933)-.57)<1e-8);
 assert.equal(ambulanceTravelHeight(.47,1,-.933),.625);
 assert.equal(ambulanceTravelHeight(.47,-2,-.933),.345);
 assert.equal(ambulanceTravelHeight(.47,NaN,-.933),.47);
});
test('detached hub preserves exact authored wheel transform and center through spin',()=>{
 const root=new Group(),parent=new Group(),wheel=new Mesh(new BoxGeometry(.2,.94,.94),new MeshStandardMaterial());
 parent.position.set(.92,.47,2.74);parent.rotation.y=Math.PI;root.add(parent);
 wheel.name='wheel_lf';parent.add(wheel);root.updateMatrixWorld(true);
 const before=wheel.matrixWorld.clone(),center=new Box3().setFromObject(wheel,true).getCenter(new Vector3());
 const steering=new Group();const mounted=mountAmbulanceWheel(root,steering,{name:wheel.name,center:center.toArray(),steers:true,left:false});
 assert.ok(mounted);steering.updateMatrixWorld(true);
 for(let i=0;i<16;i++)assert.ok(Math.abs(wheel.matrixWorld.elements[i]-before.elements[i])<1e-8);
 mounted.spin.rotation.x=1.3;mounted.pivot.rotation.y=.2;steering.updateMatrixWorld(true);
 assert.ok(new Box3().setFromObject(wheel,true).getCenter(new Vector3()).distanceTo(center)<1e-8);
});
test('private release rig has four authored hubs; exact geometry pose survives mounting',
 {skip:!process.env.AVENSKY_PRIVATE_DRIVING_GLB},async()=>{
 const {readFile}=await import('node:fs/promises'),{GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js'),{default:sharp}=await import('sharp');
 const oldSelf=globalThis.self,oldBitmap=globalThis.createImageBitmap;
 globalThis.self=globalThis;globalThis.createImageBitmap=async blob=>{const {width,height}=await sharp(Buffer.from(await blob.arrayBuffer())).metadata();return {width,height,close(){}}};
 try{
  const bytes=await readFile(process.env.AVENSKY_PRIVATE_DRIVING_GLB);
  const {scene}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
  const profile=measureAmbulanceRig(scene),steering=new Group();
  assert.equal(profile.wheels.length,4);assert.equal(profile.fleetGroup,'utility');
  const craft={...profile,motion:"ground"}; // same adaptation as stagingTestVehicles.ts
  assert.deepEqual(vehicleDirectory([], [craft]),[]);
  const entries=vehicleDirectory([], [craft], new Set([profile.id]));
  const query={mode:'Class',group:'Service',query:'EMS',access:'',anchor:0};
  assert.equal(workshopResults(entries,'trucks',query).results[0].id,profile.id);
  assert.equal(workshopResults(entries,'law',query).results.length,0);
  assert.equal(garageCatalog(entries,[]).length,0);
  assert.equal(garageCatalog(entries,[profile.id]).length,1);
  for(const definition of profile.wheels){
   scene.updateMatrixWorld(true);
   const wheel=scene.getObjectByName(definition.name),before=wheel.matrixWorld.clone();
   const mounted=mountAmbulanceWheel(scene,steering,definition);assert.ok(mounted);
   steering.updateMatrixWorld(true);
   for(let i=0;i<16;i++)assert.ok(Math.abs(wheel.matrixWorld.elements[i]-before.elements[i])<1e-7);
   const center=new Vector3().fromArray(definition.center);
   mounted.spin.rotation.x=.7;mounted.pivot.rotation.y=definition.steers?.25:0;
   mounted.pivot.position.y=ambulanceTravelHeight(center.y,-.833,-.933);steering.updateMatrixWorld(true);
   // Authored pivot is exact; uneven tire profile may shift its AABB during spin.
   assert.ok(mounted.pivot.getWorldPosition(new Vector3()).distanceTo(center.add(new Vector3(0,.1,0)))<1e-6);
  }
 }finally{if(oldSelf===undefined)delete globalThis.self;else globalThis.self=oldSelf;if(oldBitmap===undefined)delete globalThis.createImageBitmap;else globalThis.createImageBitmap=oldBitmap;}
});

test('admitted EMS profile and private digest enter Utility only when installed',async()=>{
 const {stagingTestVehicles,isFleetGround}=await import('../src/vehicles/stagingTestVehicles.ts');
 const {readFile}=await import('node:fs/promises');
 const craft=stagingTestVehicles.find(row=>row.id==='stage-silverado-ambulance');
 assert.ok(craft && isFleetGround(craft));
 const digest=JSON.parse(await readFile(new URL('../scripts/staging-ems-ambulance.json',import.meta.url),'utf8'));
 assert.deepEqual(digest[craft.url],{sha256:'34de171c7a52140a6f3e1b58710449340768ba9dcf43025f4520288029cb65fc',size:2270028});
 assert.deepEqual(vehicleDirectory([], [craft]),[]);
 const entries=vehicleDirectory([], [craft],new Set([craft.id]));
 assert.equal(entries[0].name,'EMS Ambulance');
 assert.equal(entries[0].category,'trucks');
 assert.equal(entries[0].group,'Service');
 assert.equal(garageCatalog(entries,[]).length,0);
 assert.equal(garageCatalog(entries,[craft.id]).length,1);
});

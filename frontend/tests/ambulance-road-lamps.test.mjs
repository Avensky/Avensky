import test from 'node:test';
import assert from 'node:assert/strict';
import { AMBULANCE_ID,mountEmergencyLenses } from '../src/vehicles/emergency/emergencyLenses.ts';
import { mountAmbulanceRoadLamps,ambulanceRoadPower } from '../src/vehicles/emergency/ambulanceRoadLamps.ts';
import { emergencyFrame } from '../src/vehicles/emergency/emergencySignals.ts';
import { VehicleFlags as F } from '../src/store/input/protocol/inputMasks.ts';
import { trialDisplayScale,bayFrame } from '../src/game/preview/workshopFraming.ts';
import { GARAGE_PARKING } from '../src/game/preview/garageServiceLayout.ts';
import { SERVICE_BRAKE_LAMP as brake } from '../src/vehicles/tools/roadLensData.ts';

const roles=['head','tail','turn'].flatMap(role=>['left','right'].map(side=>role+':'+side));
const mat=name=>({name,isMeshStandardMaterial:true,emissiveIntensity:0,emissive:{setRGB(){}},clone(){return mat(this.name)},dispose(){this.disposed=true;}});
const mesh=material=>({isMesh:true,material});
const root=items=>({traverse(fn){items.forEach(fn)}});

test('headlights, high beam, brake, hazards and turn states are independent',()=>{
 assert.equal(ambulanceRoadPower('head','left',F.HEADLIGHTS,0,0),1.8);
 assert.equal(ambulanceRoadPower('head','left',0,8,0),3.3);
 assert.equal(ambulanceRoadPower('tail','right',0,brake,0),3.2);
 assert.equal(ambulanceRoadPower('tail','right',F.HEADLIGHTS,0,0),.65);
 assert.equal(ambulanceRoadPower('turn','left',F.BLINKER_LEFT,brake,.2),2.8);
 assert.equal(ambulanceRoadPower('turn','right',F.BLINKER_LEFT,brake,.2),0);
 assert.equal(ambulanceRoadPower('turn','right',F.HAZARDS,0,.2),2.8);
 assert.equal(ambulanceRoadPower('turn','right',F.HAZARDS,0,.7),0);
 assert.equal(ambulanceRoadPower('turn','right',F.HAZARDS,0,NaN),0);
});
test('wrong donor and incomplete tags fail closed; materials are instance-owned',()=>{
 const base=roles.map(role=>mat('AvenskyRoadLamp:'+role+':1'));
 const a=base.map(mesh),b=base.map(mesh);
 assert.equal(mountAmbulanceRoadLamps(root(a.slice(1)),AMBULANCE_ID),undefined);
 assert.equal(mountAmbulanceRoadLamps(root(a),'sierra'),undefined);
 assert.equal(a[0].material,base[0]);
 const x=mountAmbulanceRoadLamps(root(a),AMBULANCE_ID),y=mountAmbulanceRoadLamps(root(b),AMBULANCE_ID);
 assert.ok(x&&y);x.update(F.HEADLIGHTS|F.BLINKER_LEFT,brake,.2);
 assert.deepEqual(a.map(m=>m.material.emissiveIntensity),[1.8,1.8,3.2,3.2,2.8,0]);
 assert.ok(b.every(m=>m.material.emissiveIntensity===0));
 assert.ok(base.every(m=>m.emissiveIntensity===0));
 x.update(0,0,.2);assert.ok(a.every(m=>m.material.emissiveIntensity===0));
 const owned=a[0].material;x.dispose();x.dispose();assert.equal(a[0].material,base[0]);assert.ok(owned.disposed);y.dispose();
});
test('optional private branded GLB contains road, emergency and original brand tags',
 {skip:!process.env.AVENSKY_PRIVATE_ROAD_LAMP_GLB},async()=>{
 const {readFile}=await import('node:fs/promises');
 const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');const {default:sharp}=await import('sharp');
 const oldSelf=globalThis.self,oldBitmap=globalThis.createImageBitmap;
 globalThis.self=globalThis;globalThis.createImageBitmap=async blob=>{const {width,height}=await sharp(Buffer.from(await blob.arrayBuffer())).metadata();return {width,height,close(){}}};
 try{
  const b=await readFile(process.env.AVENSKY_PRIVATE_ROAD_LAMP_GLB);
  const {scene}=await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');
  const tags=root=>{const items=[];root.traverse(o=>{if(o.isMesh)items.push(...(Array.isArray(o.material)?o.material:[o.material]))});return items;};
  const {Box3,Vector3}=await import('three');
  const bounds=new Box3().setFromObject(scene,true), size=bounds.getSize(new Vector3());
  const diameter=Math.hypot(size.x,size.z), scale=trialDisplayScale(diameter,size.y);
  assert.ok(scale>0&&scale<=1);
  assert.ok(diameter*scale/2<=GARAGE_PARKING.radius+1e-6);
  assert.ok(size.y*scale/2<=bayFrame.halfHeight+1e-6);
  const clone=scene.clone(true), road=mountAmbulanceRoadLamps(clone,AMBULANCE_ID), emergency=mountEmergencyLenses(clone,AMBULANCE_ID);
  assert.ok(road&&emergency);road.update(F.HEADLIGHTS|F.BLINKER_LEFT,brake,.2);
  emergency.update(emergencyFrame({mode:'lights',changedAtMs:0,receivedAtMs:100},100,false));
  const list=tags(clone);
  assert.equal(list.filter(m=>m.name.startsWith('AvenskyRoadLamp:')).length,8);
  assert.equal(list.filter(m=>m.name.startsWith('AvenskyEmergencyLens:')).length,8);
  assert.ok(list.some(m=>m.name==='AvenskyGrilleMark'));
  for(const m of list.filter(m=>m.name.startsWith('AvenskyRoadLamp:'))){
   const [,role,side]=m.name.split(':');assert.equal(m.emissiveIntensity,ambulanceRoadPower(role,side,F.HEADLIGHTS|F.BLINKER_LEFT,brake,.2));
  }
  assert.ok(tags(scene).filter(m=>m.name.startsWith('AvenskyRoadLamp:')||m.name.startsWith('AvenskyEmergencyLens:')).every(m=>m.emissiveIntensity===1 || m.emissiveIntensity===0));
  road.dispose();emergency.dispose();
 }finally{if(oldSelf===undefined)delete globalThis.self;else globalThis.self=oldSelf;if(oldBitmap===undefined)delete globalThis.createImageBitmap;else globalThis.createImageBitmap=oldBitmap;}
});

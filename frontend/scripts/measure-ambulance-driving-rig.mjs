// Private processing only. Output a candidate profile, never register it.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {Box3,Vector3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import sharp from 'sharp';
const ids=['wheel_lf','wheel_rf','wheel_lb','wheel_rb'];
export function measureAmbulanceRig(scene){
 const box=new Box3().setFromObject(scene,true),size=box.getSize(new Vector3());
 assert.ok(Math.abs(box.min.y)<.002,'tire floor must be within 2mm');
 const wheels=ids.map(name=>{
  const mesh=scene.getObjectByName(name);assert.ok(mesh,name);
  const b=new Box3().setFromObject(mesh,true),c=b.getCenter(new Vector3()),s=b.getSize(new Vector3());
  assert.ok(Math.abs(b.min.y)<.002,name+' wheel floor');
  assert.ok(Math.abs(s.y-.94)<.005,name+' diameter');
  return {name,center:c.toArray(),steers:c.z>0,left:c.x<0};
 });
 const front=wheels.filter(w=>w.steers),rear=wheels.filter(w=>!w.steers);
 assert.equal(front.length,2);assert.equal(rear.length,2);
 assert.equal(front.filter(w=>w.left).length,1);assert.equal(rear.filter(w=>w.left).length,1);
 const avg=(rows,axis)=>rows.reduce((n,w)=>n+w.center[axis],0)/rows.length;
 const track=rows=>Math.abs(rows[0].center[0]-rows[1].center[0]);
 assert.ok(Math.abs(avg(front,2)-2.738)<.004);
 assert.ok(Math.abs(avg(rear,2)+1.693)<.004);
 assert.ok(Math.abs(track(front)-1.883)<.004);
 assert.ok(Math.abs(track(rear)-2.004)<.004);
 return {id:'stage-silverado-ambulance',label:'EMS Ambulance',fleetGroup:'utility',
  url:'/models/staging-roster/ems-ambulance.glb',mass:4200,maxSpeed:38,dimensions:size.toArray(),
  originY:1.403,clearance:.18,frontAxle:2.738,rearAxle:-1.693,frontTrack:1.883,rearTrack:2.004,wheelRadius:.47,wheels};
}
if(process.argv[1]?.endsWith('measure-ambulance-driving-rig.mjs')){
 const [file,report,output]=process.argv.slice(2);assert.ok(file&&report&&output);
 const receipt=JSON.parse(await readFile(report,'utf8')),bytes=await readFile(file);
 assert.equal(createHash('sha256').update(bytes).digest('hex'),receipt.candidateSha256);
 globalThis.self=globalThis;
 globalThis.createImageBitmap=async blob=>{const {width,height}=await sharp(Buffer.from(await blob.arrayBuffer())).metadata();return {width,height,close(){}}};
 const {scene}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
 const profile=measureAmbulanceRig(scene);
 await writeFile(output,JSON.stringify({candidateSha256:receipt.candidateSha256,admission:'held',profile},null,2)+'\n');
 console.log(JSON.stringify(profile,null,2));
}

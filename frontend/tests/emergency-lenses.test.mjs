import test from 'node:test';
import assert from 'node:assert/strict';
import {AMBULANCE_ID,mountEmergencyLenses} from '../src/vehicles/emergency/emergencyLenses.ts';
import {emergencyFrame} from '../src/vehicles/emergency/emergencySignals.ts';
import {vehicleDirectory} from '../src/game/alpha/vehicleDirectory.ts';
import {workshopResults} from '../src/game/heroes/workshopGroups.ts';
import {garageCatalog} from '../src/game/heroes/garageAccess.ts';

const mat = name => ({name,isMeshStandardMaterial:true,emissiveIntensity:0,emissive:{setRGB(){}},
 clone(){return mat(this.name)},dispose(){this.disposed=true}});
const tag = side=>mat('AvenskyEmergencyLens:'+side+':1');
const mesh = material=>({isMesh:true,material});
const root = meshes=>({traverse(fn){meshes.forEach(fn)}});
const frame=(now,mode='lights',steady=false)=>emergencyFrame({mode,changedAtMs:0,receivedAtMs:now},now,steady);

test('exact optical tags retain ordinary lighting and instance ownership',()=>{
 const negative=tag('negative-x'),positive=tag('positive-x'),center=tag('center'),brake=mat('Brake');
 const a=[mesh([negative,brake]),mesh(positive),mesh(center)],b=[mesh(negative),mesh(positive),mesh(center)];
 const x=mountEmergencyLenses(root(a),AMBULANCE_ID),y=mountEmergencyLenses(root(b),AMBULANCE_ID);
 assert.ok(x&&y);
 assert.equal(a[0].material[1],brake);
 assert.notEqual(a[0].material[0],negative);
 x.update(frame(100));y.update(frame(500));
 assert.equal(a[0].material[0].emissiveIntensity,3.6);assert.equal(a[1].material.emissiveIntensity,0);
 assert.equal(b[0].material.emissiveIntensity,0);assert.equal(b[1].material.emissiveIntensity,3.6);
 assert.equal(negative.emissiveIntensity,0);assert.equal(brake.emissiveIntensity,0);
 assert.ok(a[2].material.emissiveIntensity>0);
 x.update(frame(600,'lights',true));assert.equal(a[0].material[0].emissiveIntensity,a[1].material.emissiveIntensity);
 x.update(emergencyFrame(null,2000));assert.equal(a[0].material[0].emissiveIntensity,0);
 const cloned=a[0].material[0];x.dispose();x.dispose();
 assert.equal(a[0].material[0],negative);assert.ok(cloned.disposed);assert.equal(y.update(frame(500)),false);
 y.dispose();
});
test('missing, invalid and unrelated mappings do not mutate materials',()=>{
 const a=mesh(tag('negative-x')),b=mesh(tag('positive-x')),c=mesh(tag('center'));
 const source=a.material;
 assert.equal(mountEmergencyLenses(root([a,b]),AMBULANCE_ID),undefined);
 assert.equal(mountEmergencyLenses(root([a,b,c]),'sierra'),undefined);
 assert.equal(mountEmergencyLenses(root([a,b,c,mesh(mat('AvenskyEmergencyLens:wrong:1'))]),AMBULANCE_ID),undefined);
 assert.equal(a.material,source);
});
test('ambulance descriptor is dormant until installed; Utility service, not Law or Road',()=>{
 const profile={id:AMBULANCE_ID,label:'Ambulance',motion:'ground',fleetGroup:'utility'};
 const installed=new Set([AMBULANCE_ID]);
 assert.deepEqual(vehicleDirectory([], [profile]),[]);
 assert.deepEqual(vehicleDirectory([], [{...profile,fleetGroup:'car'}],installed),[]);
 const directory=vehicleDirectory([], [profile],installed);
 const browse=(tab,query='',entries=directory)=>workshopResults(entries,tab,{mode:'Class',group:'',access:'',query,anchor:0}).results;
 assert.equal(browse('trucks','Chevy EMS emergency response')[0].id,AMBULANCE_ID);
 assert.equal(browse('trucks')[0].group,'Service');
 assert.equal(browse('trucks')[0].name,'EMS Ambulance');
 assert.equal(browse('trucks')[0].access,'trial');
 assert.deepEqual(browse('cars'),[]);assert.deepEqual(browse('law'),[]);
 assert.deepEqual(browse('trucks','',garageCatalog(directory,['brz'])),[]);
 assert.equal(browse('trucks','',garageCatalog(directory,[AMBULANCE_ID])).length,1);
});

test('optional private fitted GLB loads in real Three and alternates without touching cached materials',
 {skip:!process.env.AVENSKY_PRIVATE_EMERGENCY_GLB},async()=>{
 const {readFile}=await import('node:fs/promises');
 const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');
 const {default:sharp}=await import('sharp');
 const prevSelf=globalThis.self, prevBitmap=globalThis.createImageBitmap;
 // Decode real image dimensions without requiring a graphics context.
 globalThis.self=globalThis;
 globalThis.createImageBitmap=async blob=>{
   const {width,height}=await sharp(Buffer.from(await blob.arrayBuffer())).metadata();
   return {width,height,close(){}};
 };
 try{
   const bytes=await readFile(process.env.AVENSKY_PRIVATE_EMERGENCY_GLB);
   const {scene}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
   const inspect=root=>{const tags=[];root.traverse(o=>{
     if(o.isMesh)for(const m of Array.isArray(o.material)?o.material:[o.material])
       if(m.name.startsWith('AvenskyEmergencyLens:'))tags.push(m);
   });return tags;};
   const tags=inspect(scene);assert.equal(tags.length,8);
   const a=scene.clone(true),b=scene.clone(true);
   const left=mountEmergencyLenses(a,AMBULANCE_ID),right=mountEmergencyLenses(b,AMBULANCE_ID);
   assert.ok(left&&right);
   left.update(frame(100));right.update(frame(500));
   for(const [instance,side] of [[a,'negative-x'],[b,'positive-x']])
     for(const m of inspect(instance))assert.equal(m.emissiveIntensity,m.name.includes(side)?3.6:m.name.includes('center')?3.6*.65:0);
   assert.ok(tags.every(m=>m.emissive.r===0));
   left.dispose();right.dispose();assert.equal(inspect(a)[0],tags[0]);
 } finally {
   if(prevSelf===undefined)delete globalThis.self;else globalThis.self=prevSelf;
   if(prevBitmap===undefined)delete globalThis.createImageBitmap;else globalThis.createImageBitmap=prevBitmap;
 }
});

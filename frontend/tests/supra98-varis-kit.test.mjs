import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import test from 'node:test';
import {BoxGeometry,BufferGeometry,Group,Matrix4,Mesh,MeshStandardMaterial,Vector3} from 'three';
import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import draco from 'draco3dgltf';
import {MeshoptDecoder} from 'meshoptimizer';
import {loadVehicleGeometry} from '../scripts/load-vehicle-geometry.mjs';
import {buildSupra98VarisKitDocument} from '../scripts/supra98-varis-fit.mjs';
import {createVarisFinishLease,prepareSupra98VarisKitCandidate} from '../src/vehicles/tools/supra98VarisKit.ts';
import {bindSupra98Lights,fitSupra98Surfaces} from '../src/vehicles/tools/supra98Surfaces.ts';
import {createRoadParts} from '../src/vehicles/damage/roadParts.ts';
const {SUPRA_BASE_GLB,SUPRA_VARIS_GLB,SUPRA_KIT_GLB,SUPRA_KIT_OUT}=process.env;
const names=['varis-hatch-shell','factory-lamp-flange','factory-retained-trim','lamp-mount-left','lamp-mount-right','varis-hood-paint','varis-hood-carbon'];
const values=a=>Array.from({length:a.count},(_,i)=>['getX','getY','getZ','getW'].slice(0,a.itemSize).map(k=>a[k](i))).flat();
const sameMatrix=(a,b)=>a.elements.every((x,i)=>Math.abs(x-b.elements[i])<1e-6);
function snapshot(root){const rows=[];root.traverse(o=>{if(o.isMesh)rows.push({o,parent:o.parent,matrix:o.matrix.clone(),auto:o.matrixAutoUpdate,material:o.material,visible:o.visible,geometry:o.geometry});});return rows;}
function assertStock(root,rows){root.updateWorldMatrix(true,true);for(const r of rows){assert.equal(r.o.parent,r.parent);assert.ok(sameMatrix(r.o.matrix,r.matrix),r.o.name);assert.equal(r.o.matrixAutoUpdate,r.auto);assert.equal(r.o.material,r.material);assert.equal(r.o.geometry,r.geometry);assert.equal(r.o.visible,r.visible);}for(const name of [...names,'varis-fitted-seat-supports'])assert.equal(root.getObjectByName(name),undefined);}
function power(mesh){const shader={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:'#include <lights_physical_fragment>'};mesh.material.onBeforeCompile(shader);return shader.uniforms.a80Power?.value;}
function local(root,object){root.updateWorldMatrix(true,true);return root.matrixWorld.clone().invert().multiply(object.matrixWorld);}
function near(a,b){return a.distanceTo(b)<1e-6;}

test('single private A80 manifest stays outside the active release registry',async()=>{
  const pending=JSON.parse(await readFile(new URL('../scripts/staging-supra98-varis-pending.json',import.meta.url),'utf8'));
  assert.equal(pending.length,1);assert.ok(/^[a-f0-9]{64}$/.test(pending[0].sha256));assert.ok(pending[0].size>0);
  const active=await readFile(new URL('../scripts/staging-private-asset-catalogs.json',import.meta.url),'utf8');
  assert.ok(!active.includes('staging-supra98-varis-pending.json'),'do not admit an unreviewed candidate');
});

test('combined adapter refuses unknown or unverified candidate without modifying stock',()=>{
  const root=new Group(),kit=new Group();assert.throws(()=>prepareSupra98VarisKitCandidate(root,kit),/Unknown A80 private kit/);assert.equal(root.children.length,0);
});

test('shared trial finish cleans up before kit masks change and repaints the resulting assembly',()=>{
  // Synthetic geometry: exercise the real garage paint helper without private models.
  const root=new Group(),peer=new Group(),geom=new BoxGeometry();
  const factory=new MeshStandardMaterial({name:'wigeon',color:'#ea510e'}),mask=factory.clone();mask.visible=false;
  const candidate=new MeshStandardMaterial({name:'wigeon',color:'#ea510e'});
  const carbon=new MeshStandardMaterial({name:'carbon-insert',color:'#1a1a1a'});
  const hood=new Mesh(geom,factory),body=new Mesh(geom,factory),peerHood=new Mesh(geom,factory),
    kit=new Mesh(geom,candidate),insert=new Mesh(geom,carbon);
  root.add(hood,body);peer.add(peerHood);
  const lease=createVarisFinishLease(root),other=createVarisFinishLease(peer);
  const variant=()=>{hood.material=mask;root.add(kit,insert);};
  const stock=()=>{kit.removeFromParent();insert.removeFromParent();hood.material=factory;};
  const blue={color:'#1565b2',finish:'Metallic'},red={color:'#cc2244',finish:'Satin'};
  const color=(mesh,x)=>assert.equal(mesh.material.color.getHexString(),x);
  try{
    other.set({color:'#2211dd',finish:'Matte'});
    for(let n=0;n<3;n++){
      lease.set(blue);const previous=hood.material;let disposals=0;previous.addEventListener('dispose',()=>disposals++);
      assert.equal(hood.material,body.material);color(hood,'1565b2');assert.equal(hood.material.visible,true);
      lease.transition(variant);assert.equal(disposals,1);assert.equal(hood.material.visible,false);
      color(kit,'1565b2');color(body,'1565b2');assert.equal(insert.material,carbon);
      assert.throws(()=>lease.set({color:'invalid',finish:'Gloss'}),/Invalid A80 trial finish/);
      color(kit,'1565b2');lease.set(red);color(kit,'cc2244');color(body,'cc2244');
      assert.equal(hood.material.visible,false);assert.equal(kit.material.roughness,.52);
      lease.transition(stock);assert.equal(hood.material.visible,true);color(hood,'cc2244');
      assert.equal(kit.parent,null);lease.set();assert.equal(hood.material,factory);assert.equal(body.material,factory);
      assert.equal(kit.material,candidate);assert.equal(mask.visible,false);
      color(peerHood,'2211dd');assert.equal(factory.color.getHexString(),'ea510e');
    }
    lease.set(blue);lease.transition(variant);lease.dispose();stock();
    assert.equal(hood.material,factory);assert.equal(body.material,factory);assert.equal(kit.material,candidate);
    assert.equal(hood.material.visible,true);assert.equal(lease.active,false);
  }finally{lease.dispose();other.dispose();geom.dispose();for(const m of [factory,mask,candidate,carbon])m.dispose();}
  assert.equal(peerHood.material,factory);
});

test('actual private seven-piece kit is pinned, mounted atomically, isolated, paintable and restores exact stock with active brake/reverse circuit',{
  skip:!SUPRA_BASE_GLB||(!SUPRA_KIT_GLB&&!SUPRA_VARIS_GLB)?'requires stock and verified kit or approved donor':false
},async()=>{
  const baseBytes=await readFile(SUPRA_BASE_GLB),factory=(await loadVehicleGeometry(baseBytes)).scene;
  const stockPins=JSON.parse(await readFile(new URL('../scripts/staging-migrated-vehicles.json',import.meta.url),'utf8'));
  const stockPin=stockPins.find(p=>p.url==='/models/vehicles/land/sports-cars/supra-1998/model.glb');
  assert.equal(baseBytes.byteLength,stockPin.size);assert.equal(createHash('sha256').update(baseBytes).digest('hex'),stockPin.sha256);
  await MeshoptDecoder.ready;const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'draco3d.decoder':await draco.createDecoderModule(),'meshopt.decoder':MeshoptDecoder});
  // Reuse the exact already verified immutable candidate for motion-only
  // regressions. A donor input still exercises the deterministic rebuild.
  let bytes;
  if(SUPRA_VARIS_GLB){
    const varisBytes=await readFile(SUPRA_VARIS_GLB),donor=(await loadVehicleGeometry(varisBytes)).scene;
    const [baseDoc,varisDoc]=await Promise.all([baseBytes,varisBytes].map(b=>io.readBinary(b)));
    bytes=await io.writeBinary(await buildSupra98VarisKitDocument(baseDoc,varisDoc,factory,donor));
    const repeat=await io.writeBinary(await buildSupra98VarisKitDocument(baseDoc,varisDoc,factory,donor));assert.deepEqual(bytes,repeat);
    if(SUPRA_KIT_GLB)assert.deepEqual(Buffer.from(bytes),await readFile(SUPRA_KIT_GLB));
  }else bytes=await readFile(SUPRA_KIT_GLB);
  const reread=await io.readBinary(bytes),r=reread.getRoot(),nodes=r.listScenes()[0].listChildren();
  assert.deepEqual(nodes.map(n=>n.getName()),names);assert.equal(r.listMaterials().length,4);
  assert.equal(r.getExtras().hood.profile,'shallow');assert.equal(r.getExtras().activation,'held-until-runtime-and-private-publication-verified');
  if(SUPRA_KIT_OUT){await writeFile(SUPRA_KIT_OUT,bytes,{mode:0o600});assert.deepEqual(await readFile(SUPRA_KIT_OUT),Buffer.from(bytes));}
  const digest=createHash('sha256').update(bytes).digest('hex');
  const [pin]=JSON.parse(await readFile(new URL('../scripts/staging-supra98-varis-pending.json',import.meta.url),'utf8'));
  assert.equal(bytes.byteLength,pin.size);assert.equal(digest,pin.sha256);
  const {scene:kit}=await loadVehicleGeometry(bytes),car=factory.clone(true),peer=factory.clone(true);
  // Exercise modelScale plus nontrivial placement, with a second car using
  // exactly the same cached GLB geometries/materials.
  const parent=new Group().add(car);parent.position.set(7,3,-4);parent.rotation.y=.47;parent.scale.setScalar(1.25);parent.updateWorldMatrix(true,true);
  const overlay=new BufferGeometry(),lamp=bindSupra98Lights(car,overlay),restoreSurfaces=fitSupra98Surfaces(car),peerLamp=bindSupra98Lights(peer,new BufferGeometry()),restorePeer=fitSupra98Surfaces(peer);
  const stop=car.getObjectByName('boot_ok001_3'),tail=car.getObjectByName('tail_lights0001_2'),glass=car.getObjectByName('stiv_r34_tailgateglass');
  assert.equal(power(stop),lamp.power);assert.equal(power(tail),lamp.power);assert.equal(overlay.drawRange.count,0);
  assert.equal(power(peer.getObjectByName('boot_ok001_3')),peerLamp.power);const before=snapshot(car),peerBefore=snapshot(peer),lampMat=stop.material,glassMat=glass.material,kitBefore=snapshot(kit);
  const bad=kit.clone(true);bad.getObjectByName('lamp-mount-left').removeFromParent();assert.throws(()=>prepareSupra98VarisKitCandidate(car,bad),/Incomplete A80 candidate part/);assertStock(car,before);
  const originalSupportValues=values(car.getObjectByName('boot_ok001_4').geometry.attributes.position);
  const ctl=prepareSupra98VarisKitCandidate(car,kit),other=prepareSupra98VarisKitCandidate(peer,kit);
  try{
    assert.equal(ctl.status,'isolated-preview-only');assert.throws(()=>prepareSupra98VarisKitCandidate(car,kit),/already owned/);
    ctl.select('varis-shallow-clean');other.select('varis-shallow-clean');
    for(const name of names){const mounted=car.getObjectByName(name),original=kit.getObjectByName(name);assert.ok(mounted);assert.equal(mounted.geometry,original.geometry);assert.ok(sameMatrix(local(car,mounted),local(kit,original)),name);}
    for(const name of names){
      const original=kit.getObjectByName(name).material, mounted=car.getObjectByName(name).material;
      assert.equal(mounted.side,original.side,name+' sidedness');
      if(name==='varis-hood-carbon'){
        assert.ok(original.map && original.normalMap && original.map!==original.normalMap);
        assert.equal(mounted.map,original.map);assert.equal(mounted.normalMap,original.normalMap);
      }
    }
    assert.equal(car.getObjectByName('bonnet_ok001_1').material.visible,false);assert.equal(car.getObjectByName('boot_ok001_2').material.visible,false);
    assert.equal(car.getObjectByName('bonnet_ok001_2').visible,false);assert.equal(stop.material,lampMat);assert.equal(glass.material,glassMat);
    const supportSource=car.getObjectByName('boot_ok001_4'),peerSource=peer.getObjectByName('boot_ok001_4'),
      fittedSupport=car.getObjectByName('varis-fitted-seat-supports'),peerSupport=peer.getObjectByName('varis-fitted-seat-supports');
    assert.equal(supportSource.material.visible,false);assert.equal(peerSource.material.visible,false);
    assert.equal(supportSource.geometry,before.find(r=>r.o===supportSource).geometry);
    assert.notEqual(fittedSupport.geometry,supportSource.geometry);assert.notEqual(fittedSupport.geometry,peerSupport.geometry);
    assert.deepEqual(Array.from(fittedSupport.geometry.index.array),Array.from(supportSource.geometry.index.array));
    for(const attribute of ['normal','uv','tangent'])if(supportSource.geometry.attributes[attribute])
      assert.deepEqual(values(fittedSupport.geometry.attributes[attribute]),values(supportSource.geometry.attributes[attribute]));
    assert.deepEqual(values(supportSource.geometry.attributes.position),originalSupportValues);
    const sourceFrame=local(car,supportSource),fittedFrame=local(car,fittedSupport),sourcePosition=supportSource.geometry.attributes.position,
      fittedPosition=fittedSupport.geometry.attributes.position;
    for(let i=0;i<sourcePosition.count;i++){
      const a=new Vector3().fromBufferAttribute(sourcePosition,i).applyMatrix4(sourceFrame),
        b=new Vector3().fromBufferAttribute(fittedPosition,i).applyMatrix4(fittedFrame);
      assert.ok(b.sub(a).distanceTo(new Vector3(Math.sign(a.x)*12,14,-3).divideScalar(1250))<1e-6);
    }

    const carbon=car.getObjectByName('varis-hood-carbon').material,color=carbon.color.clone(),mountMat=car.getObjectByName('lamp-mount-left').material,mountColor=mountMat.color.clone();
    ctl.setPaint({color:'#1565b2',roughness:.29,metalness:.67});other.setPaint({color:'#ff0000',roughness:.82,metalness:.05});
    for(const name of names.filter(n=>kit.getObjectByName(n).userData.partRole==='selected-body-paint')){const a=car.getObjectByName(name).material,b=peer.getObjectByName(name).material;assert.equal(a.color.getHexString(),'1565b2');assert.equal(b.color.getHexString(),'ff0000');assert.notEqual(a,b);}
    assert.ok(carbon.color.equals(color));assert.ok(mountMat.color.equals(mountColor));assert.throws(()=>ctl.setPaint({color:'invalid',roughness:1,metalness:1}),/Invalid/);
    lamp.power.set(1,1,0,2);peerLamp.power.set(0,0,0,0);assert.deepEqual(power(stop).toArray(),[1,1,0,2]);assert.deepEqual(power(tail).toArray(),[1,1,0,2]);assert.deepEqual(power(peer.getObjectByName('boot_ok001_3')).toArray(),[0,0,0,0]);
    // A simulated reverse/night transition uses the same retained stock
    // circuit and shader references; this is not an actual rendered beam.
    lamp.power.set(2,0,2,2);assert.deepEqual(power(stop).toArray(),[2,0,2,2]);
    const stopToGlass=stop.matrixWorld.clone().invert().multiply(glass.matrixWorld),hoodStart=local(car,car.getObjectByName('varis-hood-paint')),
      hatchStart=local(car,car.getObjectByName('varis-hatch-shell'));
    ctl.setPreviewPose(40,35);assert.notDeepEqual(local(car,car.getObjectByName('varis-hood-paint')).elements,hoodStart.elements);
    assert.notDeepEqual(local(car,car.getObjectByName('varis-hatch-shell')).elements,hatchStart.elements);
    assert.ok(sameMatrix(stop.matrixWorld.clone().invert().multiply(glass.matrixWorld),stopToGlass));assert.equal(stop.material,lampMat);assert.equal(glass.material,glassMat);
    assert.throws(()=>ctl.setPreviewPose(91,0),/Invalid/);ctl.setPreviewPose(0,0);assert.ok(sameMatrix(local(car,car.getObjectByName('varis-hood-paint')),hoodStart));
    // Exercise the existing actual damage rig (not a second mock hinge).
    // With kit parts parented on the stock hood, open/detach/restore must
    // carry them with it, and an invisible factory draw must not reappear.
    other.select('factory');assertStock(peer,peerBefore);
    const world=new Group(),baselineWorld=new Group();
    const bindings=root=>({hood:['bonnet_ok001','bonnet_ok001_1','bonnet_ok001_3'].map(n=>root.getObjectByName(n))});
    const rig=createRoadParts(car,bindings(car),world),baselineRig=createRoadParts(peer,bindings(peer),baselineWorld);
    try {
      rig.update(0,0);baselineRig.update(0,0);rig.update(2<<12,.1,0,45,0);baselineRig.update(2<<12,.1,0,45,0);
      const candidateHinge=local(car,car.getObjectByName('bonnet_ok001_1')),stockHinge=local(peer,peer.getObjectByName('bonnet_ok001_1'));
      const hingeDelta=new Vector3().setFromMatrixPosition(candidateHinge).distanceTo(new Vector3().setFromMatrixPosition(stockHinge))*1250;
      assert.ok(hingeDelta<1, 'candidate must retain stock hinge within 1 mm: '+hingeDelta);
      const mounted=car.getObjectByName('varis-hood-paint');assert.ok(!sameMatrix(local(car,mounted),hoodStart));
      rig.update(3<<12,.016,0,45,0);const debris=world.getObjectByName('road-debris-hood');assert.ok(debris);
      assert.ok(debris.getObjectByName('varis-hood-paint').material.visible);assert.ok(debris.getObjectByName('varis-hood-carbon').material.visible);
      assert.equal(debris.getObjectByName('bonnet_ok001_1').material.visible,false);
      rig.update(0,.016,0,0,0);assert.equal(world.getObjectByName('road-debris-hood'),undefined);
      assert.equal(car.getObjectByName('bonnet_ok001_1').visible,true);
      console.log('Private actual hood rig',JSON.stringify({hingeDeltaMm:hingeDelta,carriedParts:2,stockDrawHidden:true}));
    }finally{rig.dispose();baselineRig.dispose();}
    ctl.select('factory');assertStock(car,before);assert.deepEqual(values(car.getObjectByName('boot_ok001_4').geometry.attributes.position),originalSupportValues);
    // The owned shared finish travels across stock/kit without restoring stale masks.
    const factoryHood=car.getObjectByName('bonnet_ok001_1');
    ctl.setTrialFinish({color:'#1565b2',finish:'Metallic'});
    assert.equal(factoryHood.material.visible,true);assert.equal(factoryHood.material.color.getHexString(),'1565b2');
    ctl.select('varis-shallow-clean');assert.equal(factoryHood.material.visible,false);
    assert.equal(car.getObjectByName('varis-hood-paint').material.color.getHexString(),'1565b2');
    assert.equal(stop.material,lampMat);assert.equal(glass.material,glassMat);
    assert.throws(()=>ctl.setPaint({color:'#ff0000',roughness:.5,metalness:.3}),/owns paint/);
    ctl.setTrialFinish({color:'#cc2244',finish:'Satin'});
    assert.equal(car.getObjectByName('varis-hatch-shell').material.color.getHexString(),'cc2244');
    ctl.select('factory');assert.equal(factoryHood.material.visible,true);assert.equal(factoryHood.material.color.getHexString(),'cc2244');
    ctl.setTrialFinish();assertStock(car,before);
    ctl.select('varis-shallow-clean');ctl.setTrialFinish({color:'#1565b2',finish:'Metallic'});ctl.setPreviewPose(25,15);
    ctl.dispose();assertStock(car,before);other.dispose();assertStock(peer,peerBefore);
    for(const row of kitBefore){assert.equal(row.o.material,row.material);assert.equal(row.o.geometry,row.geometry);assert.equal(row.o.parent,row.parent);assert.equal(row.o.visible,row.visible);}
    assert.deepEqual(lamp.power.toArray(),[2,0,2,2]);
    console.log('PRIVATE consolidated candidate',JSON.stringify({bytes:bytes.byteLength,sha256:digest,parts:names.length,sourceMaterialCount:r.listMaterials().length,activation:r.getExtras().activation}));
  }finally{ctl.dispose();other.dispose();restoreSurfaces?.();restorePeer?.();lamp.dispose();peerLamp.dispose();}
});

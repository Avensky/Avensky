import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import test from 'node:test';
import {Group} from 'three';
import {loadVehicleGeometry} from '../scripts/load-vehicle-geometry.mjs';
import {auditSupra98HatchMotion} from '../scripts/supra98-hatch-motion-audit.mjs';
const {SUPRA_BASE_GLB,SUPRA_KIT_GLB}=process.env;

test('full assembly hatch audit rejects invalid sampling ranges before touching the model',()=>{
  for(const options of [{stepDegrees:0},{stepDegrees:2.5},{stepDegrees:1,maxDegrees:81},{stepDegrees:3,maxDegrees:80}]){
    assert.throws(()=>auditSupra98HatchMotion(undefined,undefined,options),/Invalid hatch audit angle range/);
  }
});

test('exact immutable A80 full moving assembly comparison remains held despite no added contact pairs',{
  skip:!SUPRA_BASE_GLB||!SUPRA_KIT_GLB?'requires stock and existing verified private candidate':false
},async()=>{
  const [base,kit]=await Promise.all([readFile(SUPRA_BASE_GLB),readFile(SUPRA_KIT_GLB)]);
  const [stockPin]=JSON.parse(await readFile(new URL('../scripts/staging-migrated-vehicles.json',import.meta.url),'utf8'))
    .filter(x=>x.url==='/models/vehicles/land/sports-cars/supra-1998/model.glb');
  const [candidatePin]=JSON.parse(await readFile(new URL('../scripts/staging-supra98-varis-pending.json',import.meta.url),'utf8'));
  for(const [bytes,pin] of [[base,stockPin],[kit,candidatePin]]){
    assert.equal(bytes.length,pin.size);assert.equal(createHash('sha256').update(bytes).digest('hex'),pin.sha256);
  }
  const [factory,parts]=await Promise.all([base,kit].map(async b=>(await loadVehicleGeometry(b)).scene));
  // Audit in transformed gameplay-like root space rather than a world-zero
  // preview. Measurements remain in the authored A80 coordinate frame.
  const parent=new Group().add(factory);parent.position.set(13,2,-8);parent.rotation.y=.43;parent.scale.setScalar(1.25);
  parent.updateWorldMatrix(true,true);
  const rows=[];factory.traverse(o=>{if(o.isMesh)rows.push({o,material:o.material,parent:o.parent,matrix:o.matrix.clone(),visible:o.visible,auto:o.matrixAutoUpdate});});
  const outcome=auditSupra98HatchMotion(factory,parts);
  assert.equal(outcome.status,'held-sampled-contact');
  assert.equal(outcome.samples,81);assert.equal(outcome.stockContactAngles,81);assert.equal(outcome.candidateContactAngles,81);
  assert.equal(outcome.movingStockMeshes,7);assert.equal(outcome.movingCandidateMeshes,10);assert.equal(outcome.stationaryMeshes,57);
  assert.equal(outcome.newPairAngles,0);assert.equal(outcome.raisedSegmentAngles,0);
  assert.ok(outcome.rearGlassLiftMm>1500&&outcome.rearGlassLiftMm<1510);
  assert.ok(outcome.motion[0].candidate.some(c=>c.moving==='boot_ok001'&&c.fixed==='body002_5'));
  assert.ok(outcome.motion.at(-1).candidate.some(c=>c.moving==='outer'&&c.fixed==='body002_3'));
  for(const r of rows){assert.equal(r.o.material,r.material);assert.equal(r.o.parent,r.parent);assert.equal(r.o.visible,r.visible);
    assert.equal(r.o.matrixAutoUpdate,r.auto);assert.ok(r.o.matrix.elements.every((v,i)=>Math.abs(v-r.matrix.elements[i])<1e-6));}
  assert.equal(factory.getObjectByName('varis-hatch-shell'),undefined);
  console.log('A80 full moving-assembly audit',JSON.stringify(Object.fromEntries(Object.entries(outcome).filter(([key])=>!['motion','pairChanges'].includes(key)))));
});

import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import draco from 'draco3dgltf';
import {MeshoptDecoder} from 'meshoptimizer';
import test from 'node:test';
import {Group,Vector3} from 'three';
import {loadVehicleGeometry} from '../scripts/load-vehicle-geometry.mjs';
import {auditSupra98VarisHoodClearance,fitSupra98VarisHatch,fitSupra98VarisHatchLampFlange,fitSupra98VarisDebadgedHatch,buildSupra98VarisHatchDocument,fitSupra98VarisHood,fitSupra98VarisShallowHood} from '../scripts/supra98-varis-fit.mjs';

test('Varis fit cannot admit missing or unrecognized donor geometry',()=>{
  assert.throws(()=>fitSupra98VarisHood(new Group(),new Group()),/mesh missing/);
  assert.throws(()=>fitSupra98VarisHood(null,null),/verified source scenes/);
});

const {SUPRA_BASE_GLB, SUPRA_VARIS_GLB}=process.env;
test('private A80 hood fits both actual donor surfaces without changing source arrays', {
  skip: !SUPRA_BASE_GLB || !SUPRA_VARIS_GLB ? 'requires both approved private objects' : false
}, async()=>{
  const [factory,donor]=await Promise.all([SUPRA_BASE_GLB,SUPRA_VARIS_GLB].map(async p=>
    (await loadVehicleGeometry(await readFile(p))).scene));
  const parts=donor.getObjectsByProperty('isMesh',true).filter(m=>/Hood6a_(Paint|Carbon1)/.test(m.name));
  assert.equal(parts.length,2);
  const components=(a)=>Array.from({length:a.count},(_,i)=>[a.getX(i),a.getY(i),...(a.itemSize>2?[a.getZ(i)]:[])]).flat();
  const same=(a,b)=>a.length===b.length && a.every((x,i)=>x===b[i]);
  const copies=parts.map(m=>({
    m, position:m.geometry.attributes.position.array.slice(),normal:m.geometry.attributes.normal.array.slice(),
    uv:components(m.geometry.attributes.uv),index:m.geometry.index.array.slice(),
  }));
  const fitted=fitSupra98VarisHood(factory,donor);
  assert.equal(fitted.audit.samples,93);
  assert.ok(fitted.audit.halfWidthRmsMm<3 && fitted.audit.edgeHeightRmsMm<3);
  for(const c of copies){
    const geo=/Paint/.test(c.m.name)?fitted.paint:fitted.carbon;
    assert.ok(same(c.m.geometry.attributes.position.array,c.position),'source positions untouched');
    assert.ok(same(c.m.geometry.attributes.normal.array,c.normal),'source normals untouched');
    assert.ok(same(components(c.m.geometry.attributes.uv),c.uv),'source UVs untouched');
    assert.ok(same(c.m.geometry.index.array,c.index),'source topology untouched');
    assert.ok(same(components(geo.attributes.uv),c.uv),'fitted UVs untouched');
    assert.ok(same(geo.index.array,c.index),'fitted topology untouched');
    assert.ok(!same(geo.attributes.position.array,c.position),'fit actually changes positions');
    const n=new Vector3();
    for(let i=0;i<geo.attributes.normal.count;i++) {
      assert.ok(Math.abs(n.fromBufferAttribute(geo.attributes.normal,i).length()-1)<1e-5);
    }
  }
  // Root placement (e.g. showroom transform) must not leak into source-local fit.
  factory.position.set(20,10,-30); factory.scale.setScalar(2);
  donor.position.set(-20,30,10); donor.rotation.y=.8;
  const moved=fitSupra98VarisHood(factory,donor);
  for(const key of ['paint','carbon']) {
    const a=fitted[key].attributes.position.array,b=moved[key].attributes.position.array;
    for(let i=0;i<a.length;i++) assert.ok(Math.abs(a[i]-b[i])<1e-5);
    fitted[key].dispose(); moved[key].dispose();
  }
  console.log('Private fit perimeter (mm)',JSON.stringify(fitted.audit));
});


test('unverified or missing factory hinge cannot produce a sweep receipt',()=>{
  assert.throws(()=>auditSupra98VarisHoodClearance(new Group(),new Group()),/mesh missing/);
});

test('actual private Varis assembly fails closed when its carbon underside crosses fixed geometry', {
  skip: !SUPRA_BASE_GLB || !SUPRA_VARIS_GLB ? 'requires both approved private objects' : false
}, async()=>{
  const [factory,donor]=await Promise.all([SUPRA_BASE_GLB,SUPRA_VARIS_GLB].map(async p=>
    (await loadVehicleGeometry(await readFile(p))).scene));
  const report=auditSupra98VarisHoodClearance(factory,donor);
  assert.equal(report.samples.length,91);
  assert.equal(report.angularStepDeg,1);
  assert.equal(report.samples[0].angle,0);
  assert.equal(report.samples.at(-1).angle,90);
  assert.ok(report.fixedMeshes>0);
  assert.equal(report.status,'held-intersection');
  assert.equal(report.samples[0].paint.length,0);
  assert.ok(report.samples[0].carbon.some(x=>x.fixed==='body002_5'&&x.crossings>0));
  // Never certify based on the fully open endpoint alone.
  assert.ok(report.samples.slice(1,10).some(row=>row.carbon.length));
  console.log('Private sweep status',report.status, 'angles',report.samples.length,
    'paint contact samples',report.samples.filter(s=>s.paint.length).length,
    'carbon contact samples',report.samples.filter(s=>s.carbon.length).length);
});


test('unrecognized hatch or missing donor cannot produce a modular fit',()=>{
  assert.throws(()=>fitSupra98VarisHatch(new Group(),new Group()),/mesh missing/);
});

test('actual private Varis hatch keeps its lip and excludes both widened quarter panels', {
  skip: !SUPRA_BASE_GLB || !SUPRA_VARIS_GLB ? 'requires both approved private objects' : false
}, async()=>{
  const [factory,donor]=await Promise.all([SUPRA_BASE_GLB,SUPRA_VARIS_GLB].map(async p=>
    (await loadVehicleGeometry(await readFile(p))).scene));
  const original=donor.getObjectsByProperty('isMesh',true).find(m=>m.name.includes('Wing6b_Paint'));
  const source=original.geometry.attributes.uv,index=original.geometry.index.array.slice();
  const fitted=fitSupra98VarisHatch(factory,donor);
  assert.equal(fitted.status,'candidate-window-frame-only');
  assert.equal(fitted.geometry.index.count,2286*3);
  assert.equal(fitted.geometry.attributes.position.count,1389);
  assert.equal(fitted.audit.excludedQuarterTriangles,3144);
  const uv=fitted.geometry.attributes.uv;
  for(let i=0;i<uv.count;i++){
    const j=fitted.sourceVertices[i];
    assert.ok(uv.getX(i)===source.getX(j)&&uv.getY(i)===source.getY(j),'preserve source UVs');
  }
  assert.ok(index.every((v,i)=>v===original.geometry.index.array[i]),'source index unchanged');
  assert.ok(fitted.audit.innerWidthRmsMm<3&&fitted.audit.innerHeightRmsMm<3);
  assert.ok(fitted.audit.apertureSamples>=50);
  console.log('Private hatch frame audit',JSON.stringify(fitted.audit));
  fitted.geometry.dispose();
});


test('shallow relief rejects a missing factory part',()=>{
  assert.throws(()=>fitSupra98VarisShallowHood(new Group(),new Group()),/mesh missing/);
});

test('explicit shallow carbon insert clears all sampled factory hood hinge poses without folding or changing paint contacts', {
  skip: !SUPRA_BASE_GLB || !SUPRA_VARIS_GLB ? 'requires both approved private objects' : false
}, async()=>{
  const [factory,donor]=await Promise.all([SUPRA_BASE_GLB,SUPRA_VARIS_GLB].map(async p=>
    (await loadVehicleGeometry(await readFile(p))).scene));
  const standard=fitSupra98VarisHood(factory,donor);
  const shallow=fitSupra98VarisShallowHood(factory,donor);
  try{
    assert.equal(shallow.status,'shallow-candidate-sampled-clear');
    assert.equal(shallow.clearance.samples.length,91);
    assert.ok(shallow.clearance.samples.every(row=>!row.paint.length&&!row.carbon.length));
    assert.ok(shallow.relief.rimVertices>0&&shallow.relief.relievedVertices>0);
    assert.equal(shallow.relief.originalSelfCrossings,0);
    assert.equal(shallow.relief.shallowSelfCrossings,0);
    assert.equal(shallow.relief.originalPaintCrossings,shallow.relief.shallowPaintCrossings);
    assert.ok(shallow.relief.outputTriangles>shallow.relief.sourceTriangles);
    const a=standard.paint.attributes.position,b=shallow.paint.attributes.position;
    assert.ok(a.count===b.count&&Array.from({length:a.count},(_,i)=>i).every(i=>
      a.getX(i)===b.getX(i)&&a.getY(i)===b.getY(i)&&a.getZ(i)===b.getZ(i)),'paint is unmodified');
    const n=new Vector3();
    for(let i=0;i<shallow.carbon.attributes.normal.count;i++)
      assert.ok(Math.abs(n.fromBufferAttribute(shallow.carbon.attributes.normal,i).length()-1)<1e-5);
    console.log('Private shallow relief',JSON.stringify(shallow.relief));
  }finally{
    standard.paint.dispose();standard.carbon.dispose();shallow.paint.dispose();shallow.carbon.dispose();
  }
});

test('lamp flange fitting rejects unknown factory lamp or glass',()=>{
  assert.throws(()=>fitSupra98VarisHatchLampFlange(new Group(),new Group()),/mesh missing/);
});

test('actual retained factory lamp flange is connected and restores the dense boundary without changing glass, lamp or donor',{
  skip:!SUPRA_BASE_GLB||!SUPRA_VARIS_GLB?'requires both approved private objects':false
},async()=>{
  const [factory,donor]=await Promise.all([SUPRA_BASE_GLB,SUPRA_VARIS_GLB].map(async p=>
    (await loadVehicleGeometry(await readFile(p))).scene));
  const watched=[factory.getObjectByName('boot_ok001_2'),factory.getObjectByName('stiv_r34_tailgateglass'),
    factory.getObjectByName('boot_ok001_1'),factory.getObjectByName('boot_ok001'),
    donor.getObjectsByProperty('isMesh',true).find(m=>m.name.includes('Wing6b_Paint'))];
  const copies=watched.map(m=>({m,index:m.geometry.index.array.slice(),attributes:Object.entries(m.geometry.attributes).map(([k,a])=>[k,a.array.slice()])}));
  const result=fitSupra98VarisHatchLampFlange(factory,donor);
  try{
    const {audit,flange}=result;
    assert.equal(result.status,'candidate-lamp-flange-only');
    assert.equal(audit.components,1);
    assert.equal(audit.flangeTriangles,16);
    assert.equal(flange.index.count,16*3);
    assert.ok(audit.boundarySamples>=1700);
    assert.ok(audit.mainGlass.maxAddedMm<=1&&audit.mainGlass.worseOver5Mm===0);
    assert.ok(audit.lampBefore.worseOver5Mm>100);
    assert.ok(audit.lampAfter.maxAddedMm<=1&&audit.lampAfter.worseOver5Mm===0);
    assert.ok(audit.nearFactoryAssembly.maxAddedMm<=1&&audit.nearFactoryAssembly.worseOver5Mm===0);
    assert.equal(audit.donorCrossings.crossings,0);
    assert.ok(audit.retainedLamp.crossings<=audit.factoryLamp.crossings);
    assert.ok(audit.retainedGlass.crossings<=audit.factoryGlass.crossings);
    assert.ok(audit.badgeCrossings.crossings>0,'unresolved donor badge contact must remain held');
    assert.ok(audit.holds.includes('runtime-hatch-hinge-and-motion'));
    assert.equal(audit.trialMotion.samples,41);
    assert.equal(audit.trialMotion.newNeighborAngles,0);
    assert.equal(audit.trialMotion.raisedSegmentAngles,0);
    assert.ok(audit.trialMotion.candidateContactAngles>0,'trial cannot claim clearance over an intersecting baseline');
    assert.equal(audit.trialMotion.status,'trial-hinge-only-not-runtime-clearance');
    assert.ok(flange.attributes.uv1&&flange.attributes.tangent,'preserve factory secondary UV and tangent frame');
    for(const {m,index,attributes} of copies){
      assert.deepEqual(m.geometry.index.array,index);
      for(const [k,a] of attributes)assert.deepEqual(m.geometry.attributes[k].array,a);
    }
    console.log('Private hatch assembly audit',JSON.stringify(audit));
  }finally{result.geometry.dispose();result.flange.dispose();}
});

test('private hatch GLB cannot export an incomplete or unverified assembly',async()=>{
  await assert.rejects(buildSupra98VarisHatchDocument(null,null,{}),/complete hatch assembly required/);
});

test('debadged hatch cannot admit unverified factory geometry',()=>{
  assert.throws(()=>fitSupra98VarisDebadgedHatch(new Group(),new Group()),/mesh missing/);
});

test('actual debadged hatch mounts the retained lamp flange with two independent closed solids and preserves stock badge',{
  skip:!SUPRA_BASE_GLB||!SUPRA_VARIS_GLB?'requires both approved private objects':false
},async()=>{
  const [factory,donor]=await Promise.all([SUPRA_BASE_GLB,SUPRA_VARIS_GLB].map(async p=>
    (await loadVehicleGeometry(await readFile(p))).scene));
  const badge=factory.getObjectByName('bonnet_ok001_2'),before=badge.geometry.attributes.position.array.slice(),
    badgeIndex=badge.geometry.index.array.slice();
  const result=fitSupra98VarisDebadgedHatch(factory,donor);
  try{
    assert.equal(result.status,'candidate-debadged-hatch-mounted');
    assert.equal(result.omittedFactoryBadge,badge.name);
    assert.ok(result.audit.stockRestorationRequired);
    assert.equal(badge.visible,true);
    assert.deepEqual(badge.geometry.attributes.position.array,before);
    assert.deepEqual(badge.geometry.index.array,badgeIndex);
    assert.equal(result.mounts.length,2);
    assert.equal(result.assembly.replaceFactoryMesh,'boot_ok001_2');
    assert.deepEqual(result.assembly.preserveFactoryMeshes,['boot_ok001','stiv_r34_tailgateglass','boot_ok001_1','boot_ok001_3','boot_ok001_4']);
    assert.equal(result.retainedFactoryPaint.index.count,203*3);
    assert.equal(result.audit.retainedFactoryTriangles+result.audit.removedFactoryOuterTriangles,factory.getObjectByName('boot_ok001_2').geometry.index.count/3);
    assert.ok(result.retainedFactoryPaint.attributes.uv1&&result.retainedFactoryPaint.attributes.tangent);
    assert.equal(result.assembly.materials.shell.role,'selected-body-paint');
    assert.equal(result.assembly.materials.flangeAndRetained.role,'selected-body-paint');
    for(const g of result.mounts){
      assert.equal(g.attributes.position.count,8);
      assert.equal(g.index.count,36);
      assert.ok(g.attributes.normal&&g.attributes.uv);
      const edges=new Map();
      for(let i=0;i<g.index.count;i+=3)for(let e=0;e<3;e++){
        const a=g.index.getX(i+e),b=g.index.getX(i+(e+1)%3),k=a<b?`${a}/${b}`:`${b}/${a}`;
        edges.set(k,(edges.get(k)??0)+1);
      }
      assert.ok([...edges.values()].every(n=>n===2),'closed tab manifold');
    }
    assert.ok(result.audit.mounts.spacingMm>200);
    assert.ok(result.audit.mounts.spansMm.every(x=>x>=2&&x<=28));
    assert.ok(result.audit.mounts.remainingSurfaceClearanceMm.every(x=>x>=1));
    assert.ok(result.audit.mounts.shellContactMm.every(x=>x<=.1));
    assert.ok(result.audit.mounts.flangeContactMm.every(x=>x<=.1));
    assert.equal(result.audit.trialMotion.newNeighborAngles,0);
    assert.equal(result.audit.trialMotion.raisedSegmentAngles,0);
    assert.ok(result.audit.holds.includes('runtime-hatch-hinge-and-motion'));
    // Material-preserving private export round-trip. No runner attachment,
    // source upload, registered staging object or public material is created.
    await MeshoptDecoder.ready;
    const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'draco3d.decoder':await draco.createDecoderModule(),'meshopt.decoder':MeshoptDecoder});
    const [factoryDoc,donorDoc]=await Promise.all([SUPRA_BASE_GLB,SUPRA_VARIS_GLB].map(async p=>io.readBinary(await readFile(p))));
    const originalMaterialCounts=[factoryDoc.getRoot().listMaterials().length,donorDoc.getRoot().listMaterials().length];
    const document=await buildSupra98VarisHatchDocument(factoryDoc,donorDoc,result),bytes=await io.writeBinary(document),
      loaded=await io.readBinary(bytes),root=loaded.getRoot(),nodes=root.listScenes()[0].listChildren();
    assert.equal(root.listMeshes().length,5);assert.equal(nodes.length,5);
    const repeat=await io.writeBinary(await buildSupra98VarisHatchDocument(factoryDoc,donorDoc,result));
    assert.deepEqual(repeat,bytes,'deterministic private GLB bytes');
    assert.deepEqual([factoryDoc.getRoot().listMaterials().length,donorDoc.getRoot().listMaterials().length],originalMaterialCounts);
    assert.equal(root.listMaterials().length,3);
    assert.equal(root.getExtras().activation,'held-until-runtime-and-private-publication-verified');
    const expected=[result.geometry,result.flange,result.retainedFactoryPaint,...result.mounts];
    for(let i=0;i<nodes.length;i++){
      const prim=nodes[i].getMesh().listPrimitives()[0],geo=expected[i];
      assert.deepEqual(Array.from(prim.getIndices().getArray()),Array.from(geo.index.array));
      const pos=prim.getAttribute('POSITION').getArray(),a=geo.attributes.position;
      assert.equal(pos.length,a.count*3);
      for(let j=0;j<a.count;j++)assert.deepEqual(Array.from(pos.slice(j*3,j*3+3)),[a.getX(j),a.getY(j),a.getZ(j)]);
      for(const [key,semantic] of [['normal','NORMAL'],['uv','TEXCOORD_0'],['uv1','TEXCOORD_1'],['tangent','TANGENT']]){
        const attr=geo.attributes[key];if(!attr)continue;
        const values=prim.getAttribute(semantic).getArray(),getters=['getX','getY','getZ','getW'];
        for(let j=0;j<attr.count;j++)for(let k=0;k<attr.itemSize;k++)assert.ok(Math.abs(values[j*attr.itemSize+k]-attr[getters[k]](j))<1e-6);
      }
      assert.equal(nodes[i].getExtras().partRole,i<3?'selected-body-paint':'interior-plastic');
    }
    assert.ok(nodes[1].getMesh().listPrimitives()[0].getAttribute('TEXCOORD_1'));
    assert.ok(nodes[2].getMesh().listPrimitives()[0].getAttribute('TANGENT'));
    assert.equal(nodes[0].getMesh().listPrimitives()[0].getMaterial().getName(),result.assembly.materials.shell.name);
    assert.ok(nodes[0].getMesh().listPrimitives()[0].getMaterial().getExtension('KHR_materials_specular'));
    console.log('Private export round trip',JSON.stringify({bytes:bytes.byteLength,sha256:createHash('sha256').update(bytes).digest('hex'),parts:nodes.length}));
    console.log('Private mount geometry audit',JSON.stringify({mounts:result.audit.mounts,trialMotion:result.audit.trialMotion}));
  }finally{result.geometry.dispose();result.flange.dispose();result.retainedFactoryPaint.dispose();result.mounts.forEach(g=>g.dispose());}
});

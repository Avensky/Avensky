import test from "node:test";
import assert from "node:assert/strict";
import { textureReport } from "../scripts/fleet-textures.mjs";
import bays from "../src/vehicles/engine/fleetBays.json" with { type:"json" };
import { roadCatalog as fleet } from "../src/vehicles/roadCatalog.ts";


test("every normalized vehicle has a known inspection layout",async()=>{
  const {trialEngine}=await import("../src/vehicles/engine/enginePose.ts");
  assert.deepEqual(Object.keys(bays).sort(),fleet.map(row=>row.id).sort());
  for(const row of fleet){
    assert.equal(trialEngine(row.id),row.kind!=="Motorcycle" && !row.id.startsWith("review-model-3-"));
    assert.match(bays[row.id],/^(?:(?:transverse-)?I4(?:-hybrid)?|I6|V6|(?:mid-)?V8|F4|motorcycle|electric)$/);
  }
  assert.equal(bays["review-tacoma-trd-pro-2024"],"I4-hybrid");
  assert.equal(bays["review-wrangler-rubicon-4xe-2024"],"I4-hybrid");
  assert.equal(bays["review-corvette-stingray-c8-2019"],"mid-V8");
  assert.equal(bays["review-civic-ek9-spoon"],"transverse-I4");
  assert.equal(bays["review-miata-mx5-base"],"I4");
  assert.equal(bays["review-miata-mx5-mx5"],"I4");
  assert.equal(trialEngine("review-unknown"),false);
});

function glb(change=()=>{}){
  const doc={meshes:[{primitives:[{material:0,attributes:{TEXCOORD_0:0}}]}],
    materials:[{pbrMetallicRoughness:{baseColorTexture:{index:0}}}],
    textures:[{extensions:{EXT_texture_webp:{source:0}}}],
    images:[{bufferView:0}],bufferViews:[{buffer:0,byteLength:8}]};
  change(doc);
  const data=JSON.stringify(doc);
  const end=20+Math.ceil(data.length/4)*4;
  const b=Buffer.alloc(end+16,32);
  b.write("glTF");b.writeUInt32LE(2,4);b.writeUInt32LE(b.length,8);
  b.writeUInt32LE(end-20,12);b.write("JSON",16);b.write(data,20);
  b.writeUInt32LE(8,end);b.write("BIN\0",end+4);
  return b;
}
test("check extension texture links, embedded ranges and per-primitive UVs",()=>{
  assert.equal(textureReport(glb()).images,1);
  assert.deepEqual(textureReport(glb()).problems,[]);
  assert.equal(textureReport(glb(d=>d.images=[])).problems.length,1);
  assert.equal(textureReport(glb(d=>d.bufferViews[0].byteLength=9)).problems.length,1);
  assert.equal(textureReport(glb(d=>d.textures=[])).problems.length,1);
  assert.deepEqual(textureReport(glb(d=>d.meshes[0].primitives[0].attributes={})).missingUV,["0:0"]);
});
test("white untextured slots are review candidates, not broken references",()=>{
  const report=textureReport(glb(d=>d.materials=[{}]));
  assert.deepEqual(report.whiteSlots,[0]);
  assert.deepEqual(report.problems,[]);
});

test("Model 3 custom finishes bypass factory blue and restore all nine panels",async()=>{
  const {Group,Mesh,MeshStandardMaterial,BoxGeometry}=await import("three");
  const {applyTrialPaint,finishes}=await import("../src/vehicles/cosmetics/trialFinish.ts");
  const root=new Group(), geo=new BoxGeometry();
  const body=new MeshStandardMaterial({vertexColors:true});
  body.name="Vertex finish";
  const parts=Array.from({length:9},()=>new Mesh(geo,body));
  const glass=new MeshStandardMaterial();
  glass.name="AL_MATERIAL_00005";
  const pane=new Mesh(geo,glass);
  root.add(...parts,pane);
  for(const finish of Object.keys(finishes)){
    const reset=applyTrialPaint(root,"review-model-3-standard-source",{color:"#ff3300",finish});
    assert.ok(parts.every(m=>m.material!==body && !m.material.vertexColors &&
      m.material.color.getHexString()==="ff3300"));
    assert.equal(pane.material,glass);
    assert.equal(body.vertexColors,true);
    reset();
    assert.ok(parts.every(m=>m.material===body));
  }
  body.dispose();glass.dispose();geo.dispose();
});

test("Model 3 optical covers are independent of cabin tint and the cached material",async()=>{
  const {Group,Mesh,MeshStandardMaterial,BoxGeometry,Texture}=await import("three");
  const {prepareTrialSurfaces}=await import("../src/vehicles/tools/trialSurfaces.ts");
  const root=new Group(), geo=new BoxGeometry(), map=new Texture();
  const source=new MeshStandardMaterial({map,metalness:1,roughness:0});
  source.name="AL_MATERIAL_00010";
  const cover=new Mesh(geo,source);
  root.add(cover);
  const release=prepareTrialSurfaces("review-model-3-standard-source",root);
  assert.equal(cover.material.transparent,true);
  assert.equal(cover.material.depthWrite,false);
  assert.equal(cover.material.metalness,0);
  assert.equal(cover.material.map,map);
  assert.ok(!cover.material.userData.cabinWindow);
  release();
  assert.equal(cover.material,source);
  assert.equal(source.transparent,false);
  const other=prepareTrialSurfaces("review-model-3-realistic-graphics",root);
  assert.equal(cover.material,source);
  other();
  geo.dispose();map.dispose();source.dispose();
});

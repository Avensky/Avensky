import test from "node:test";
import assert from "node:assert/strict";
import { zipSync } from "fflate";
import { versions, plantDigest, streetPalm, installedPlant, originalPlants, plants, plantTypes, plantingPieces, plantType, plantModel } from "../src/worldBuilder/planting/catalog.ts";
import { readPlantPack } from "../src/worldBuilder/planting/readPlantPack.ts";
import { specimens } from "../src/worldBuilder/planting/verges.ts";
import { pieceById, makePieceObject, emptyLayout, layoutJSON, parseLayoutText } from "../src/worldBuilder/document/layoutDocument.ts";
import { terrainPatch } from "../src/worldBuilder/document/terrainGrid.ts";
import { searchWorldProps, worldProp } from "../src/worldBuilder/props/worldPropCatalog.ts";
import { meadowModels, meadowPath } from "../src/worldBuilder/generation/regionalMeadow.ts";
import { colliderBox } from "../src/worldBuilder/generation/excavation.ts";
import { circleKits, roundabout } from "../src/worldBuilder/generation/roundabouts.ts";
import { plantingGround } from "../src/worldBuilder/generation/coastalPlanting.ts";

const make=(id,i=0)=>makePieceObject(pieceById(id),id+"-"+i,id,[i*15,0,0],37);
const ground=terrainPatch("soil","Soil",[-140,140].map(z=>[-140,140].map(x=>[x,-.09,z])),"#627237","terrain-grid","grass");
test("Distinct verified models, two river ground surfaces and lake trees are searchable and survive a save",()=>{
  assert.equal(plants.length,117);
  assert.equal(originalPlants.length,100);
  assert.equal(plants.filter(p=>installedPlant(p,100)).length,100);
  assert.equal(plants.filter(p=>installedPlant(p,108)).length,108);
  assert.equal(streetPalm("avenue",24,111).id,"plant-Helios3_01");
  assert.ok(plants.every(p=>installedPlant(p,117) && !installedPlant(p,0)));
  assert.equal(new Set(plants.map(p=>p.sha256)).size,117);
  assert.equal(new Set(plants.map(p=>p.path)).size,117);
  assert.deepEqual(new Set(plants.map(p=>p.group)),new Set(plantTypes));
  for(const p of plants){
    assert.match(p.sha256,/^[a-f0-9]{64}$/);
    assert.equal(plantType(p.id),p.group);
    assert.equal(worldProp(p.id).collision,"none");
    assert.equal(worldProp(p.id).delivery,"local-pack");
  }
  for(const model of meadowModels)assert.equal(plantModel("plant-"+model).path,meadowPath(model));
  const find=query=>searchWorldProps(query,{include:p=>p.category==="greenery"}).map(p=>p.id);
  assert.equal(find("Swamp Forest").filter(plantModel).length,45);
  for(const id of ["street-tree","scenic-pine","scenic-grass-grid-lush","scenic-grass-floor-lush"])assert.ok(find("River Crossing").includes(id),id);
  const lake=["stage-tree-pine-2","stage-tree-spruce-2"];
  for(const id of lake)assert.ok(find("Lake Aster").includes(id),id);
  const ids=[...plantingPieces.map(p=>p.id),...lake];
  const saved=parseLayoutText(layoutJSON({...emptyLayout("planting"),objects:ids.map(make)}));
  assert.deepEqual(saved.objects.map(o=>o.piece),ids);
});
test("Mixed verges respect rotated pavement, solid props, open water and low detail budgets",()=>{
  const bed=make("plant-bed");
  bed.size=[54,.6,54];
  const road=make("section-street-2");
  road.position[1]=-.34;
  const wall=colliderBox("building","city-building",[-10,0,7],[6,9,9],"#abcdef",28);
  const pond=colliderBox("pond","excavated-water",[12,-1,-10],[12,2,15],"#abcdef",20,false);
  const list=[bed,road,ground,wall,pond];
  const field=plantingGround(list,true);
  const batch=specimens(list);
  assert.deepEqual(batch,specimens(list));
  assert.ok(batch.length>900 && batch.length<=3600);
  assert.ok(specimens(list,true).length<=900);
  assert.equal(new Set(batch.map(p=>p.model.id)).size,5);
  assert.ok(batch.every(p=>p.model.group!=="Hedges"));
  assert.ok(batch.some(p=>p.id===road.id));
  for(const {position:[x,y,z],size:[w,h,d]} of batch){
    assert.ok(Math.abs(y+.045*h+.09)<.001);
    assert.ok(!field.blocked(x,-.09,z,Math.hypot(w,d)/2));
  }
  assert.equal(specimens([bed,ground,{...pond,position:[0,-1,0],size:[100,2,100]}]).length,0);
  assert.equal(specimens([{...bed,position:[0,8,0]},ground]).length,0);
});
test("All roundabouts support surrounding plants without protruding into paved areas",()=>{
  for(const kit of circleKits){
    const objects=[ground,...roundabout(kit)];
    assert.ok(specimens(objects.slice(1),true).length>0,"flat editor map "+kit.id);
    const field=plantingGround(objects,true);
    const batch=specimens(objects,true);
    assert.ok(batch.some(p=>p.id.startsWith("verge-")),kit.id);
    const owners=new Map(objects.map(o=>[o.id,o.piece]));
    for(const {id,position:[x,,z],size:[w,,d],model} of batch){
      const r=Math.hypot(w,d)/2;
      if(owners.get(id)==="circle-garden-cove"){
        assert.ok(Math.hypot(x,z)+r<9.5 && Math.hypot(x,z)-r>1.4);
      } else if(owners.get(id)==="plant-hedge-row"){
        assert.equal(model.group,"Hedges");
        assert.ok(Math.hypot(x,z)-r>34);
      } else assert.ok(!field.blocked(x,-.09,z,r));
    }
  }
});
test("Incomplete, compressed and modified plant packs fail before installation",async()=>{
  const first=plants[0], name=first.path.slice(1);
  const pack=(files,level=0)=>new Blob([zipSync(files,{level})]);
  await assert.rejects(readPlantPack(pack({})),/Missing/);
  await assert.rejects(readPlantPack(pack({[name]:new Uint8Array(first.bytes)},6)),/Missing/);
  await assert.rejects(readPlantPack(pack({[name]:new Uint8Array(first.bytes)})),/verification/);
});
test("Continuous hedges fill the rotated footprint with overlap and keep one owner",()=>{
  const row=make("plant-hedge-row",2);
  for(const low of [false,true])for(const length of [.55,12.5,29,300]){
    row.size=[.82,1.2,length];
    const tiles=specimens([row],low);
    assert.ok(tiles.length && tiles.length<=(low?96:240));
    const a=row.yaw*Math.PI/180;
    let end=-length/2;
    for(const [i,p] of tiles.entries()){
      const x=p.position[0]-row.position[0],z=p.position[2]-row.position[2];
      const t=x*Math.sin(a)+z*Math.cos(a);
      assert.equal(p.id,row.id);
      assert.equal(p.yaw,row.yaw);
      assert.ok(Math.abs(x*Math.cos(a)-z*Math.sin(a))<1e-5);
      assert.ok(i?t-p.size[2]/2<end:Math.abs(t-p.size[2]/2-end)<1e-5);
      end=t+p.size[2]/2;
    }
    assert.ok(Math.abs(end-length/2)<1e-5);
  }
});
test("Helios pack upgrades preserve all earlier revisions and select palms by height",()=>{
  assert.deepEqual(versions.map(v=>v.length),[100,108,111,117]);
  for(const pack of versions){
    assert.equal(plants.filter(p=>installedPlant(p,pack.length)).length,pack.length);
    for(const p of pack)assert.equal(plantDigest(plantModel(p.id),pack.length),p.sha256);
  }
  const old=versions[2];
  assert.equal(old.filter(p=>plantModel(p.id).sha256!==p.sha256).length,6);
  assert.equal(plants.filter(p=>p.group==="Palms").length,12);
  for(const h of [13,25]){
    const picked=new Set();
    for(let i=0;i<80;i++){
      const id="row-"+i, palm=streetPalm(id,h);
      assert.equal(palm.size[1]>=19,h>=19);
      assert.equal(streetPalm(id,h),palm);
      assert.ok(installedPlant(streetPalm(id,h,111),111));
      picked.add(palm.id);
    }
    assert.equal(picked.size,3);
  }
});

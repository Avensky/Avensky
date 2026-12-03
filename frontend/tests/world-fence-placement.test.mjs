import test from "node:test";
import assert from "node:assert/strict";
import { Zip, ZipPassThrough, strToU8, zipSync } from "fflate";
import { previewChunk, readChunkPlan } from "../src/worldBuilder/generation/chunkPlan.ts";
import { linkDistricts } from "../src/worldBuilder/generation/districtLink.ts";
import { Vector3 } from "three";
import { addPiece, emptyLayout, parseLayoutText, layoutJSON } from "../src/worldBuilder/document/layoutDocument.ts";
import { scopeBounds } from "../src/worldBuilder/document/layoutScopes.ts";
import { harborLoop, harborLoopMap } from "../src/worldBuilder/generation/harborLoop.ts";
import { guardrail } from "../src/worldBuilder/generation/harborPieces.ts";
import { lakeAster } from "../src/worldBuilder/generation/lakeAster.ts";
import { riverValley } from "../src/worldBuilder/generation/riverValley.ts";
import { placeLandscape, sides } from "../src/worldBuilder/generation/landscapePlacement.ts";
import { fenceShapes, straight } from "../src/worldBuilder/fences/catalog.ts";
import { extractFenceKit, fitFences } from "../src/worldBuilder/fences/fencePack.ts";
import { fenceTransforms } from "../src/worldBuilder/fences/fenceTransforms.ts";

test("both generators append on every side of an existing harbor without replacing its project or spawns",()=>{
  const base=harborLoop(), original=structuredClone(base);
  for (const source of [lakeAster(),riverValley()]) {
    for (const side of sides) {
      const {doc,id,previous,area,live}=placeLandscape(base,source,side,harborLoopMap());
      assert.ok(live);
      assert.equal(doc.map_id,base.map_id);
      assert.equal(doc.title,base.title);
      assert.deepEqual(doc.spawns,base.spawns);
      assert.deepEqual(doc.objects.slice(0,base.objects.length),base.objects);
      assert.deepEqual(doc.groups.slice(0,base.groups.length),base.groups);
      assert.equal(doc.objects.length,base.objects.length+source.objects.length);
      assert.equal(doc.valley,undefined);
      assert.ok(scopeBounds(doc,id));
      assert.ok([0,2].some(i=>area.min[i]>=previous.max[i]+12 || area.max[i]<=previous.min[i]-12));
      assert.equal(parseLayoutText(layoutJSON(doc)).objects.length,doc.objects.length);
    }
  }
  assert.deepEqual(base,original);
});

test("existing IDs and local river controls survive another district",()=>{
  const base=riverValley();
  base.groups[0].id="land-1";
  const result=placeLandscape(base,lakeAster(),"East");
  assert.equal(result.id,"land-2");
  assert.ok(result.omitted>0);
  assert.ok(result.doc.objects.length<=2048);
  assert.deepEqual(result.doc.valley,base.valley);
});

test("nine placeable pieces retain a portable collision representation and no private files",()=>{
  let doc=emptyLayout("harbor_loop");
  for (const [id] of fenceShapes) doc=addPiece(doc,id,[0,0,0]);
  assert.equal(doc.objects.length,9);
  assert.ok(doc.objects.every(o=>o.solid && o.parts.length && o.destruction.enabled));
  assert.doesNotMatch(layoutJSON(doc),/blob:|BaseColor|data:image/);
  const panel=guardrail("test",0,0,3,0,5,.3);
  const [matrix]=fenceTransforms(panel);
  for (const x of [-.5,.5]) assert.ok(Math.abs(new Vector3(x,0,0).applyMatrix4(matrix).y*panel.size[1]-x*.3)<1e-6);
  const old={...panel,piece:straight,size:[.6,1.05,12],parts:[{shape:"box",size:[1,1,1],position:[0,.5,0]}]};
  const segments=fenceTransforms(old);
  assert.equal(segments.length,4);
  assert.equal(new Vector3(-.5,0,0).applyMatrix4(segments[0]).z,-.5);
  assert.equal(new Vector3(.5,0,0).applyMatrix4(segments.at(-1)).z,.5);
});

test("read a nested supplier ZIP locally and normalize the nine named assemblies using synthetic geometry",async()=>{
  const names=["highway_fence_01_01","highway_fence_01_pole_01","highway_fence_01_pole_02","highway_fence_01_pole_03",
    "fence_A_bended_01","fence_B_bended_01","fence_A_rounded_01","fence_B_rounded_01",
    "highway_fence_end_01","fence_attach_01","fence_rounded_attach_A_01"];
  const maps=Object.fromEntries(names.map(n=>["PBR/"+n+"_BaseColor.jpg",new Uint8Array([255,216,255,217])]));
  const part=name=>"g "+name+"\nusemtl highway_fence_01_04\nv 0 1 0\nv 2 1 0\nv 1 3 1\nvt 0 0\nvt 1 0\nvt 1 1\nf -3/-3 -2/-2 -1/-1\n";
  const obj=fenceShapes.map(s=>part(s[1])).join("")+Array.from({length:18},(_,i)=>part("pole_"+String(i).padStart(2,"0"))).join("");
  // Stored entries with sizes in trailing data descriptors, including a nested ZIP.
  const chunks=[];
  const archive=new Zip((error,bytes)=>{if(error) throw error;chunks.push(bytes);});
  for(const [name,data] of Object.entries({"road/Road_Highway_Fence.obj":strToU8(obj),"PBR.zip":zipSync(maps)})) {
    const entry=new ZipPassThrough(name);
    archive.add(entry);
    entry.push(data,true);
  }
  archive.end();
  const file=new Blob(chunks);
  const result=await extractFenceKit(file);
  assert.equal(result.images.size,11);
  const fitted=fitFences({obj:result.obj,slots:names});
  assert.equal(fitted.size,9);
  assert.equal(fitted.get(straight).attributes.position.count,12);
  assert.throws(()=>fitFences({obj:"",slots:names}),/Missing mesh/);
  await assert.rejects(extractFenceKit(new Blob([zipSync({"wrong.txt":strToU8("no")})])),/Select road-fence-kit/);
});

test("reusable plans grow a chain of uniquely named, linked city districts",()=>{
  let doc=harborLoop();
  const plan={version:1,recipe:{kind:"city",seed:17,blocks:2},anchor:null,side:"North",connect:true};
  assert.deepEqual(readChunkPlan(JSON.stringify(plan)),plan);
  assert.throws(()=>readChunkPlan(JSON.stringify({...plan,recipe:{...plan.recipe,blocks:200}})));
  assert.throws(()=>previewChunk(doc,{...plan,anchor:"missing"}));
  assert.throws(()=>readChunkPlan(" ".repeat(8200)));
  const names=new Set();
  for(let i=0;i<4;i++) {
    const before=structuredClone(doc);
    const next=previewChunk(doc,plan);
    assert.deepEqual(doc,before);
    assert.ok(next.link,next.reason);
    assert.equal(next.link.from,plan.anchor??"harbor-district");
    assert.throws(()=>linkDistricts(next.doc,next.id,next.link.from),/already share/);
    names.add(next.doc.groups.find(g=>g.id===next.id).name);
    doc=parseLayoutText(layoutJSON(next.doc));
    plan.anchor=next.id;
  }
  assert.equal(names.size,4);
  assert.ok(doc.objects.length<=2048);
});

test("shoreline approaches clear the seabed, preserve Harbor and reject blocked sides",()=>{
  const base=harborLoop();
  for(const source of [lakeAster(),riverValley()]) {
    for(const side of ["North","South","East"]) {
      const p=placeLandscape(base,source,side);
      const join=()=>linkDistricts(p.doc,"harbor-district",p.id,true);
      if(side==="East") {assert.throws(join,/No clear/);continue;}
      const link=join();
      assert.ok(link.length<350);
      assert.deepEqual(link.doc.objects.slice(0,base.objects.length),base.objects);
      assert.deepEqual(link.doc.spawns,base.spawns);
    }
  }
});

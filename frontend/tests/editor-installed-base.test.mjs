import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { encodeEditorApplyRequest, editorApplyRequestBytes, needsInstalledEditorBase, prepareInstalledEditorBase } from "../src/worldBuilder/document/editorApplyRequest.ts";
import { createInstalledEditorBaseLoader } from "../src/worldBuilder/state/installedEditorBase.ts";
import { resolveInstalledEditorRequest } from "./helpers/editorInstalledBase.mjs";

const asBytes = text => new TextEncoder().encode(text).buffer;
function world(count = 2050, map_id = "binational_practice") {
  return { schema_version: 2, map_id, coordinate_system: {units:"meters",up_axis:"y",forward_axis:"-z"},
    cell:[6000,14000],surface:{road_y:0},layout:{kind:"fixed_grid",origin:[0,0],size:[1,1]},visuals:[],roads:[],buildings:[],
    metadata:{name:"Editable bay",description:"Keep the complete source"},
    authored_layout:{format:"avenlab-world-layout",version:1,map_id,title:"Bay",base:"replace",repeat:false,ground:false,
      spawns:[{id:"arrival",position:[0,1,0],yaw:0}],
      objects:Array.from({length:count},(_,i)=>({id:`p-${i}`,name:`Piece ${i}`,piece:"block",position:[i,0,0],size:[1,2,3],yaw:0,
        color:"#778899",locked:false,solid:true,parts:[{shape:"box",position:[0,0,0],size:[1,1,1]}]}))}};
}
const baseFor = doc => prepareInstalledEditorBase(asBytes(JSON.stringify(doc)+"\n"));
function reverseKeys(value) {
  if (Array.isArray(value)) return value.map(reverseKeys);
  return value && typeof value === "object" ? Object.fromEntries(Object.entries(value).reverse().map(([key,item])=>[key,reverseKeys(item)])) : value;
}

test("small requests keep their complete document and options without an installed-base fetch", () => {
  const document=world(3,"small_district"),options={world_id:42,test_vehicle:"sport",runway_id:"north"};
  assert.equal(needsInstalledEditorBase(document,options),false);
  const request=encodeEditorApplyRequest(document,options);
  assert.deepEqual(request,{...options,document});assert.equal(request.document,document);assert.equal(request.installed_base,undefined);
  assert.equal(editorApplyRequestBytes(request),Buffer.byteLength(JSON.stringify({type:"social_request",...request,action:"editor_apply",request_id:"social-"+Number.MAX_SAFE_INTEGER})));
});

test("base identity hashes exact raw UTF-8 bytes, whitespace and trailing newline", async () => {
  const doc=world(2);doc.metadata.description="湾の街";
  const raw=JSON.stringify(doc,null,2)+"\n",base=await prepareInstalledEditorBase(asBytes(raw));
  assert.equal(base.sha256,createHash("sha256").update(raw).digest("hex"));assert.deepEqual(base.document,doc);
  assert.notEqual(base.sha256,(await prepareInstalledEditorBase(asBytes(raw.trimEnd()))).sha256);
});

test("unchanged large source, reordered JSON keys and all header metadata roundtrip without object upserts", async () => {
  const original=world(),base=await baseFor(original),draft=reverseKeys(original);
  draft.metadata.description="Reviewed edit header";draft.authored_layout.title="Edited title";
  draft.authored_layout.groups=[{id:"group",name:"Two pieces",members:["p-0","p-1"]}];
  const before=structuredClone(base),request=encodeEditorApplyRequest(draft,{},base);
  assert.equal(request.document.authored_layout.objects.length,0);assert.deepEqual(request.installed_base.remove,[]);
  assert.deepEqual(resolveInstalledEditorRequest(request,base.document),draft);
  assert.deepEqual(base,before);assert.equal(draft.authored_layout.objects.length,2050);
  assert.ok(editorApplyRequestBytes(request)<1024*1024);
});

test("full-record upserts, removals and appended pieces preserve source arrays and full metadata", async () => {
  const original=world(),base=await baseFor(original),draft=structuredClone(original);
  draft.authored_layout.objects[0].parts[0].size=[3,2,1];
  draft.authored_layout.objects.splice(1,1);
  draft.authored_layout.objects.push({...structuredClone(original.authored_layout.objects[0]),id:"new-piece",name:"Added piece"});
  draft.authored_layout.spawns[0].position=[7,8,9];draft.team_spawns={red:[{chunk:[0,0],local:[7,9]}],blue:[]};
  const options={world_id:Number.MAX_SAFE_INTEGER,test_vehicle:"v".repeat(96),runway_id:"r".repeat(96)};
  const request=encodeEditorApplyRequest(draft,options,base);
  assert.deepEqual(request.document.authored_layout.objects.map(item=>item.id),["p-0","new-piece"]);
  assert.deepEqual(request.installed_base.remove,["p-1"]);
  assert.deepEqual(resolveInstalledEditorRequest(request,base.document),draft);
  assert.deepEqual(Object.keys(request.installed_base).sort(),["map_id","remove","sha256"]);
  for(const key of Object.keys(options))assert.equal(request[key],options[key]);
});

test("invalid source identity, missing IDs and duplicate IDs are rejected before encoding", async () => {
  const original=world(),base=await baseFor(original);
  for(const corrupt of [doc=>{delete doc.authored_layout.objects[0].id;},doc=>{doc.authored_layout.objects[1].id="p-0";}]){
    const draft=structuredClone(original);corrupt(draft);
    assert.throws(()=>encodeEditorApplyRequest(draft,{},base),/invalid, missing or duplicate/);
    await assert.rejects(baseFor(draft),/invalid, missing or duplicate/);
  }
  assert.throws(()=>encodeEditorApplyRequest(original,{}, {...base,sha256:"bad"}),/source identity/);
  const different=world();different.authored_layout.map_id="other";
  await assert.rejects(baseFor(different),/complete installed/);
  assert.throws(()=>encodeEditorApplyRequest(different,{},base),/different map/);
  assert.throws(()=>encodeEditorApplyRequest(world(2050,"other"),{},base),/2,048/);
  assert.equal(needsInstalledEditorBase(world(2050,"other")),false);
});

test("stable merge rejects existing-piece reorder or inserted-middle additions rather than losing ordering", async () => {
  const original=world(),base=await baseFor(original),draft=structuredClone(original);
  [draft.authored_layout.objects[0],draft.authored_layout.objects[1]]=[draft.authored_layout.objects[1],draft.authored_layout.objects[0]];
  assert.throws(()=>encodeEditorApplyRequest(draft,{},base),/retain existing piece order/);
  const inserted=structuredClone(original);inserted.authored_layout.objects.splice(2,0,{...structuredClone(inserted.authored_layout.objects[0]),id:"middle"});
  assert.throws(()=>encodeEditorApplyRequest(inserted,{},base),/append new pieces/);
});

test("submitted-object, complete-document and UTF-8 transport budgets remain bounded", async () => {
  const original=world(),base=await baseFor(original),draft=structuredClone(original);
  for(const item of draft.authored_layout.objects)item.color="#aabbcc";
  assert.throws(()=>encodeEditorApplyRequest(draft,{},base),/more than 2,048/);
  draft.authored_layout.objects[2048]=original.authored_layout.objects[2048];draft.authored_layout.objects[2049]=original.authored_layout.objects[2049];
  assert.equal(encodeEditorApplyRequest(draft,{},base).document.authored_layout.objects.length,2048);
  const oversized=structuredClone(original);oversized.metadata.description="湾".repeat(350000);
  assert.ok(Buffer.byteLength(JSON.stringify(oversized))<2*1024*1024);
  assert.throws(()=>encodeEditorApplyRequest(oversized,{},base),/1 MiB live request/);
  oversized.metadata.description="湾".repeat(750000);
  assert.throws(()=>encodeEditorApplyRequest(oversized,{},base),/2 MiB resolved document/);
});

test("the fixed installed loader shares exact bytes and digest and retries a failed read", async () => {
  const raw=JSON.stringify(world(2))+"\n";let reads=0;
  const loader=createInstalledEditorBaseLoader(async(url,options)=>{
    reads++;assert.equal(url,"/world-builder/binational_practice_colliders.json");assert.equal(options.cache,"no-cache");
    return new Response(raw);
  });
  const [a,b]=await Promise.all([loader(),loader()]);assert.equal(a,b);assert.equal(reads,1);
  assert.equal((await loader()).sha256,createHash("sha256").update(raw).digest("hex"));assert.equal(reads,1);
  let retries=0;const retry=createInstalledEditorBaseLoader(async()=>++retries===1?new Response("unavailable",{status:503}):new Response(raw));
  await assert.rejects(retry(),/unavailable/);assert.equal((await retry()).sha256,a.sha256);assert.equal(retries,2);
});

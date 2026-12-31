import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { emptyLayout, layoutJSON, parseLayoutText, updatePiece } from "../src/worldBuilder/document/layoutDocument.ts";
import { placeSceneKit, sceneTemplate } from "../src/worldBuilder/generation/sceneKits.ts";
import { detailedLoftPlacements } from "../src/worldBuilder/models/loftInterior13.ts";
import { modelAsset } from "../src/worldBuilder/models/modelCatalog.ts";
import { CORNER_HOTEL_ACCESS, CORNER_HOTEL_ASSET_IDS, cornerHotelDescriptor, cornerHotelAccessAssets,
  cornerHotelRequiredModels, cornerHotelDeliveryAvailable, readCornerHotelDescriptor,
  decodeCornerHotelCollision, verifyCornerHotelBytes, assertCornerHotelAccessReady } from "../src/worldBuilder/models/cornerHotelAccess.ts";
import original from "../src/worldBuilder/generation/loftInterior13Layout.json" with { type: "json" };
const blank = () => emptyLayout("corner_hotel_review");
const near = (a, b) => assert.ok(Math.abs(a-b) < .00001, `${a} != ${b}`);
const fixture = () => ({format:"avensky-corner-hotel-access-collision",version:1,
  assets:cornerHotelDescriptor.assets.map(asset => ({...structuredClone(asset),
    colliders:[{role:"walls",vertices:[[0,0,0],[.5,0,0],[0,.5,.5]],indices:[[0,1,2]]}]}))});

test("Corner Hotel metadata never publishes private triangles or activates delivery", () => {
  assert.equal(cornerHotelDescriptor.ready, false);
  assert.deepEqual(cornerHotelAccessAssets.map(asset => asset.id), CORNER_HOTEL_ASSET_IDS);
  assert.ok(cornerHotelAccessAssets.every(asset => asset.colliders.length === 0 && asset.render_roles === "mesh-extras"));
  assert.equal(cornerHotelAccessAssets[0].collision_kind, "measured-mesh");
  assert.ok(cornerHotelAccessAssets.slice(1).every(asset => asset.collision_kind === "authored-proxy"));
  const bad = structuredClone(cornerHotelDescriptor);
  bad.assets[0].colliders = fixture().assets[0].colliders;
  assert.throws(() => readCornerHotelDescriptor(bad), /must not contain vendor triangles/);
  const registry = JSON.parse(readFileSync(new URL("../scripts/staging-private-asset-catalogs.json", import.meta.url)));
  assert.ok(!registry.some(path => path.includes("corner-hotel")));
  const pending = JSON.parse(readFileSync(new URL("../scripts/pending-corner-hotel-access.json", import.meta.url)));
  assert.equal(pending.length, 4);
  assert.equal(pending.reduce((sum, item) => sum + item.size, 0), 14_721_780);
  assert.deepEqual(pending.find(item => item.url.endsWith(".bin")), cornerHotelDescriptor.collision);
});

test("the complete kit preserves all nineteen original furniture transforms and editable identities", () => {
  const template = sceneTemplate(blank(), CORNER_HOTEL_ACCESS).objects;
  assert.equal(template.length, 22);
  const furniture = template.filter(item => item.model.asset.startsWith("loft13-"));
  assert.equal(furniture.length, 19);
  assert.equal(new Set(furniture.map(item => item.model.asset)).size, 13);
  assert.ok(!template.some(item => ["tricities-corneroffice","loft13-shell"].includes(item.model.asset)));
  for (const source of original.placements.filter(item => item.asset !== "loft13-shell")) {
    const placed = furniture.find(item => item.id.endsWith(source.id));
    assert.ok(placed, source.id);
    near(placed.position[0], -.9-source.position[2]);
    near(placed.position[1], 7.205+source.position[1]);
    near(placed.position[2], 9.70806+source.position[0]);
    near(((placed.yaw-source.yaw+90)%360+360)%360, 0);
    assert.deepEqual(placed.size, modelAsset(source.asset).size);
    assert.equal(placed.model.source_sha256, modelAsset(source.asset).lods[0].sha256);
  }
  const placed = placeSceneKit(blank(), CORNER_HOTEL_ACCESS, null, [30, 2, -40], 90);
  assert.equal(placed.layout.ground, false); assert.equal(placed.layout.repeat, false);
  for (const [index, source] of template.entries()) {
    const item = placed.layout.objects[index];
    assert.equal(item.id, placed.groupId+"-"+source.id);
    near(item.position[0], 30+source.position[2]); near(item.position[1], 2+source.position[1]);
    near(item.position[2], -40-source.position[0]); assert.deepEqual(item.model, source.model);
  }
  const sofa = placed.layout.objects.find(item => item.id.endsWith("loft13-sofa-a"));
  const edited = updatePiece(placed.layout, sofa.id, {position:[18,9,-12],yaw:35});
  assert.deepEqual(parseLayoutText(layoutJSON(edited)), edited);
  const copied = placeSceneKit(edited, "group:"+placed.groupId, null, [-30,1,40], 180).layout;
  assert.equal(copied.objects.length,44); assert.equal(new Set(copied.objects.map(item => item.id)).size,44);
  assert.deepEqual(parseLayoutText(layoutJSON(copied)),copied);
  assert.deepEqual(sceneTemplate(blank(), CORNER_HOTEL_ACCESS).objects, template);
});

test("all twenty-two nearby pieces share the bounded interior detail budget", () => {
  const items = sceneTemplate(blank(), CORNER_HOTEL_ACCESS).objects.map((item,index) => ({id:item.id,asset:item.model.asset,distance:index/2}));
  assert.deepEqual(new Set(detailedLoftPlacements(items,"auto")),new Set(items.map(item=>item.id)));
  assert.deepEqual(detailedLoftPlacements(items,"low"),[]);
  assert.equal(detailedLoftPlacements([...items,...items.map(item=>({...item,id:"copy-"+item.id}))],"high").length,44);
  assert.equal(detailedLoftPlacements(Array.from({length:100},(_,i)=>({...items[0],id:String(i),distance:i/10})),"high").length,48);
});

test("activation requires an explicit complete seventeen-object delivery including collision", () => {
  const activated = {...cornerHotelDescriptor,ready:true};
  const dependencies = [activated.collision.url,...cornerHotelRequiredModels.map(asset=>asset.lods[0].url)];
  assert.equal(new Set(dependencies).size,17);
  assert.ok(!dependencies.some(url=>url.endsWith("/loft13-shell.glb")));
  assert.equal(cornerHotelDeliveryAvailable(false,()=>true,activated),false);
  assert.equal(cornerHotelDeliveryAvailable(true,()=>true,cornerHotelDescriptor),false);
  assert.equal(cornerHotelDeliveryAvailable(true,()=>true,activated),true);
  for (const missing of dependencies) assert.equal(cornerHotelDeliveryAvailable(true,url=>url!==missing,activated),false,missing);
  assert.doesNotThrow(()=>assertCornerHotelAccessReady([{model:{asset:"loft13-sofa"}}],false));
  for (const asset of CORNER_HOTEL_ASSET_IDS) assert.throws(()=>assertCornerHotelAccessReady([{model:{asset}}],false),/not ready/);
});

test("private collision is atomic, source-bound, bounded and hash verified", async () => {
  const value = fixture();
  const decoded = decodeCornerHotelCollision(value);
  assert.equal(decoded.size,3); assert.ok(cornerHotelAccessAssets.every(asset=>asset.colliders.length===0));
  for (const mutate of [
    value=>value.assets.pop(), value=>value.assets[1].id=value.assets[0].id,
    value=>value.assets[0].lods[0].sha256="0".repeat(64),
    value=>value.assets[0].size[0]+=.1,
    value=>value.assets[1].colliders[0].vertices[0][0]=Infinity,
    value=>value.assets[2].colliders[0].indices[0][2]=99,
  ]) {
    const invalid=fixture(); mutate(invalid); assert.throws(()=>decodeCornerHotelCollision(invalid));
  }
  const bytes=new TextEncoder().encode(JSON.stringify(value));
  const hash=Buffer.from(await crypto.subtle.digest("SHA-256",bytes)).toString("hex");
  await verifyCornerHotelBytes(bytes.buffer,{size:bytes.length,sha256:hash});
  await assert.rejects(verifyCornerHotelBytes(bytes.buffer,{size:bytes.length+1,sha256:hash}),/byte count/);
  await assert.rejects(verifyCornerHotelBytes(bytes.buffer,{size:bytes.length,sha256:"0".repeat(64)}),/digest/);
});

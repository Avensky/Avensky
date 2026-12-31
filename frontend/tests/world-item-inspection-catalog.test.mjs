import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  filterInspectionEntries, inspectionCatalog, inspectionDimensions, inspectionObject, MALL_PREVIEW_PIECE,
} from "../src/worldBuilder/panels/inspectionCatalog.ts";

const read = async path => JSON.parse(await readFile(new URL(path, import.meta.url), "utf8"));
const mall = (await read("../../avenlab-server/src/assets/models/shopping-mall.json")).assets[0];
const gray = (await read("../../avenlab-server/src/assets/models/gray-house.json")).assets;
const sourceModels = [
  {url:"/models/tree/full.glb",family:"Animated trees",label:"Acacia",lod:0},
  {url:"/models/tree/reduced.glb",family:"Animated trees",label:"Acacia",lod:1},
  {url:"/models/boat.glb",family:"Boats and ships",label:"Harbor boat",placement:{id:"harbor-boat",size:[4,3,12]}},
];

test("the inspection catalog puts the mall and furniture first, groups tree detail levels and excludes standalone mall shells", () => {
  const catalog = inspectionCatalog([gray[0],mall,...gray.slice(1)], [
    ...sourceModels, sourceModels[0],
    {url:mall.lods[0].url,family:"Buildings",label:"Mall shell"},
  ], () => true, true);
  assert.equal(catalog[0].id,MALL_PREVIEW_PIECE);
  assert.equal(catalog[0].kind,"prefab");
  assert.equal(catalog[0].label,"Shopping mall");
  assert.deepEqual(new Set(catalog.slice(1,10).map(entry=>entry.collection)),new Set(["Gray House Furniture"]));
  assert.equal(catalog.filter(entry=>entry.label==="Acacia").length,1);
  assert.equal(catalog.find(entry=>entry.label==="Acacia").variants.length,2);
  assert.equal(catalog.some(entry=>entry.kind==="model" && entry.variants.some(model=>model.url===mall.lods[0].url)),false);
});

test("a missing delivery stays inspectable as metadata without claiming that visual files are available", () => {
  const catalog = inspectionCatalog([mall,...gray],sourceModels,url=>url==="/models/tree/reduced.glb",false);
  assert.equal(catalog.find(entry=>entry.id===MALL_PREVIEW_PIECE).available,false);
  assert.equal(catalog.find(entry=>entry.label==="Bed").available,false);
  assert.equal(catalog.find(entry=>entry.label==="Acacia").available,true,"an installed reduced level remains inspectable");
  assert.equal(catalog.find(entry=>entry.label==="Harbor boat").available,false);
  const local = {...gray[0],id:"unreviewed-local-model",lods:[{url:"local:unknown",lod:0,sha256:"a".repeat(64)}]};
  assert.equal(inspectionCatalog([local],[],()=>true,true).length,0);
});

test("search combines ordinary item names, categories and collections without loading or changing entries", () => {
  const catalog = inspectionCatalog([mall,...gray],sourceModels,()=>true,true);
  const before = JSON.stringify(catalog);
  assert.deepEqual(filterInspectionEntries(catalog,"Furniture","  gray BED ").map(entry=>entry.label),["Bed"]);
  assert.deepEqual(filterInspectionEntries(catalog,"All items","food court").map(entry=>entry.label),["Shopping mall"]);
  assert.equal(filterInspectionEntries(catalog,"Trees","acacia").length,1);
  assert.equal(filterInspectionEntries(catalog,"Buildings","bed").length,0);
  assert.equal(JSON.stringify(catalog),before);
});

test("preview values retain native metres and masks without sharing editable state with the catalog", () => {
  const before = JSON.stringify(mall);
  const first = inspectionObject(mall), cutaway = inspectionObject(mall,true);
  assert.equal(first.piece,MALL_PREVIEW_PIECE);
  assert.equal(first.model.source_sha256,mall.lods[0].sha256);
  assert.deepEqual(first.size,mall.size);
  assert.deepEqual(first.position,[0,0,0]);
  assert.equal(first.yaw,0);
  assert.equal(first.model.visible.roof,true);
  assert.equal(cutaway.model.visible.roof,false);
  assert.equal(cutaway.model.collision.roof,true);
  first.size[0]=1;
  first.model.visible.floor=false;
  first.parts.push({shape:"box",position:[0,0,0],size:[1,1,1]});
  assert.deepEqual(inspectionObject(mall).size,mall.size);
  assert.equal(inspectionObject(mall).model.visible.floor,true);
  assert.equal(inspectionObject(mall).parts.length,0);
  assert.equal(JSON.stringify(mall),before);
  assert.equal(inspectionDimensions([2.18,.9,2.3]),"2.18 m wide × 2.3 m deep × 0.9 m high");
  assert.equal(inspectionDimensions([Infinity,1,1]),undefined);
});

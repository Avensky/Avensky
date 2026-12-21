import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseMapText, mapExport } from "../src/worldBuilder/document/mapDocument.ts";
import { parseLayout, layoutShapeCount } from "../src/worldBuilder/document/layoutDocument.ts";
const json=readFileSync(new URL("../public/terrain-tests/silver-strand-1to1-test.json",import.meta.url),"utf8");
test("Silver Strand is a clean, same-ID 1:1 native test layout within editor budgets",()=>{
  const map=parseMapText(json,"binational_practice"), layout=parseLayout(map.authored_layout,map.map_id);
  assert.equal(map.map_id,"binational_practice"); assert.equal(layout.base,"replace");
  assert.equal(layout.ground,false); assert.equal(layout.repeat,false);
  assert.deepEqual(map.layout,{kind:"fixed_grid",origin:[0,0],size:[1,1]});
  for (const a of [map.visuals,map.roads,map.buildings]) assert.equal(a.length,0);
  assert.equal(layout.objects.length,8); assert.equal(layoutShapeCount(layout.objects),20004);
  const terrain=layout.objects.filter(o=>o.terrain);
  assert.equal(terrain.length,4);
  const vertices=new Map();
  for(const o of terrain){
    assert.equal(o.yaw,0); assert.equal(o.solid,true); assert.equal(o.terrain.columns,51);
    assert.equal(o.terrain.points.length,2601);
    for(const p of o.terrain.points){
      const [x,y,z]=p.map((n,i)=>n*o.size[i]+o.position[i]);
      const key=[x.toFixed(6),z.toFixed(6)].join(",");
      if(vertices.has(key))assert.ok(Math.abs(vertices.get(key)-y)<1e-7);
      vertices.set(key,y);
    }
  }
  assert.equal(vertices.size,10201);
  const positions=[...vertices.keys()].map(k=>k.split(",").map(Number));
  for(const axis of [0,1])assert.ok(Math.abs(Math.max(...positions.map(p=>p[axis]))-Math.min(...positions.map(p=>p[axis]))-100)<1e-6);
  assert.equal(layout.spawns.length,2);
  for(const p of layout.spawns){
    const [x,y,z]=p.position;
    assert.ok(Math.abs(vertices.get([x.toFixed(6),z.toFixed(6)].join(","))-y)<1e-7);
    assert.deepEqual(map.team_spawns[p.team][0].local,[x,z]);
    assert.equal(map.team_spawns[p.team][0].surface_y,y);
  }
  assert.equal(map.metadata.terrain_test.waterRegistered,false);
  assert.equal(map.metadata.terrain_test.horizontalScale,1);
  assert.equal(map.metadata.terrain_test.verticalScale,1);
  assert.ok(map.metadata.terrain_test.maxSourceErrorM<.1);
  const exported=JSON.parse(mapExport(map));
  assert.deepEqual(exported.authored_layout.objects,layout.objects);
  assert.ok(Buffer.byteLength(JSON.stringify(exported))<1024*1024-512);
});

import { makeWorldProject, writeStoredWorldProject, readStoredWorldProject, removeStoredWorldProject } from "../src/worldBuilder/state/worldProjectStorage.ts";
import { encodeEditorApplyRequest, editorApplyRequestBytes, isTerrainPilot } from "../src/worldBuilder/document/editorApplyRequest.ts";

test("Silver Strand local draft round-trips to the pinned server document and cannot select a saved world",()=>{
  const server=readFileSync(new URL("../../avenlab-server/src/assets/terrain-tests/silver-strand-1to1-test.json",import.meta.url),"utf8");
  assert.equal(json===server,true);
  const map=parseMapText(json,"binational_practice");
  const data=new Map([["existing","untouched"]]);
  const storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k),
    get length(){return data.size},key:i=>[...data.keys()][i]};
  const p=makeWorldProject({name:map.authored_layout.title,source:map,layout:map.authored_layout,template:"silver-strand-1to1-clean-test"});
  writeStoredWorldProject(p,storage);
  const draft=readStoredWorldProject(p.project.id,storage);
  assert.deepEqual(draft,p);
  const doc=JSON.parse(mapExport(draft.document));
  const expected=JSON.parse(server);
  Object.assign(expected.metadata,{building_collider_count:0,road_collider_count:0});
  assert.deepEqual(doc,expected);
  const req=encodeEditorApplyRequest(doc);
  assert.deepEqual(Object.keys(req),["document"]);
  assert.ok(editorApplyRequestBytes(req)<1024*1024);
  assert.throws(()=>encodeEditorApplyRequest(doc,{world_id:1}),/test session only/);
  for(const key of ["horizontalScale","verticalScale","gameZeroNavd88","waterRegistered"]){
    for(const invalid of [undefined,0.125]){
      const bad=structuredClone(doc);
      bad.metadata.terrain_test[key]=invalid;
      assert.throws(()=>encodeEditorApplyRequest(bad),/1:1/);
    }
  }
  delete doc.metadata;
  assert.ok(isTerrainPilot(doc));
  assert.throws(()=>encodeEditorApplyRequest(doc));
  removeStoredWorldProject(p.project.id,storage);
  assert.deepEqual([...data],[["existing","untouched"]]);
});

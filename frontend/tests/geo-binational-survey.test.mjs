import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {region, ground, waterAt} from "../src/worldBuilder/generation/binationalGeo.ts";
import {regionalAirportSites} from "../src/worldBuilder/generation/regionalAirports.ts";
import {sanDiegoDistricts} from "../src/worldBuilder/generation/sanDiegoDistricts.ts";
import {bajaCorridors} from "../src/worldBuilder/roads/bajaCaliforniaCorridors.ts";
import {parseMapDocument,mapExport} from "../src/worldBuilder/document/mapDocument.ts";
import {landSurvey} from "../src/worldBuilder/generation/landSurvey.ts";
import {hortonPlat} from "../src/worldBuilder/generation/cityPlanningBlocks.ts";
import {encodeEditorApplyRequest,editorApplyRequestBytes,prepareInstalledEditorBase} from "../src/worldBuilder/document/editorApplyRequest.ts";
import {resolveInstalledEditorRequest} from "./helpers/editorInstalledBase.mjs";

const file=new URL("../../avenlab-server/src/assets/blocks/binational_practice_colliders.json",import.meta.url);
const raw=readFileSync(file),doc=JSON.parse(raw.toString("utf8")), layout=doc.authored_layout;
test("the entire editable region and an edit roundtrip within the bounded installed-base social request",async()=>{
  const result=JSON.parse(mapExport(parseMapDocument(doc)));
  const base=await prepareInstalledEditorBase(new Uint8Array(raw).buffer);
  const options={world_id:Number.MAX_SAFE_INTEGER,test_vehicle:"v".repeat(96),runway_id:"r".repeat(96)};
  const payload=encodeEditorApplyRequest(result,options,base);
  assert.ok(editorApplyRequestBytes(payload)<1024*1024);
  assert.equal(payload.document.authored_layout.objects.length,0,"export normalization must not mark unchanged installed records as edits");
  assert.deepEqual(resolveInstalledEditorRequest(payload,doc),result);
  assert.equal(resolveInstalledEditorRequest(payload,doc).authored_layout.objects.length,layout.objects.length);
  const edited=structuredClone(result),pieces=edited.authored_layout.objects;
  const source=pieces.find(item=>item.parts.length&&!item.model&&!item.road&&!item.terrain);
  source.name="Editor roundtrip change";source.color="#aabbcc";
  const removed=pieces.find(item=>item!==source&&item.parts.length&&!item.model&&!item.road&&!item.terrain);
  edited.authored_layout.objects=pieces.filter(item=>item.id!==removed.id);
  edited.authored_layout.objects.push({...structuredClone(source),id:"editor-roundtrip-added",name:"Added review piece"});
  edited.authored_layout.title="Reviewed regional edit";edited.metadata.description="Full source retained through a bounded live request";
  const intended=JSON.parse(mapExport(parseMapDocument(edited))),editRequest=encodeEditorApplyRequest(intended,options,base);
  assert.equal(editRequest.document.authored_layout.objects.length,2);
  assert.deepEqual(editRequest.installed_base.remove,[removed.id]);
  assert.ok(editorApplyRequestBytes(editRequest)<1024*1024);
  assert.deepEqual(parseMapDocument(resolveInstalledEditorRequest(editRequest,doc)),parseMapDocument(intended));
  assert.ok(result.cell[1]>10000 && result.cell[1]<=32000);
  assert.deepEqual(result.layout,{kind:"fixed_grid",origin:[0,0],size:[1,1]});
  assert.throws(()=>parseMapDocument({...doc,map_id:"other_map"}));
  assert.throws(()=>parseMapDocument({...doc,layout:{...doc.layout,size:[1,2]}}));
});
test("source geography covers every landmark, federal road and airfield and divides the ocean from eastern hills",()=>{
  const inside=(lon,lat)=>{
    const {x,z}=region.project(lon,lat),b=region.bounds;
    assert.ok(x>=b.west && x<=b.east && z>=b.north && z<=b.south,lon+","+lat);
  };
  for(const d of sanDiegoDistricts)inside(d.lon,d.lat);
  for(const c of bajaCorridors)for(const s of c.sections)for(const pt of s.points)inside(...pt);
  const sea=region.project(-117.28,32.5),mountain=region.project(-116.61,32.46);
  assert.ok(waterAt(sea.x,sea.z));assert.ok(ground(mountain.x,mountain.z)>80);
  assert.equal(hortonPlat.lotFrontageFt,50);
});
test("all runway corners and both threshold approaches clear the final triangulated terrain",()=>{
  const sample=landSurvey(layout.objects.filter(o=>o.id.startsWith("binational-land-")));
  for(const {airport,x,z,yaw,length,width} of regionalAirportSites(region.project)){
    const strip=layout.objects.find(o=>o.id==="regional-runway-"+airport.code.toLowerCase());
    assert.equal(strip.solid,true);
    const angle=yaw*Math.PI/180,load=strip.position[1]+strip.size[1];
    for(const u of [-width/2,0,width/2])for(let v=-length/2-4;v<=length/2+4;v+=4){
      const y=sample(x+Math.cos(angle)*u+Math.sin(angle)*v,z-Math.sin(angle)*u+Math.cos(angle)*v);
      assert.ok(y!==undefined && y<load-.06,airport.code+" runway obstruction");
    }
  }
});

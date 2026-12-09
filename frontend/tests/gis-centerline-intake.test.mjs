import assert from "node:assert/strict";
import test from "node:test";
import {prepareRoadCenterlines,roadKind} from "../../scripts/gis/prepare-road-centerlines.mjs";
import sources from "../src/worldBuilder/roads/regionalGISIntake.json" with {type:"json"};
import soledad from "../src/worldBuilder/roads/mountSoledadRoutePlan.json" with {type:"json"};

test("all GIS source entries remain provenance-only and name official services",()=>{
  assert.equal(sources.status,"source_registry_only_no_gis_payload_imported");
  assert.ok(sources.sources.some(s=>s.id==="sangis_ramps"));
  assert.ok(sources.sources.some(s=>s.id==="usgs_3dep"));
  assert.ok(sources.sources.some(s=>s.id==="inegi_mde"));
  assert.equal(soledad.status,"concept_not_installed");
  assert.equal(soledad.qa.real_dem_imported,false);
  assert.equal(soledad.race_design.fictional_race_spur,true);
});
test("classifies local centerlines without inventing verified one-way direction",()=>{
  assert.equal(roadKind({SEGCLASS:9}),"motorway_link");
  assert.equal(roadKind({SEGCLASS:1}),"motorway");
  assert.equal(roadKind({SEGCLASS:4}),"collector");
  const source={type:"FeatureCollection",features:[
    {type:"Feature",properties:{ROADSEGID:"123",SEGCLASS:9,RD20NAME:"Ramp"},
      geometry:{type:"LineString",coordinates:[[-117.25,32.84],[-117.245,32.839]]}},
    {type:"Feature",properties:{ROADSEGID:"outside",SEGCLASS:1},geometry:{
      type:"LineString",coordinates:[[-74,40],[-74.1,40.1]]}}
  ]};
  const result=prepareRoadCenterlines(source,{sourceId:"sangis_ramps",bounds:[-117.43,31.795,-116.475,33.255],
    project:(lon,lat)=>({x:lon*1000,z:lat*1000}),elevation:()=>24});
  assert.equal(result.imported,1);
  assert.equal(result.features[0].road_class,"motorway_link");
  assert.equal(result.features[0].one_way_verified,false);
  assert.deepEqual(result.features[0].raw_wgs84,[[-117.25,32.84],[-117.245,32.839]]);
  assert.equal(result.features[0].game_frame_profile[0][1],24);
  assert.equal(result.output_kind,"survey_reference_only");
  assert.throws(()=>prepareRoadCenterlines({...source,features:[{...source.features[0],geometry:{
    type:"LineString",coordinates:[[6200000,2000000],[-117.2,32.8]]}}]},
    {sourceId:"sangis_ramps",bounds:[-117.43,31.795,-116.475,33.255],
      project:()=>({x:0,z:0}),elevation:()=>0}),/Invalid WGS84/);
});

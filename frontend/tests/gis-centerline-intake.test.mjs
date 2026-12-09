import {reviewRamps} from "../../scripts/gis/ramp-terrain-review.mjs";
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


test("3DEP matches coordinates regardless of response order and screens grades after compression",()=>{
  const pair=[[-117.075,32.565],[-117.075,32.566]];
  const roads={type:"FeatureCollection",features:[{type:"Feature",
    properties:{roadsegid:17,segclass:"9",fnode:7,tnode:8,oneway:"F",f_level:1,t_level:2},
    geometry:{type:"LineString",coordinates:pair}}]};
  const samples=pair.map(([x,y],i)=>({location:{x,y,spatialReference:{wkid:4326}},value:String(20+i*7),
    resolution:1,rasterId:5})).reverse();
  const receipt={source:"https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer",
    fetched:"2026-12-09T00:00:00Z",samples};
  const r=reviewRamps(roads,receipt), f=r.features[0];
  assert.equal(r.datum_reconciled,false);
  assert.deepEqual(f.samples.map(s=>s.elevation),[20,27]);
  assert.equal(f.one_way_verified,false);
  assert.equal(f.source_topology.to_level,2);
  assert.equal(f.source_topology.oneway,"F");
  assert.ok(Math.abs(f.scaled_terrain_profile.maxGrade/f.source_terrain_profile.maxGrade-2.24)<.001);
  assert.ok(f.source_terrain_profile.maxGrade<.12 && f.exceeds_ramp_review_grade);
  assert.equal(f.deck_elevation_verified,false);
  for(const invalid of [[],[...samples,samples[0]],[{...samples[0],value:"NoData"}],
      [{...samples[0],value:null}],[{...samples[0],resolution:0}]]){
    assert.throws(()=>reviewRamps(roads,{...receipt,samples:invalid}),/3DEP/);
  }
  assert.throws(()=>reviewRamps({...roads,features:[...roads.features,...roads.features]},receipt),/Duplicate/);
});

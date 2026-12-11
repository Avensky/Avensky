import {reviewStructures, structureURL, reviewInterchange, nativeSurveyURL, reviewNativeSurvey, surveyURL, adjoiningURL, traceOpenEnds} from "../../scripts/gis/review-interchange.mjs";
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

function sampleInterchange() {
  const a = [-117.078,32.564], b = [-117.077,32.564], c = [-117.076,32.565], d = [-117.075,32.566];
  function line(properties, coordinates) {
    return {type:"Feature", properties, geometry:{type:"LineString", coordinates}};
  }
  return {type:"FeatureCollection",features:[
    line({roadsegid:1,segclass:"1",segstat:"C",oneway:"F",fnode:10,tnode:11,f_level:1,t_level:1},[a,b]),
    line({ROADSEGID:2,SEGCLASS:"8",SEGSTAT:"M",ONEWAY:"T",FNODE:11,TNODE:12,F_LEVEL:1,T_LEVEL:2},[b,c]),
    line({roadsegid:3,segclass:9,segstat:"C",oneway:"F",fnode:12,tnode:13,f_level:2,t_level:2},[c,d])
  ]};
}

test("the pilot includes mainlines, transition ramps and on/off ramps without granting travel",()=>{
  const url=surveyURL();
  assert.match(url.pathname,/Roads_All\/FeatureServer\/0\/query$/);
  assert.equal(url.searchParams.get("where"),"segclass IN ('1','8','9')");
  assert.equal(url.searchParams.get("returnZ"),"false");
  assert.equal(roadKind({SEGCLASS:"8"}),"motorway_link");
  const r=reviewInterchange(sampleInterchange());
  assert.deepEqual(r.counts,{"1":1,"8":1,"9":1});
  assert.deepEqual(r.joins,[{at:"11@1",ids:["1","2"]},{at:"12@2",ids:["2","3"]}]);
  assert.deepEqual(r.openEnds,[{at:"10@1",id:"1"},{at:"13@2",id:"3"}]);
  assert.deepEqual(r.issues,[]);
  assert.equal(r.directionVerified,false);
  assert.equal(r.deckVerified,false);
  assert.equal(r.status,"survey_reference_only");
  assert.ok(!JSON.stringify(r).includes("-117."));
});

test("roads with coincident coordinates but different levels or node IDs never join",()=>{
  const data=sampleInterchange(), middle=data.features[1].properties;
  middle.F_LEVEL=0;
  middle.TNODE=14;
  const r=reviewInterchange(data);
  assert.equal(r.joins.length,0);
  assert.equal(r.openEnds.length,6);
  middle.F_LEVEL=1;
  data.features[1].geometry.coordinates[0]=[-117.0769,32.564];
  const moved=reviewInterchange(data);
  assert.equal(moved.joins.length,0);
  assert.equal(moved.issues[0].code,"endpoint_disagreement");
});

test("proposed links and unknown levels cannot close a gap; unusual directions stay flagged",()=>{
  const data=sampleInterchange(), middle=data.features[1].properties;
  middle.SEGSTAT="R";
  const unbuilt=reviewInterchange(data);
  assert.equal(unbuilt.joins.length,0);
  assert.equal(unbuilt.issues[0].code,"status_unconfirmed");
  middle.SEGSTAT="C";
  middle.F_LEVEL=null;
  assert.equal(reviewInterchange(data).issues[0].code,"invalid_node_or_level");
  middle.F_LEVEL=1;
  middle.ONEWAY="B";
  assert.equal(reviewInterchange(data).issues[0].code,"direction_needs_review");
  data.features.splice(1,1);
  assert.deepEqual(reviewInterchange(data).issues,[{code:"class_absent_from_clip",ids:[],at:"8"}]);
});

test("truncated data, duplicate IDs and ambiguous multipart geometry fail before matching",()=>{
  const data=sampleInterchange();
  assert.throws(()=>reviewInterchange({...data,properties:{exceededTransferLimit:true}}),/truncated/);
  assert.throws(()=>reviewInterchange({...data,features:[]}),/truncated/);
  data.features[1].properties.ROADSEGID=1;
  assert.throws(()=>reviewInterchange(data),/Duplicate/);
  data.features[1].geometry.type="MultiLineString";
  assert.throws(()=>reviewInterchange(data),/split geometry/);
});

test("adjoining lookup is bounded, attribute-only and includes streets outside the clip",()=>{
  const {openEnds}=reviewInterchange(sampleInterchange());
  const q=adjoiningURL(openEnds).searchParams;
  assert.equal(q.get("where"),"fnode IN (10,13) OR tnode IN (10,13)");
  assert.equal(q.get("returnGeometry"),"false");
  assert.ok(!q.has("geometry"));
  assert.throws(()=>adjoiningURL([{at:"1 OR 1=1@0"}]),/source nodes/);
  assert.throws(()=>adjoiningURL(Array.from({length:101},(_,i)=>({at:(i+1)+"@2"}))),/source nodes/);
});

test("node trace separates other levels, status gaps and local roads without closing an endpoint",()=>{
  const ends=[{at:"10@1",id:"1"}];
  const row=(roadsegid,segclass,t_level,segstat="C")=>({attributes:{
    roadsegid,segclass,segstat,fnode:20+roadsegid,tnode:10,f_level:1,t_level
  }});
  const features=[row(1,1,1),row(2,8,1,"M"),row(3,9,2),row(4,4,1),row(5,1,1," "),row(6,1,null)];
  const report=traceOpenEnds(ends,{features});
  assert.deepEqual(report,[{at:"10@1",id:"1",highway:1,otherRoad:1,otherLevel:1,unconfirmed:1,unknownLevel:1}]);
  assert.deepEqual(ends,[{at:"10@1",id:"1"}]);
  assert.throws(()=>traceOpenEnds(ends,{features,exceededTransferLimit:true}),/Incomplete/);
  assert.throws(()=>traceOpenEnds(ends,{features:features.slice(1)}),/original endpoint/);
  assert.throws(()=>traceOpenEnds(ends,{features:[...features,features[0]]}),/Invalid adjoining/);
  features[0].attributes.t_level=3;
  assert.throws(()=>traceOpenEnds(ends,{features}),/original endpoint/);
});

// Synthetic native-coordinate controls. Never place source geometry in fixtures.
function nativeTrial() {
  return {spatialReference:{wkid:102646,latestWkid:2230},hasZ:true,features:[{
    attributes:{roadsegid:1,segclass:"8",segstat:"C",oneway:"F",
      frxcoord:0,frycoord:0,toxcoord:20,toycoord:1},
    geometry:{paths:[[[0,0,0],[10,0,0],[20,1,0]]]}
  }]};
}

test("native survey checks both endpoints without granting travel or deck heights",()=>{
  const q=nativeSurveyURL().searchParams;
  for (const key of ["where","geometry","inSR"])
    assert.equal(q.get(key),surveyURL().searchParams.get(key));
  assert.equal(q.get("outSR"),"2230");
  assert.equal(q.get("returnZ"),"true");
  const data=nativeTrial(), f=data.features[0];
  const r=reviewNativeSurvey(data);
  assert.equal(r.order.forward,1);
  assert.deepEqual(r.counts,{"1":0,"8":1,"9":0});
  assert.deepEqual(r.z,{advertised:true,zero:3,nonzero:0,missing:0});
  assert.equal(r.directionVerified,false);
  assert.equal(r.deckVerified,false);
  assert.ok(!JSON.stringify(r).includes("paths"));
  f.geometry.paths[0].reverse();
  f.geometry.paths[0][1][2]=18;
  const reversed=reviewNativeSurvey(data);
  assert.equal(reversed.order.reversed,1);
  assert.equal(reversed.z.nonzero,1);
  assert.equal(reversed.deckVerified,false);
  data.hasZ=false;
  assert.equal(reviewNativeSurvey(data).z.missing,3);
});

test("native review distinguishes ambiguous, missing and displaced endpoints",()=>{
  const data=nativeTrial(), f=data.features[0];
  f.attributes.toxcoord=20.02;
  assert.equal(reviewNativeSurvey(data).order.unmatched,1);
  f.attributes.toxcoord=null;
  assert.equal(reviewNativeSurvey(data).order.missing,1);
  f.attributes.toxcoord=0;
  f.attributes.toycoord=0;
  f.geometry.paths[0][2]=[0,0,0];
  f.attributes.segstat=null;
  f.attributes.oneway="?";
  const r=reviewNativeSurvey(data);
  assert.equal(r.order.ambiguous,1);
  assert.equal(r.unconfirmed,1);
  assert.equal(r.codes.unknown,1);
});

test("wrong frames, duplicate segments and truncated or multipart surveys fail closed",()=>{
  const data=nativeTrial();
  assert.throws(()=>reviewNativeSurvey({...data,spatialReference:{wkid:4326}}),/coordinate/);
  assert.throws(()=>reviewNativeSurvey({...data,exceededTransferLimit:true}),/Incomplete/);
  assert.throws(()=>reviewNativeSurvey({...data,features:[...data.features,...data.features]}),/record/);
  data.features[0].geometry.paths.push([]);
  assert.throws(()=>reviewNativeSurvey(data),/single native path/);
});

function syntheticMovement() {
  const data=nativeTrial();
  data.features=["SR-905 WB","I-5 NB ON RA","I-5 NB RA","I-5 NB"].map((rd20full,i)=>({
    attributes:{roadsegid:i+1,rd20full,segstat:"M",segclass:i===1?"8":"1",oneway:"F",
      fnode:i+1,tnode:i+2,f_level:1,t_level:1,frxcoord:10*i,frycoord:0,toxcoord:10*i+10,toycoord:0},
    geometry:{paths:[[[10*i,0,0],[10*i+10,0,0]]]}
  }));
  return data;
}

test("named connector comparisons are independent of input order and never grant direction",()=>{
  const data=syntheticMovement();
  data.features.reverse();
  const r=reviewNativeSurvey(data);
  assert.deepEqual(r.west905ToNorth5,{eligible:4,forwardSegments:4,reverseSegments:null});
  assert.equal(r.directionVerified,false);
  for (const {attributes:a,geometry} of data.features) {
    [a.fnode,a.tnode]=[a.tnode,a.fnode];
    [a.frxcoord,a.toxcoord]=[a.toxcoord,a.frxcoord];
    geometry.paths[0].reverse();
  }
  assert.deepEqual(reviewNativeSurvey(data).west905ToNorth5,
    {eligible:4,forwardSegments:null,reverseSegments:4});
});

test("a matching road name cannot override level, status, node, code or endpoint gaps",()=>{
  for (const change of [{f_level:2},{t_level:null},{oneway:"T"},{segstat:null},{fnode:99},{rd20full:"I-5 SB"}]) {
    const data=syntheticMovement();
    Object.assign(data.features[1].attributes,change);
    assert.equal(reviewNativeSurvey(data).west905ToNorth5.forwardSegments,null);
  }
  const data=syntheticMovement(), arm=data.features[1];
  arm.geometry.paths[0][0][0]=arm.attributes.frxcoord=10.1;
  assert.equal(reviewNativeSurvey(data).west905ToNorth5.forwardSegments,null);
});

test("eastbound study admits only SR 905 class 2 beyond a named I-5 ramp",()=>{
  const options={eastbound:true};
  const q=nativeSurveyURL(options).searchParams;
  assert.equal(q.get("geometry"),surveyURL().searchParams.get("geometry"));
  assert.equal(q.get("where"),surveyURL().searchParams.get("where")+
    " OR (segclass='2' AND rd20full='SR-905 EB')");
  const data=syntheticMovement();
  const names=["I-5 NB","I-5 NB OFF RA","SR-905 EB","SR-905 EB"];
  data.features.forEach((f,i)=>{ f.attributes.rd20full=names[i]; });
  const middle=data.features[2].attributes;
  middle.segclass="2";
  assert.throws(()=>reviewNativeSurvey(data),/Invalid native/);
  const survey=()=>reviewNativeSurvey(data,options);
  const r=survey();
  assert.deepEqual(r.north5ToEast905,{eligible:4,forwardSegments:4,reverseSegments:null});
  assert.equal(r.south5ToEast905.forwardSegments,null);
  assert.equal(r.directionVerified,false);
  assert.equal(r.deckVerified,false);
  for (const change of [{f_level:2},{segstat:" "},{oneway:"T"}]) {
    const broken=structuredClone(data);
    Object.assign(broken.features[2].attributes,change);
    assert.equal(reviewNativeSurvey(broken,options).north5ToEast905.forwardSegments,null);
  }
  middle.rd20full="SR-905 WB";
  assert.throws(survey,/Invalid native/);
  middle.rd20full="SR-905 EB";
  Object.assign(data.features[1].attributes,{segclass:"2",rd20full:"SR-905 EB"});
  assert.equal(survey().north5ToEast905.forwardSegments,null);
});

test("southbound I-5 can enter a class 1 ramp but cannot use the northbound exit",()=>{
  const data=syntheticMovement();
  const names=["I-5 SB","SR-905 EB ON RA","SR-905 EB ON RA","SR-905 EB"];
  data.features.forEach((f,i)=>{ f.attributes.rd20full=names[i]; });
  data.features[1].attributes.segclass="1";
  const result=()=>reviewNativeSurvey(data).south5ToEast905;
  assert.deepEqual(result(),{eligible:4,forwardSegments:4,reverseSegments:null});
  data.features[1].attributes.rd20full="I-5 NB OFF RA";
  assert.equal(result().forwardSegments,null);
});

test("westbound approach may precede the connector but cannot replace it or cross levels",()=>{
  const options={eastbound:true,westbound:true};
  const query=nativeSurveyURL(options).searchParams;
  assert.equal(query.get("geometry"),surveyURL().searchParams.get("geometry"));
  assert.equal(query.get("where"),surveyURL().searchParams.get("where")+
    " OR (segclass='2' AND rd20full IN ('SR-905 EB','SR-905 WB'))");
  const data=syntheticMovement();
  const approach=data.features[1].attributes, ramp=data.features[2].attributes;
  Object.assign(approach,{rd20full:"SR-905 WB",segclass:"2"});
  Object.assign(ramp,{rd20full:"I-5 SB ON RA",segclass:"8"});
  data.features[3].attributes.rd20full="I-5 SB";
  assert.throws(()=>reviewNativeSurvey(data,{eastbound:true}),/Invalid native/);
  const result=()=>reviewNativeSurvey(data,options).west905ToSouth5;
  assert.deepEqual(result(),{eligible:4,forwardSegments:4,reverseSegments:null});
  for (const change of [{rd20full:"SR-905 EB ON RA"},{rd20full:"I-5 NB ON RA"},
      {segclass:"2",rd20full:"SR-905 WB"},{f_level:2},{oneway:"T"},{segstat:null}]) {
    const broken=structuredClone(data);
    Object.assign(broken.features[2].attributes,change);
    assert.equal(reviewNativeSurvey(broken,options).west905ToSouth5.forwardSegments,null);
  }
  approach.rd20full="Tocayo";
  assert.throws(result,/Invalid native/);
});

test("westbound exits need the matching I-5 approach, then a class 1 destination",()=>{
  const data=syntheticMovement(), options={eastbound:true,westbound:true};
  const [source,ramp,middle,end]=data.features.map(f=>f.attributes);
  source.rd20full="I-5 NB";
  ramp.rd20full="I-5 NB OFF RA";
  Object.assign(middle,{rd20full:"SR-905 WB",segclass:"2"});
  end.rd20full="SR-905 WB";
  const result=()=>reviewNativeSurvey(data,options);
  assert.deepEqual(result().north5ToWest905,{eligible:4,forwardSegments:4,reverseSegments:null});
  assert.equal(result().directionVerified,false);
  assert.equal(result().deckVerified,false);
  source.rd20full="I-5 SB";
  assert.equal(result().south5ToWest905.forwardSegments,null);
  ramp.rd20full="I-5 SB OFF RA";
  assert.equal(result().south5ToWest905.forwardSegments,4);
  end.segclass="2";
  assert.equal(result().south5ToWest905.forwardSegments,null);
  end.segclass="1";
  middle.rd20full="SR-905 EB";
  assert.equal(result().south5ToWest905.forwardSegments,null);
});

function syntheticSharedExit() {
  const data=syntheticMovement();
  const row=(roadsegid,rd20full,segclass,fnode,tnode)=>({
    attributes:{roadsegid,rd20full,segclass,segstat:"M",oneway:"F",
      fnode,tnode,f_level:1,t_level:1,frxcoord:fnode*10,frycoord:0,toxcoord:tnode*10,toycoord:0},
    geometry:{paths:[[[fnode*10,0,0],[tnode*10,0,0]]]}
  });
  data.features=[row(1,"I-5 SB","1",1,2),row(2,"SR-905 EB ON RA","1",2,3),
    row(3,"SR-905 EB ON RA","1",3,4),row(4,"I-5 SB OFF RA","9",4,5),
    row(5,"SR-905 WB OFF RA","9",5,6),row(6,"SR-905 WB","1",7,5)];
  return {data,row};
}

test("a shared westbound off-ramp is evidence of convergence only",()=>{
  const {data}=syntheticSharedExit(), options={westbound:true,eastbound:true};
  const review=()=>reviewNativeSurvey(data,options);
  assert.equal(review().south5SharedExit.forwardEntries,1);
  assert.equal(review().south5SharedExit.reverseEntries,0);
  assert.equal(review().south5ToWest905.forwardSegments,null);
  assert.equal(review().directionVerified,false);
  assert.equal(reviewNativeSurvey(data).south5SharedExit,undefined);
  for (const [i,change] of [[0,{rd20full:"I-5 NB"}],[1,{oneway:"T"}],[2,{segstat:null}],
      [3,{t_level:2}],[4,{segclass:"8"}],[5,{t_level:0}],[5,{tnode:6}]]) {
    const broken=structuredClone(data);
    Object.assign(broken.features[i].attributes,change);
    assert.equal(reviewNativeSurvey(broken,options).south5SharedExit.forwardEntries,0);
  }
  for (const {attributes:a,geometry} of data.features.reverse()) {
    [a.fnode,a.tnode]=[a.tnode,a.fnode];
    [a.frxcoord,a.toxcoord]=[a.toxcoord,a.frxcoord];
    geometry.paths[0].reverse();
  }
  assert.deepEqual(review().south5SharedExit,{forwardEntries:0,reverseEntries:1});
});

test("synthetic Tocayo contact through two exit records stays outside motorway routing",()=>{
  const {data,row}=syntheticSharedExit();
  const base={westbound:true,eastbound:true}, options={...base,tocayo:true};
  const prior=reviewNativeSurvey(data,base);
  assert.equal(prior.tocayo,undefined);
  assert.equal(nativeSurveyURL(options).searchParams.get("where"),
    nativeSurveyURL(base).searchParams.get("where")+" OR (segclass='3' AND rd20full='TOCAYO AV')");
  const street=row(8,"TOCAYO AV","3",9,8);
  street.attributes.oneway="B";
  data.features.push(row(7,"SR-905 WB OFF RA","9",6,8),street);
  const report=reviewNativeSurvey(data,options);
  assert.deepEqual(report.tocayo,{eligibleStreets:1,forwardContacts:1,reverseContacts:0});
  assert.equal(report.south5ToWest905.forwardSegments,null);
  assert.equal(report.south5ToWest905.eligible,7);
  assert.equal(report.directionVerified,false);
  assert.equal(report.deckVerified,false);
  assert.doesNotMatch(JSON.stringify(report),/roadsegid|paths|fnode|tnode/);
  assert.throws(()=>reviewNativeSurvey(data,base),/Invalid native/);
  for (const [i,change] of [[6,{f_level:2}],[6,{rd20full:"SR-905 EB ON RA"}],
      [7,{t_level:0}],[7,{tnode:13}],[7,{oneway:"F"}],[7,{segstat:null}]]) {
    const broken=structuredClone(data);
    Object.assign(broken.features[i].attributes,change);
    assert.equal(reviewNativeSurvey(broken,options).tocayo.forwardContacts,0);
  }
  street.attributes.toxcoord+=.02;
  street.geometry.paths[0][1][0]+=.02;
  assert.equal(reviewNativeSurvey(data,options).tocayo.forwardContacts,0);
  data.features[7]=row(8,"TOCAYO AV","3",8,9);
  data.features[7].attributes.oneway="B";
  assert.equal(reviewNativeSurvey(data,options).tocayo.forwardContacts,1);
  data.features[7].attributes.rd20full="OTHER AV";
  assert.throws(()=>reviewNativeSurvey(data,options),/Invalid native/);
});

test("synthetic westward Tocayo chain respects endpoint order, level and the street boundary",()=>{
  const {data,row}=syntheticSharedExit();
  const street=(id,a,b)=>{
    const feature=row(id,"TOCAYO AV","3",a,b);
    feature.attributes.oneway="B";
    return feature;
  };
  data.features.push(row(7,"SR-905 WB OFF RA","9",6,8),street(8,9,8),street(9,9,10));
  const review=()=>reviewNativeSurvey(data,{eastbound:true,westbound:true,tocayo:true});
  // Geometric contact alone also occurs in the east-facing mirror.
  assert.equal(review().tocayo.forwardContacts,1);
  assert.deepEqual(review().westwardTocayo,{shortestExitRecords:null,streetRecords:0});
  const mirror=({attributes:a,geometry})=>{
    a.frxcoord*=-1;
    a.toxcoord*=-1;
    for (const p of geometry.paths[0]) p[0]*=-1;
  };
  data.features.forEach(mirror);
  assert.deepEqual(review().westwardTocayo,{shortestExitRecords:2,streetRecords:2});
  assert.equal(review().south5ToWest905.forwardSegments,null);
  data.features[8].attributes.f_level=2;
  assert.equal(review().westwardTocayo.streetRecords,1);
  data.features[8].attributes.f_level=1;
  // A second exit reachable only after entering the street cannot extend it.
  const tail=[row(10,"SR-905 WB OFF RA","9",10,11),street(11,11,12)];
  tail.forEach(mirror);
  data.features.push(...tail);
  assert.equal(review().westwardTocayo.streetRecords,2);
  data.features[7].attributes.t_level=0;
  assert.deepEqual(review().westwardTocayo,{shortestExitRecords:null,streetRecords:0});
});

test("bridge references use the pilot envelope and cannot certify a deck or legal turn",()=>{
  const query=structureURL().searchParams;
  assert.equal(query.get("geometry"),surveyURL().searchParams.get("geometry"));
  assert.equal(query.get("returnGeometry"),"false");
  assert.equal(query.get("outFields"),"BRIDGE,NAME,FAC");
  const record=(BRIDGE,NAME,FAC="fixture facility")=>({attributes:{BRIDGE,NAME,FAC}});
  const features=[record("z","ROUTE 905/5 SEPARATION"),record("a","S5-E905 CONNECTOR  OC"),
    record("c","HOWARD LANE UC"),record("d","ROUTE 905/805 SEPARATION")];
  const found=reviewStructures({features});
  assert.equal(found.records,4);
  assert.deepEqual(found.candidates.map(c=>c.id),["a","z"]);
  assert.ok(!found.deckVerified && !found.directionVerified && !found.publicationRightsVerified);
  assert.deepEqual(reviewStructures({features:features.toReversed()}),found);
  assert.throws(()=>reviewStructures({features,exceededTransferLimit:true}),/Incomplete/);
  assert.throws(()=>reviewStructures({features:[...features,features[1]]}),/Repeated/);
  assert.throws(()=>reviewStructures({features:[record("x","")]}),/Missing/);
});

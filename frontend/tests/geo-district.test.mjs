import assert from "node:assert/strict";
import test from "node:test";
import { geographicDistrict, geoDefault, depotStreets, travelPlan } from "../src/worldBuilder/generation/geoDistrict.ts";
import { buildDrivingMap } from "../src/navigation/lanes/drivingLanes.ts";
import { excavationRun } from "../src/worldBuilder/generation/excavationProfile.ts";
import { lakeMap } from "../src/worldBuilder/generation/lakeAster.ts";
import { mapExport, parseMapText } from "../src/worldBuilder/document/mapDocument.ts";

function validate(d){
  const saved=parseMapText(mapExport(lakeMap(d.layout,d.description)));
  const {objects,spawns}=saved.authored_layout,graph=buildDrivingMap(objects);
  const roads=objects.filter(o=>o.piece==="excavated-road");
  assert.equal(d.lanes,2*roads.length);
  assert.equal(graph.lanes.length,d.lanes);
  assert.ok(d.budget.pieces<=2048 && d.budget.bytes<1048576);
  const [a,b]=spawns.map(s=>s.position);
  assert.ok(Math.hypot(a[0]-b[0],a[2]-b[2])>6);
  for(const road of roads){
    const {a,b,width}=excavationRun(road);
    assert.ok(Math.abs(width-9)<1e-6);
    assert.ok(Math.abs(a[1]-b[1])/Math.hypot(a[0]-b[0],a[2]-b[2])<=.045001);
  }
  return graph;
}

test("each compressed depot layout keeps the same four landmark blocks and a fully connected two-way network",()=>{
  for(const relief of ["Flat","Hills","Valley"])for(const scale of [.65,.8,.95]){
    const d=geographicDistrict({...geoDefault,scale,relief});
    assert.equal(d.graph.blocks.length,4);
    assert.equal(d.graph.nodes.length,9);
    assert.equal(d.graph.edges.length,12);
    assert.ok(d.lots>10);
    assert.deepEqual(d.layout.objects.filter(o=>o.id.endsWith("landmark")).map(o=>o.piece),
      ["geo-museum","geo-plaza","geo-depot","geo-tower"]);
    const {lanes,junctions}=validate(d);
    for(const start of lanes.keys()){
      const visited=new Set([start]);
      for(const index of visited)for(const next of lanes[index].next)visited.add(next);
      assert.equal(visited.size,lanes.length);
    }
    const elevations=junctions.map(p=>p.y);
    if(relief==="Flat")assert.equal(d.rise,0);
    if(relief==="Valley")assert.ok(Math.min(...elevations)<-3);
    if(relief==="Hills")assert.ok(Math.max(...elevations)>5);
  }
});

test("remixing the facades preserves the landmarks and route while the pace estimate changes no geometry",()=>{
  const a=geographicDistrict(),b=geographicDistrict({...geoDefault,seed:80});
  const fixed=d=>d.layout.objects.filter(o=>o.id.endsWith("-landmark") || !o.id.startsWith("geo-block-"));
  assert.deepEqual(fixed(a),fixed(b));
  assert.notDeepEqual(a.layout.objects.filter(o=>o.piece==="city-building"),b.layout.objects.filter(o=>o.piece==="city-building"));
  const c=geographicDistrict({...geoDefault,fill:false});
  assert.equal(c.lots,0);assert.deepEqual(c.layout.objects,fixed(a).filter(o=>!o.id.endsWith("-landmark")));
  const normal=travelPlan(a,30),fast=travelPlan(a,45);
  assert.equal(normal.cityKm,20);assert.equal(fast.cityKm,30);
  assert.ok(normal.metres<a.distance && normal.metres>200);
  assert.ok(Math.abs(normal.seconds-fast.seconds*1.5)<1e-6);
});

test("external GeoJSON uses its own skewed streets, names, and lots without the pilot bay or landmarks",()=>{
  const source=JSON.parse(depotStreets);
  source.features.push({type:"Feature",properties:{NAME:"Diagonal Way"},geometry:{
    type:"LineString",coordinates:[[-117.17113,32.71795],[-117.16925,32.71690]]}});
  const d=geographicDistrict({...geoDefault,source:JSON.stringify(source)});
  assert.equal(d.graph.blocks.length,5);assert.ok(d.lots>=5);
  assert.ok(d.layout.objects.some(o=>o.name==="Diagonal Way"));
  assert.ok(d.layout.objects.every(o=>o.id!=="geo-water" && !o.id.endsWith("-landmark")));
  validate(d);
  const street=JSON.stringify({type:"FeatureCollection",features:[{...source.features[0],
    geometry:{type:"LineString",coordinates:[[-117.171,32.716],[-117.161,32.716]]}}]});
  const long=geographicDistrict({...geoDefault,source:street});
  assert.equal(long.lots,0);assert.ok(long.distance>700);
  validate(long);
});

test("short graded imports leave room for both starts and a wide single block can descend into a valley",()=>{
  const street=coordinates=>JSON.stringify({type:"FeatureCollection",features:[
    {type:"Feature",properties:{},geometry:{type:"LineString",coordinates}}
  ]});
  const tiny=street([[0,0],[.000405,0]]);
  validate(geographicDistrict({...geoDefault,source:tiny}));
  const square=street([[0,0],[.002,0],[.002,.002],[0,.002],[0,0]]);
  const valley=geographicDistrict({...geoDefault,relief:"Valley",source:square});
  const {junctions}=validate(valley);
  assert.ok(valley.rise>2);
  assert.ok(Math.min(...junctions.map(p=>p.y)) < -2);
  assert.ok(Math.max(...junctions.map(p=>p.y)) < .01);
});

test("Depot and Waterfront share three two-way gateways after exporting and reopening the connected project",()=>{
  for(const relief of ["Flat","Hills","Valley"])for(const scale of [.65,.8,.95]){
    const district=geographicDistrict({...geoDefault,waterfront:true,relief,scale});
    assert.equal(district.graph.blocks.length,6);
    const {lanes}=validate(district);
    const reopened=parseMapText(mapExport(lakeMap(district.layout,district.description))).authored_layout;
    const {objects,groups}=reopened;
    const [depot,waterfront]=groups.filter(group=>group.kind==="district");
    assert.deepEqual([depot.id,waterfront.id],["geo-depot-quarter","geo-waterfront"]);
    assert.ok(objects.some(o=>o.id==="geo-block-2-landmark" && o.name==="Twin Dome Depot"));
    assert.ok(objects.some(o=>o.id==="geo-block-3-landmark" && o.name==="Pacific Crown"));
    const gateways=objects.filter(o=>o.piece==="harbor-forecourt" && o.name.endsWith(" gateway"));
    assert.deepEqual(gateways.map(o=>o.name).sort(),
      ["Broadway Pier Approach gateway","Harbor Gardens Way gateway","Pier C Street gateway"]);
    for(const gate of gateways){
      const roads=objects.filter(o=>o.piece==="excavated-road" && [excavationRun(o).a,excavationRun(o).b]
        .some(([x,y,z])=>Math.hypot(x-gate.position[0],y-(gate.position[1]+.52),z-gate.position[2])<.01));
      assert.ok(roads.some(o=>depot.objectIds.includes(o.id)),gate.name);
      assert.ok(roads.some(o=>waterfront.objectIds.includes(o.id)),gate.name);
    }

    // A lane count alone cannot distinguish two isolated loops. Traverse the
    // actual directed turns from every lane, including the far side of the quay.
    for(const first of lanes.keys()){
      const visited=new Set([first]);
      for(const i of visited)for(const next of lanes[i].next)visited.add(next);
      assert.equal(visited.size,lanes.length);
    }
  }
});

test("connected streets can be saved unfurnished and a local GeoJSON always retains its own footprint",()=>{
  const empty=geographicDistrict({...geoDefault,waterfront:true,fill:false});
  assert.equal(empty.lots,0);
  assert.equal(empty.layout.groups.length,2);
  assert.equal(empty.graph.blocks.length,6);
  assert.ok(!empty.layout.objects.some(o=>o.id==="waterfront-big-e"));
  const recipe={...geoDefault,source:depotStreets};
  assert.deepEqual(geographicDistrict({...recipe,waterfront:true}),geographicDistrict(recipe));
});

import test from "node:test";
import assert from "node:assert/strict";
import { streetSources, buildRegisteredStreets, streetDefaults } from "../src/worldBuilder/roads/registeredStreets.ts";
import { checkLiveDistrict } from "../src/worldBuilder/generation/liveDistrict.ts";
import { prepareRoad } from "../src/world/regionalRoadPreparation.ts";
import { buildDrivingMap } from "../src/navigation/lanes/drivingLanes.ts";

test("registered TIGER streets make one graded district with a separate five-lane bridge",()=>{
  const {layout,sector,audit,sections,junctions}=buildRegisteredStreets();
  const budget=checkLiveDistrict(layout,"Barrio Logan streets and the SR-75 deck · 1:1 update");
  console.log("Registered street draft",budget,audit);
  assert.equal(layout.map_id,"binational_practice");
  assert.equal(junctions,16);
  assert.equal(layout.spawns.length,2);
  assert.ok(audit.every(row=>row.grade<=.06));
  assert.ok(audit.slice(0,-1).every(row=>row.crossings===4));
  const bridge=audit.at(-1);
  assert.equal(bridge.lanes,5);
  const piers=layout.objects.filter(o=>o.piece==="bridge-pier");
  assert.ok(piers.length>=20);
  assert.ok(piers.every(p=>p.solid && p.position[1]<0));
  assert.equal(bridge.crossings,0);
  assert.ok(bridge.metres>2300 && bridge.metres<3000);
  assert.ok(sections.at(-1).guide.every(p=>p[1]>=10.99));
  assert.ok(layout.objects.some(o=>o.id.endsWith("-lamp")));
  assert.ok(layout.objects.some(o=>o.id.endsWith("-stop")));
  assert.ok(layout.objects.every(o=>Math.max(...o.size)<=512));
  const map=buildDrivingMap(layout.objects);
  const road=lane=>lane.road.split("-")[1];
  const joins = new Set(map.lanes.flatMap(l=>l.next.filter(i=>road(l)!==road(map.lanes[i]))
    .map(i=>[road(l),road(map.lanes[i])].sort().join("-"))));
  assert.equal(joins.size,16,"GPS must reach every cross street at grade");
  for(const l of map.lanes) for(const i of l.next){
    assert.equal(road(l)==="r8",road(map.lanes[i])==="r8","no false bridge turn");
  }
  const layers=prepareRoad({id:1,surface:sector.surface,paint:sector.paint});
  assert.deepEqual(layers.map(l=>l.layer),[1,2,3,4]);
  assert.deepEqual([...layers[1].geometry.index.array],sector.roadTriangles.indices);
  assert.equal(sector.inventory.at(-1).lanes.length,5);
});
test("changing lane decisions also regenerates navigation, fixtures and the starting elevation",()=>{
  const out=buildRegisteredStreets({...streetDefaults,fourLanes:["Logan Ave"],lights:false,stops:false,crest:74,spawn:"bridge"});
  assert.equal(out.sector.inventory[0].lanes.length,4);
  assert.equal(out.sector.inventory[1].lanes.length,2);
  assert.ok(out.layout.spawns.every(p=>p.position[1]>10));
  assert.ok(out.layout.objects.every(o=>!o.id.endsWith("-lamp")&&!o.id.endsWith("-stop")));
  assert.throws(()=>buildRegisteredStreets({...streetDefaults,crest:120}),/crest/);
  assert.equal(streetSources.length,9);
});

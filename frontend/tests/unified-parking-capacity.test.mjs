import test from "node:test";
import assert from "node:assert/strict";
import doc from "../../avenlab-server/src/assets/blocks/binational_practice_colliders.json" with {type:"json"};
import {availableCentralBays, centralParkingAreas} from "../src/navigation/lanes/centralParking.ts";
import {liveDrivingMap, parkingBays} from "../src/navigation/lanes/liveDrivingMap.ts";
import {districtPlaces} from "../src/navigation/lanes/districtPlaces.ts";
import {drivingDirections} from "../src/navigation/lanes/drivingDirections.ts";
import {freewaySurfaceParts} from "../src/worldBuilder/generation/freewayPaint.ts";

const {objects}=doc.authored_layout;
const map=liveDrivingMap(doc,"",0,0);
const bays=parkingBays(map);
const sites=centralParkingAreas(objects);

test("every neighborhood retains player capacity under full resident and worker demand",()=>{
  assert.equal(bays.length,120);
  assert.equal(new Set(bays.map(o=>o.id)).size,120);
  const demand={court:16,plaza:9,arcade:7,skyline:9,village:7,italy:6,hill:7};
  const protectedSpaces={court:8,plaza:5,arcade:5,skyline:7,village:5,italy:4,hill:5};
  assert.equal(sites.length,7);
  const occupied=new Set();
  for(const site of sites){
    const available=driver=>availableCentralBays(bays,site.id,driver,occupied);
    const shared=available("npc");
    assert.equal(shared.length,demand[site.id]);
    assert.equal(site.players,protectedSpaces[site.id]);
    assert.equal(site.total,site.players+shared.length);
    assert.equal(available("player").length,site.total);
    // A player's existing claim on a shared space also blocks a new arrival.
    occupied.add(shared[0].id);
    assert.equal(available("npc").length,shared.length-1);
    for(const bay of shared)occupied.add(bay.id);
    assert.equal(available("npc").length,0);
    const reserve=available("player");
    assert.equal(reserve.length,site.players);
    assert.ok(reserve.length>=site.total/3);
    for(const bay of reserve)occupied.add(bay.id);
    assert.equal(available("player").length,0);
    occupied.delete(reserve[0].id);
    assert.equal(available("npc").length,0);
    assert.deepEqual(available("player"),[reserve[0]]);
    occupied.add(reserve[0].id);
  }
  assert.equal(occupied.size,100);
});

test("Find parking routes to each street without claiming an individual bay",()=>{
  const origin=districtPlaces(map).find(p=>p.placeId==="bin-gps-downtown-san-diego");
  for(const area of sites){
    assert.equal(area.entry.parkingBayId,undefined);
    assert.ok(drivingDirections(map,origin,undefined,area.entry)?.length,area.name);
  }
  assert.deepEqual(centralParkingAreas([]),[]);
  const moved=objects.map(o=>o.id==="sd-park-court-01"?{...o,position:[0,0,0]}:o);
  assert.equal(centralParkingAreas(moved).find(a=>a.id==="court").total,23);
  assert.equal(centralParkingAreas(objects.filter(o=>o.id!=="bin-city-post")).length,6);
});

test("parking paint tracks the grade and central street edges clear the curb strips",()=>{
  for(const o of objects.filter(o=>o.id.startsWith("bin-city-")||o.id.startsWith("sd-park-"))){
    const parts=freewaySurfaceParts(o);
    assert.deepEqual(freewaySurfaceParts(o,parts),parts);
    assert.deepEqual(parts.filter(p=>p.solid),o.parts.filter(p=>p.solid));
    const paint=parts.filter(p=>p.solid===false);
    if(o.piece==="parking-bay"){
      assert.equal(paint.length,o.size[0]===2.3?2:3);
      if(paint.length===2)assert.ok(Math.abs(paint[0].position[1]+paint[1].position[1]-.36)<1e-6);
    }else{
      assert.equal(paint.length,3);
      const cross=o.parts[0].rise?2:0;
      const offset=["bin-city-plaza","bin-city-arcade"].includes(o.id)?3.7:5.17;
      for(const edge of paint.slice(1)){
        assert.ok(Math.abs(Math.abs(edge.position[cross]*o.size[cross])-offset)<.001);
        assert.equal(edge.rise,paint[0].rise);
      }
    }
  }
});

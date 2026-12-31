import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { districtPlaces } from "../src/navigation/lanes/districtPlaces.ts";
import { drivingDirections } from "../src/navigation/lanes/drivingDirections.ts";
import { liveDrivingMap } from "../src/navigation/lanes/liveDrivingMap.ts";
import { createNativeConsoleNavigation } from "../src/vehicles/cockpit/nativeConsoleNavigation.ts";

const world=JSON.parse(readFileSync(new URL("../../avenlab-server/src/assets/blocks/american_three_cities_colliders.json",import.meta.url)));
const gates={
  "North Market Galleria":"galleria-clothing-gate", "North Market Outfitters":"galleria-clothing-gate",
  "West Arcade Hall":"arcade-clothing-gate", "Arcade Apparel":"arcade-clothing-gate",
  "West Ridge Precinct":"orchard-police-gate", "Eastbank Port Police":"port-police-gate",
  "Eastbank Cab Dispatch":"taxi-yard-gate", "Eastbank Bus Depot":"bus-yard-gate",
  "Quality Fuels":"public-gas-gate", "Foundry Auto Repair":"repair-shop-gate",
  "Eastbank Performance":"custom-shop-gate", "Freight Street Distribution":"distribution-gate",
  "Foundry Refinery":"refinery-gate-signpost",
};

test("GPS and cockpit route from West Ridge through Downtown and Eastbank to every named service curb",()=>{
  const map=liveDrivingMap(world,"",0,0),places=districtPlaces(map),dashboard=createNativeConsoleNavigation();
  const base=places.find(p=>p.name==="West Ridge Precinct");
  for(const [name,id] of Object.entries(gates)) {
    const place=places.find(p=>p.name===name);
    assert.ok(place,name);
    const {position:[x,y,z]}=world.authored_layout.objects.find(o=>o.id===id);
    assert.ok(Math.hypot(place.x-x,place.z-z)<13 && Math.abs(place.y-y)<.5,name+" reaches its own public curb");
    const pose={...base,yaw:null};
    const route=drivingDirections(map,pose,undefined,place);
    assert.ok(route?.length >= (place===base?1:2),name+" outbound");
    assert.ok(drivingDirections(map,place,undefined,base)?.length >= (place===base?1:2),name+" return");
    const view=dashboard.sample(world,pose,place,null);
    assert.equal(view.title,name);
    assert.deepEqual(view.route,route);
  }
});

test("closing a mall driveway frontage, destroying its hall, or removing its gate invalidates the matching Places destination",()=>{
  const open=liveDrivingMap(world,"",0,0);
  const hall=districtPlaces(open).find(p=>p.name==="North Market Galleria");
  const precinct=districtPlaces(open).find(p=>p.name==="West Ridge Precinct");
  for(const closed of [hall.roadId,hall.placeId,gates[hall.name]]) {
    const changed=liveDrivingMap(world,closed,0,0);
    assert.ok(!districtPlaces(changed).some(p=>p.placeId===hall.placeId),closed);
    assert.equal(drivingDirections(changed,precinct,undefined,hall),null);
  }
});

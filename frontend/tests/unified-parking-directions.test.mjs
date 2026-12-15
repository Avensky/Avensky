import test from "node:test";
import assert from "node:assert/strict";
import installed from "../../avenlab-server/src/assets/blocks/binational_practice_colliders.json" with { type:"json" };
import { centralParkingAccess } from "../src/navigation/lanes/centralParking.ts";
import { districtPlaces } from "../src/navigation/lanes/districtPlaces.ts";
import { drivingDirections } from "../src/navigation/lanes/drivingDirections.ts";
import { distance } from "../src/navigation/lanes/drivingLanes.ts";
import { liveDrivingMap, parkingBays } from "../src/navigation/lanes/liveDrivingMap.ts";

const map = liveDrivingMap(installed,"",0,0);
const downtown = districtPlaces(map).find(p=>p.placeId==="bin-gps-downtown-san-diego");
const bays = parkingBays(map).filter(o=>o.id.startsWith("sd-park-"));
function destination(bay) {
  const [x,y,z] = bay.position;
  return { x, y:y-.003, z, parkingBayId:bay.id };
}

test("every installed city bay routes in both directions via its street and actual driveway",()=>{
  assert.ok(downtown);
  const roads = new Set();
  for (const bay of bays) {
    const access = centralParkingAccess(bay), stop = destination(bay);
    assert.ok(access,bay.id);
    roads.add(access.road);
    const arrival = drivingDirections(map,downtown,undefined,stop);
    const departure = drivingDirections(map,{...stop,y:stop.y+.6},bay.yaw*Math.PI/180,downtown);
    for (const route of [arrival?.slice().reverse(),departure]) {
      assert.ok(route?.length>2,bay.id);
      assert.ok(distance(route[0],stop)<.001,bay.id);
      if (!access.curb) assert.ok(distance(route[1],access.aisle)<.001,bay.id);
      const join = route[access.curb ? 1 : 2];
      assert.ok(distance(join,access.mouth)<3 && Math.abs(join.y-access.mouth.y)<.5,bay.id);
      if (access.curb) assert.ok(distance(join,stop)<distance(access.mouth,stop),bay.id);
      assert.ok(distance(route.at(-1),downtown)<.01,bay.id);
    }
    assert.equal(drivingDirections(map,stop,undefined,stop)?.length,1,bay.id);
    assert.equal(drivingDirections(map,downtown,undefined,{...stop,y:stop.y+4}),null,bay.id);
    if (!access.curb) {
      const pose = { ...access.aisle, y:access.aisle.y+.6 };
      const lastTurn = drivingDirections(map,pose,undefined,stop);
      assert.equal(lastTurn?.length,2,bay.id);
      assert.ok(distance(lastTurn[0],access.aisle)<.001 && distance(lastTurn[1],stop)<.001,bay.id);
      const exit = drivingDirections(map,pose,undefined,downtown);
      assert.ok(exit && distance(exit[0],access.aisle)<.001,bay.id);
      assert.ok(distance(exit[1],access.mouth)<3,bay.id);
    }
  }
  for (const id of ["plaza","arcade","post","west-link","village","hillcrest","union"])
    assert.ok(roads.has("bin-city-"+id),id);
});

test("moving a saved bay to another level invalidates the old driveway",()=>{
  const objects = installed.authored_layout.objects.map(o=>{
    if (!o.id.startsWith("sd-park-")) return o;
    const [x,y,z] = o.position;
    return {...o,position:[x,y+4,z]};
  });
  const edited = liveDrivingMap({...installed,authored_layout:{...installed.authored_layout,objects}},"",0,0);
  for (const bay of parkingBays(edited).filter(o=>o.id.startsWith("sd-park-"))) {
    assert.equal(drivingDirections(edited,downtown,undefined,destination(bay)),null,bay.id);
  }
});

test("a closed entrance never redirects parking through a neighboring road or an overpass",()=>{
  const streets = new Set(bays.map(b=>centralParkingAccess(b).road));
  const closed = liveDrivingMap({...installed},[...streets].join("|"),0,0);
  assert.ok(bays.length && !closed.lanes.some(l=>streets.has(l.road)));
  for (const bay of bays) {
    const stop = destination(bay);
    assert.equal(drivingDirections(closed,downtown,undefined,stop),null,bay.id);
    assert.equal(drivingDirections(closed,stop,undefined,downtown),null,bay.id);
  }
});

import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { districtRoads, districtObjects } from "../src/worldBuilder/generation/binationalDistricts.ts";
import { binationalRoads } from "../src/worldBuilder/roads/binationalRoads.ts";
import { liveDrivingMap } from "../src/navigation/lanes/liveDrivingMap.ts";
import { drivingDirections } from "../src/navigation/lanes/drivingDirections.ts";
import { districtPlaces } from "../src/navigation/lanes/districtPlaces.ts";
import { locateLane } from "../src/navigation/lanes/laneRoute.ts";
const regional=binationalRoads(), paths=districtRoads();
const objects=[...regional.objects,...districtObjects([], [...regional.paths,...paths])];
const world={map_id:"editor_test",cell:[128,128],chunks:[],layout:{kind:"fixed_grid",origin:[2,-1]},
  authored_layout:{objects,repeat:false,base:"replace"}};
const open=liveDrivingMap(world,"",0,0), places=districtPlaces(open);
const home=places.find(p=>p.placeId==="bin-gps-downtown-san-diego");
const expected=["imperial-beach-pier","downtown-san-diego","north-park","tijuana-airport-road","el-soler","tecate","ensenada"];
test("the live HUD and cockpit graph routes to all seven binational destinations at their own elevations", () => {
  assert.equal(places.length,expected.length);
  for (const id of expected){
    const dest=places.find(p=>p.placeId==="bin-gps-"+id);
    assert.ok(dest,id);
    const lane=locateLane(open,dest,undefined,"road",dest.roadId);
    assert.ok(lane && lane.distance<.001,id);
    const directions=drivingDirections(open,home,undefined,dest);
    assert.ok(directions?.length,id);
    const end=directions.at(-1);
    assert.ok(Math.hypot(end.x-dest.x,end.y-dest.y,end.z-dest.z)<.001,id);
  }
});
test("closing the selected El Soler pavement removes that destination without rerouting onto the hill or viaduct", () => {
  const tunnel=places.find(p=>p.placeId==="bin-gps-el-soler");
  const closed=liveDrivingMap(world,tunnel.roadId,0,0);
  assert.ok(!districtPlaces(closed).some(p=>p.placeId===tunnel.placeId));
  assert.equal(drivingDirections(closed,home,undefined,tunnel),null);
  assert.ok(districtPlaces(closed).some(p=>p.placeId===home.placeId));
  assert.ok(districtPlaces(liveDrivingMap(world,"",0,0)).some(p=>p.placeId===tunnel.placeId && p.y===tunnel.y));
});

test("the installed room can reach Baja independently through each public crossing", () => {
  const installed=JSON.parse(readFileSync(new URL("../../avenlab-server/src/assets/blocks/binational_practice_colliders.json",import.meta.url)));
  for(const closedId of ["", "bi-otay-port-0", "bi-ysidro-port-0"]) {
    const graph=liveDrivingMap(installed,closedId,0,0);
    const stops=districtPlaces(graph);
    const downtown=stops.find(p=>p.placeId==="bin-gps-downtown-san-diego");
    const installedIds=[...expected,
      "silver-strand","coronado-village","tecate-trail","north-wash","plaza-bonita","southwestern-college",
      "logan-heights","logan-circuit","east-village","little-italy","hillcrest","balboa-park","animal-park","airport-view"];
    assert.deepEqual(stops.map(p=>p.placeId).sort(),installedIds.map(id=>"bin-gps-"+id).sort());
    for(const stop of stops){
      const scenario = stop.name+" with "+(closedId || "both crossings open");
      assert.ok(drivingDirections(graph,downtown,undefined,stop)?.length,"arrival at "+scenario);
      const arrival=locateLane(graph,stop,undefined,"road",stop.roadId);
      const lane=graph.lanes[arrival.lane];
      const departureHeading=Math.atan2(lane.start.x-lane.end.x,lane.start.z-lane.end.z);
      assert.ok(drivingDirections(graph,stop,departureHeading,downtown)?.length,"return from "+scenario);
    }
  }
});

import assert from "node:assert/strict";
import test from "node:test";
import { districtPlaces } from "../src/navigation/lanes/districtPlaces.ts";
import { liveDrivingMap } from "../src/navigation/lanes/liveDrivingMap.ts";
import { drivingDirections } from "../src/navigation/lanes/drivingDirections.ts";
import { createNativeConsoleNavigation } from "../src/vehicles/cockpit/nativeConsoleNavigation.ts";
import { mapExport, parseMapText } from "../src/worldBuilder/document/mapDocument.ts";
import { geographicDistrict, geoDefault } from "../src/worldBuilder/generation/geoDistrict.ts";
import { lakeMap } from "../src/worldBuilder/generation/lakeAster.ts";
import { waterfrontPlaces } from "../src/worldBuilder/generation/waterfrontPlaces.ts";

function savedWorld(scale,relief) {
  const {layout,description} = geographicDistrict({...geoDefault,waterfront:true,scale,relief});
  const doc = parseMapText(mapExport(lakeMap(layout,description)));
  return {authored_layout:doc.authored_layout, map_id:doc.map_id, cell:[1000,1000],
    layout:{kind:"fixed_grid",origin:[0,0]}};
}

test("each saved waterfront layout offers two-way curbside directions for every named place on both GPS displays",()=>{
  for (const scale of [.65,.8,.95]) for (const relief of ["Flat","Hills","Valley"]) {
    const world=savedWorld(scale,relief);
    const map=liveDrivingMap(world,"",0,0), places=districtPlaces(map);
    assert.deepEqual(places.map(p=>p.placeId).sort(),Object.keys(waterfrontPlaces).sort(),scale+" "+relief);
    const depot=places.find(p=>p.placeId==="geo-block-2-landmark");
    const dashboard=createNativeConsoleNavigation();
    for (const place of places) {
      const pose={...depot,yaw:null};
      const outbound=drivingDirections(map,pose,undefined,place);
      assert.ok(outbound,place.name);
      assert.ok(drivingDirections(map,place,undefined,depot),place.name+" return");
      const view=dashboard.sample(world,pose,place,null);
      assert.equal(view.title,place.name);
      assert.deepEqual(view.route,outbound);
      const end=outbound.at(-1);
      assert.ok(Math.hypot(end.x-place.x,end.y-place.y,end.z-place.z)<.01);
    }
  }
});

test("a closed frontage, removed visitor point or moved building never routes drivers to a stale curb",()=>{
  const world=savedWorld(.8,"Hills"), map=liveDrivingMap(world,"",0,0);
  const places=districtPlaces(map), ship=places.find(p=>p.placeId==="waterfront-big-e");
  const library=places.find(p=>p.placeId==="waterfront-library");
  assert.equal(world.authored_layout.objects.find(o=>o.id===ship.roadId).name,"Harbor Drive");
  const closed=liveDrivingMap(world,library.roadId,0,0);
  assert.ok(!districtPlaces(closed).some(p=>p.placeId===library.placeId));
  assert.equal(drivingDirections(closed,ship,undefined,library),null);
  const edited={...world,authored_layout:{...world.authored_layout,
    objects:world.authored_layout.objects.filter(o=>o.id!=="waterfront-big-e-entrance")
      .map(o=>o.id===library.placeId?{...o,position:[o.position[0],80,o.position[2]]}:o)}};
  const revised=liveDrivingMap(edited,"",0,0);
  assert.equal(drivingDirections(revised,library,undefined,ship),null);
  assert.equal(drivingDirections(revised,ship,undefined,library),null);
});

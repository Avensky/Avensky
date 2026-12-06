import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { cityServiceRoutes, serviceDestination, serviceTurnFilter } from "../src/navigation/lanes/cityServiceRoutes.ts";
import { districtPlaces } from "../src/navigation/lanes/districtPlaces.ts";
import { laneTurn } from "../src/navigation/lanes/drivingLanes.ts";
import { drivingDirections } from "../src/navigation/lanes/drivingDirections.ts";
import { lanePath, routePoints } from "../src/navigation/lanes/laneRoute.ts";
import { liveDrivingMap } from "../src/navigation/lanes/liveDrivingMap.ts";
import { industryFrontages } from "../src/navigation/lanes/threeCityIndustry.ts";
import { createNativeConsoleNavigation } from "../src/vehicles/cockpit/nativeConsoleNavigation.ts";
import { installThreeCityViaduct } from "../src/worldBuilder/generation/threeCityViaduct.ts";
import { viaductRoadForPiece } from "../src/worldBuilder/generation/threeCityViaductIds.ts";
import { makeWorld } from "./fixtures/threeCityCollisionWorld.mjs";
import RAPIER from "@dimforge/rapier3d-compat";

const world=JSON.parse(readFileSync(new URL("../../avenlab-server/src/assets/blocks/american_three_cities_colliders.json",import.meta.url)));
world.authored_layout=installThreeCityViaduct(world.authored_layout);
const map=liveDrivingMap(world,"",0,0);
const service=cityServiceRoutes(map).find(route=>route.id==="three-cities-industry");
const isDeck=lane=>!!viaductRoadForPiece(lane.road);
const sections=new Set(map.lanes.filter(isDeck).map(lane=>lane.road));

test("two right-hand lanes in each direction reach all industrial curbs and meet the original street network only at the three approaches",()=>{
  assert.equal(sections.size,15);
  assert.equal(service.stops.length,17);
  const streets=new Set(), deckLanes=map.lanes.filter(isDeck);
  const twins=Map.groupBy(deckLanes,lane=>lane.road+"/"+lane.from+"/"+lane.to);
  for (const pair of twins.values()) {
    assert.equal(pair.length,2,pair[0].road);
    assert.ok(Math.hypot(pair[0].start.x-pair[1].start.x,pair[0].start.z-pair[1].start.z)>4);
  }
  for (const lane of deckLanes) for (const i of lane.next) {
    if (!isDeck(map.lanes[i])) streets.add(map.lanes[i].road);
  }
  assert.deepEqual([...streets].sort(),["city-garden-0","drivable-city-2-avenue-4-1","drivable-city-2-street-5-0",
    "drivable-city-3-avenue-4-0","drivable-city-3-street-1-0","pavement-30"]);
  // One bidirectional strongly connected component must contain all four lanes
  // of every deck strip plus every named industry curb.
  const reverse=map.lanes.map(()=>[]);
  map.lanes.forEach((lane,i)=>lane.next.forEach(j=>reverse[j].push(i)));
  function reachable(neighbors) {
    const todo=[service.stops[0].position.lane], seen=new Set(todo);
    while (todo.length) for (const n of neighbors(todo.pop())) {
      if (!seen.has(n)) { seen.add(n); todo.push(n); }
    }
    return seen;
  }
  const out=reachable(i=>map.lanes[i].next), back=reachable(i=>reverse[i]);
  for (const [i,lane] of map.lanes.entries()) if (isDeck(lane)) assert.ok(out.has(i)&&back.has(i),lane.road);
  for (const stop of service.stops) assert.ok(out.has(stop.position.lane)&&back.has(stop.position.lane),stop.name);
});

test("the freight job uses the Downtown Gardens and Eastbank ramps and the cockpit can select each individual industry curb",()=>{
  const places=districtPlaces(map), dashboard=createNativeConsoleNavigation();
  const existing={warehouse:"freight-warehouse",refinery:"refinery-sign",autoRepair:"repair-shop-garage",performance:"custom-shop-garage"};
  for (const [key,site] of Object.entries(industryFrontages)) {
    const stop=service.stops.find(s=>s.name===site.name);
    assert.equal(map.lanes[stop.position.lane].road,site.road);
    const place=places.find(p=>p.placeId===(existing[key]??site.siteId));
    assert.ok(place,key);
    const source=service.stops[0].position.point;
    const route=drivingDirections(map,source,undefined,place);
    assert.ok(route?.length,site.name);
    const view=dashboard.sample(world,{...source,yaw:null},place,null);
    assert.equal(view.title,place.name);
    assert.deepEqual(view.route,route);
  }
  const [from,to]=service.stops.map(s=>s.position);
  const path=lanePath(map,from,to,serviceTurnFilter(service,1));
  const roads=new Set(path.map(i=>map.lanes[i].road));
  assert.ok(roads.has("inner-viaduct-gardens-approach")&&roads.has("inner-viaduct-ring-0")&&roads.has("inner-viaduct-east-approach-0"));
  assert.ok(![...roads].some(r=>r.startsWith("city-estuary-")));
  const lane=map.lanes[from.lane], yaw=Math.atan2(lane.end.x-lane.start.x,lane.end.z-lane.start.z);
  const dest=serviceDestination(service,1), pose={...from.point,yaw:yaw*180/Math.PI};
  assert.deepEqual(dashboard.sample(world,pose,dest,null).route,routePoints(map,path,from.point,to.point));
  const west=map.lanes.findIndex(l=>l.road==="inner-viaduct-west-approach"&&l.end.x>l.start.x);
  const east=map.lanes.findIndex(l=>l.road==="inner-viaduct-east-approach-0"&&l.end.x>l.start.x);
  const cross=lanePath(map,{lane:west,t:.5},{lane:east,t:.5});
  for (const n of [0,1,2]) assert.ok(cross.some(i=>map.lanes[i].road==="inner-viaduct-chord-"+n));
});

test("closing an industrial curb or the east exit withdraws the job while unrelated activities and the old estuary crossing remain available",()=>{
  for (const id of ["inner-viaduct-east-approach-0","building-C3-A3-01","freight-warehouse",industryFrontages.downtownYard.road]) {
    const closed=liveDrivingMap(world,id,0,0);
    assert.equal(cityServiceRoutes(closed).find(r=>r.id===service.id),undefined,id);
    assert.ok(cityServiceRoutes(closed).some(r=>r.id==="eastbank-fuel"));
    assert.ok(closed.lanes.some(l=>l.road==="city-estuary-0"));
    assert.ok(districtPlaces(closed).some(p=>p.placeId===industryFrontages.storage.siteId));
  }
});

test("both tire tracks stay on the banked pavement through each deck lane and legal interchange turn",async t=>{
  await RAPIER.init();
  const physics=makeWorld(world.authored_layout);
  t.after(()=>physics.free());
  let probes=0;
  function check(points,label) {
    for (let j=1;j<points.length;j++) {
      const a=points[j-1], b=points[j], dx=b.x-a.x, dz=b.z-a.z, length=Math.hypot(dx,dz);
      if (length<.01) continue;
      const steps=Math.ceil(length/4);
      for (let i=0;i<steps;i++) {
        // Mid-interval samples avoid sampling the same shared triangle edge twice.
        const t=(i+.5)/steps, y=a.y+t*(b.y-a.y);
        for (const tire of [-1.15,1.15]) {
          const x=a.x+t*dx-tire*dz/length, z=a.z+t*dz+tire*dx/length;
          const contact=along=>physics.castRayAndGetNormal(new RAPIER.Ray(
            {x:x+along*dx/length, y:y+.7, z:z+along*dz/length},{x:0,y:-1,z:0}),1.2,true);
          const valid=hit=>hit && hit.normal.y>.8 && Math.abs(hit.toi-.7)<.16;
          const center=contact(0);
          // A ray exactly on a shared float32 triangle edge can miss both faces.
          // Check either side of that edge within a 4 cm longitudinal tire patch.
          const supported=center ? valid(center) : valid(contact(-.02)) && valid(contact(.02));
          assert.ok(supported,
            `${label} at (${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)}) hits ${center?.collider.parent().userData.id}`);
          probes++;
        }
      }
    }
  }
  for (const [i,l] of map.lanes.entries()) if (isDeck(l)) {
    check(routePoints(map,[i],l.start,l.end),l.road);
    for (const n of l.next) if (isDeck(map.lanes[n])) check([l.end,...laneTurn(l,map.lanes[n])],l.road+" to "+map.lanes[n].road);
  }
  assert.ok(probes>30000);
  t.diagnostic(probes+" tire contact samples on GPS lanes and turns");
});

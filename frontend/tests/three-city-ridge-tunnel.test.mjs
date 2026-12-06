import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import RAPIER from "@dimforge/rapier3d-compat";
import { districtPlaces } from "../src/navigation/lanes/districtPlaces.ts";
import { drivingDirections } from "../src/navigation/lanes/drivingDirections.ts";
import { lanePath, locateLane, routePoints } from "../src/navigation/lanes/laneRoute.ts";
import { liveDrivingMap } from "../src/navigation/lanes/liveDrivingMap.ts";
import { createNativeConsoleNavigation } from "../src/vehicles/cockpit/nativeConsoleNavigation.ts";
import { installThreeCityViaduct } from "../src/worldBuilder/generation/threeCityViaduct.ts";
import { makeWorld } from "./fixtures/threeCityCollisionWorld.mjs";

const world=JSON.parse(readFileSync(new URL("../../avenlab-server/src/assets/blocks/american_three_cities_colliders.json",import.meta.url)));
world.authored_layout=installThreeCityViaduct(world.authored_layout);
const map=liveDrivingMap(world,"",0,0);
const portals=districtPlaces(map).filter(place=>place.category==="Tunnel");

test("the HUD and physical dashboard descend from the two municipal surface gateways and drive through both Ridge Hills portal collars",async t=>{
  await RAPIER.init();
  const physics=makeWorld(world.authored_layout);
  t.after(()=>physics.free());
  const dashboard=createNativeConsoleNavigation();
  const bore=Array.from({length:13},(_,i)=>"city-ridge-"+(7+i));
  const group=world.authored_layout.groups.find(g=>g.id==="ridge-hills");
  assert.deepEqual(portals.map(p=>p.placeId),["landform-182","landform-184"]);
  for(const id of ["landform-182","landform-183","landform-184","landform-185","landform-186","landform-187",...bore])
    assert.ok(group.objectIds.includes(id),id+" belongs to Ridge Hills");
  let supports=0,truckSamples=0,minCeiling=Infinity,maxCeiling=0;
  const truck=new RAPIER.Cuboid(1.25,1.6,3.5);
  for (const [gateway,portal,order] of [
    ["inner-viaduct-west-approach",portals[0],bore.toReversed()],
    ["inner-viaduct-gardens-approach",portals[1],bore],
  ]) {
    // Start on an actual elevated lane heading down the ramp toward the stock street.
    const i=map.lanes.findIndex(l=>l.road===gateway && l.start.y>12 && l.start.y>l.end.y);
    assert.ok(i>=0,gateway);
    const startLane=map.lanes[i], pose={...startLane.start,yaw:Math.atan2(startLane.end.x-startLane.start.x,startLane.end.z-startLane.start.z)*180/Math.PI};
    const end=locateLane(map,portal,undefined,"road",portal.roadId);
    const path=lanePath(map,{lane:i,t:0},end);
    assert.ok(path,gateway+" to "+portal.name);
    assert.deepEqual(path.map(n=>map.lanes[n].road).filter(r=>bore.includes(r)),order);
    const expected=routePoints(map,path,pose,portal);
    // Route output includes only position fields for the acquired starting lane.
    const directions=drivingDirections(map,pose,pose.yaw*Math.PI/180,portal);
    const coordinates=points=>points.map(({x,y,z})=>[x,y,z]);
    assert.deepEqual(coordinates(directions),coordinates(expected));
    const view=dashboard.sample(world,pose,portal,null);
    assert.equal(view.title,portal.name);
    assert.deepEqual(view.route,directions);
    const crossing=path.filter(index=>[...bore,"city-ridge-6","city-ridge-20"].includes(map.lanes[index].road));
    const drive=routePoints(map,crossing,map.lanes[crossing[0]].start,map.lanes[crossing.at(-1)].end);
    for(let i=1;i<drive.length;i++) {
      const a=drive[i-1],b=drive[i],dx=b.x-a.x,dz=b.z-a.z,dy=b.y-a.y;
      const yaw=Math.atan2(dx,dz)/2, steps=Math.ceil(Math.hypot(dx,dz)/.75);
      for(let j=0;j<steps;j++) {
        const t=j/steps, center={x:a.x+t*dx,y:a.y+t*dy+2,z:a.z+t*dz};
        const obstruction=physics.intersectionWithShape(center,{x:0,y:Math.sin(yaw),z:0,w:Math.cos(yaw)},truck);
        assert.ok(!obstruction,"truck body hits "+obstruction?.parent().userData.id+" on "+portal.name);
        truckSamples++;
      }
    }
    for (const n of path) {
      const l=map.lanes[n];
      if (!bore.includes(l.road)) continue;
      const dx=l.end.x-l.start.x, dz=l.end.z-l.start.z, len=Math.hypot(dx,dz);
      for (const fraction of [.1,.5,.9]) {
        const x=l.start.x+fraction*dx, z=l.start.z+fraction*dz, y=l.start.y+fraction*(l.end.y-l.start.y);
        for (const offset of [-1.15,1.15]) {
          const wheel={x:x-offset*dz/len,z:z+offset*dx/len};
          const pavement=physics.castRayAndGetNormal(new RAPIER.Ray({...wheel,y:y+.5},{x:0,y:-1,z:0}),1,true);
          assert.equal(pavement?.collider.parent().userData.id,l.road);
          assert.ok(Math.abs(pavement.toi-.5)<.06);
          const roof=physics.castRay(new RAPIER.Ray({...wheel,y:y+.5},{x:0,y:1,z:0}),12,true);
          assert.equal(roof?.collider.parent().userData.id,"landform-186",l.road+" has a continuous vaulted ceiling");
          const headroom=roof.toi+.5;
          assert.ok(headroom>5 && headroom<9);
          minCeiling=Math.min(minCeiling,headroom); maxCeiling=Math.max(maxCeiling,headroom);
          const hill=physics.castRay(new RAPIER.Ray({...wheel,y:y+50},{x:0,y:-1,z:0}),55,true,undefined,undefined,undefined,undefined,
            collider=>collider.parent().userData.id==="landform-187");
          assert.ok(hill && y+50-hill.toi>y+headroom+1,l.road+" has solid terrain over the vault");
          supports++;
        }
      }
    }
  }
  assert.equal(supports,156);
  t.diagnostic(`${truckSamples} truck body checks; ${supports} wheel, vault and overburden cross-checks; measured road-to-ceiling range ${minCeiling.toFixed(2)}–${maxCeiling.toFixed(2)} m`);
});

test("removing a portal, the lining, the ridge cover or an enclosed pavement section withdraws both tunnel destinations",()=>{
  for(const id of ["landform-182","landform-183","landform-184","landform-185","landform-186","landform-187","city-ridge-14"]) {
    const closed=liveDrivingMap(world,id,0,0);
    assert.deepEqual(districtPlaces(closed).filter(p=>p.category==="Tunnel"),[],id);
    assert.equal(drivingDirections(closed,portals[0],undefined,portals[1]),null);
  }
  const original=world.authored_layout;
  const moved={...world,authored_layout:{...original,objects:original.objects.map(o=>
    o.id==="landform-186"?{...o,position:[o.position[0],o.position[1],o.position[2]+30]}:o)}};
  assert.deepEqual(districtPlaces(liveDrivingMap(moved,"",0,0)).filter(p=>p.category==="Tunnel"),[]);
});

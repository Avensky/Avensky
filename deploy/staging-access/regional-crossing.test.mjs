import assert from "node:assert/strict";
import test from "node:test";
import { setTimeout as pause } from "node:timers/promises";
import { driveLane, pilotCourse } from "../../frontend/src/navigation/lanes/lanePilot.ts";
import { applyRegionalLand } from "../../frontend/src/net/regionalLand.ts";
import { binationalRoads } from "../../frontend/src/worldBuilder/roads/binationalRoads.ts";
import { binary, observedVehicle, spawnGroundedPair, withDrivers } from "./driver-fixture.mjs";

// Follow the same 2.5 m lane offset as the installed pads. Start at the
// closest surveyed station so denser road sampling cannot move the start.
function lane(paths, car, ids) {
  const points = ids.flatMap((id, i) => paths.find(path => path.id === id).points.slice(i ? 1 : 0));
  const [x,,z] = car.position;
  const gap = ([px,,pz]) => Math.hypot(x - px, z - pz);
  const start = points.reduce((best,p,i) => gap(p) < gap(points[best]) ? i : best, 0);
  assert.ok(gap(points[start]) < 4, "BRZ must start on its assigned viaduct");
  const rows = points.slice(start);
  return pilotCourse({points: rows.map(([x,y,z],i) => {
    const a = rows[Math.max(0,i-1)], b = rows[Math.min(rows.length-1,i+1)];
    const yaw = Math.atan2(b[0]-a[0],b[2]-a[2]);
    return {x:x-2.5*Math.cos(yaw), y, z:z+2.5*Math.sin(yaw)};
  })});
}

// Check coverage against the other client's complete map, independently
// of the server-provided order. The bridge crosses from cell (1,4) to (2,4).
function checkCrossing(initial, full, delta) {
  const updated = applyRegionalLand({...initial.data, combat_world_id:initial.world_id,
    regionalLand:initial.regional_land},delta);
  assert.equal(updated?.regionalLand.sequence,1);
  const expected = full.data.authored_layout.objects.filter(object => {
    if (!object.id.startsWith("binational-land-")) return true;
    return [0,2].every((axis,i) => {
      const center = [2,4][i]*512, extent = object.size[axis]/2;
      return object.position[axis]+extent >= center-9*512 &&
        object.position[axis]-extent < center+10*512;
    });
  });
  assert.deepEqual(updated.authored_layout.objects,expected);
  assert.ok(delta.added.length > 0 && delta.added.length < delta.order.length);
}

test("two BRZs keep ground contact across the Matadero to El Soler streaming boundary", {
  skip: !binary && "Set AVENSKY_TEST_GAME_BIN to the game server",
  timeout: 750000,
}, async t => {
  const {paths} = binationalRoads();
  await withDrivers(async connect => {
    const full = await connect("DeckPilot","male"), stream = await connect("BridgePilot","female");
    const drivers = [full,stream], map = "binational_practice";
    stream.send({type:"snapshot_format",version:0,regional_land:1});
    const {world_id} = await full.ok("world_create",{name:"Matadero crossing",map,listed:true});
    await spawnGroundedPair(drivers,world_id,map);
    const setup = stream.latest.get("map_snapshot"), complete = full.latest.get("map_snapshot");
    assert.equal(setup.regional_land.sequence,0);
    assert.equal(complete.regional_land,undefined);
    assert.equal(setup.data.map_revision,complete.data.map_revision);
    const courses = [lane(paths,full.vehicle(),["internacional-deck","aeropuerto-deck"]),
      lane(paths,stream.vehicle(),["matadero-bridge","soler-cut","soler-tunnel"])];
    const progress = [0,0], maxError = [0,0], deadline = Date.now()+600000;
    let seq = 0, crossed = false;
    while (Date.now() < deadline) {
      seq++;
      for (const [i,driver] of drivers.entries()) {
        const car = driver.vehicle(), [x,,z] = car.position, [u,v,k,w] = car.rotation;
        const yaw = Math.atan2(2*(u*k+v*w),1-2*(u*u+v*v));
        const control = driveLane(courses[i],{x,z,yaw,speed:car.speed},progress[i]);
        progress[i] = control.metres;
        const p = courses[i].sample(control.metres);
        maxError[i] = Math.max(maxError[i],Math.hypot(x-p.x,z-p.z));
        assert.ok(maxError[i] < 2.25, "Left viaduct lane at "+car.position);
        for (const peer of drivers) {
          const wheels = observedVehicle(peer,driver).wheels;
          assert.equal(wheels.filter(w=>w.grounded).length,4,"Lost contact at "+car.position);
        }
        driver.send({type:"input",seq,dt:1/30,throttle:control.throttle,brake:control.brake,
          steer:Math.max(-1,Math.min(1,-control.steering*.68/.6)),handbrake:0,vehicleMask:1,playerMask:0});
      }
      const delta = stream.latest.get("regional_land");
      assert.equal(full.latest.has("regional_land"),false);
      if (delta && !crossed) {
        checkCrossing(setup,complete,delta);
        crossed = true;
      }
      if (crossed && progress[1] > 98 && observedVehicle(full,stream).position[0] > 1035) break;
      await pause(34);
    }
    t.diagnostic(JSON.stringify({progress,maxError,crossed,added:stream.latest.get("regional_land")?.added.length}));
    assert.ok(crossed && progress[0]>50 && progress[1]>98 && observedVehicle(full,stream).position[0]>1035);
  },90000);
});

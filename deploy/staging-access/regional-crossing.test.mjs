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
    regionalLand:initial.regional_land, regionalModels:initial.regional_models},delta);
  assert.equal(updated?.regionalLand.sequence,1);
  assert.equal(updated?.regionalModels.sequence,1);
  assert.deepEqual(updated.authored_layout.objects,windowObjects(full,[2,4]));
  assert.ok(delta.added.length > 0 && delta.added.length < delta.order.length);
  return updated;
}

function windowObjects(full,cell) {
  return full.data.authored_layout.objects.filter(object => {
    if (!object.id.startsWith("binational-land-")) return true;
    return [0,2].every((axis,i) => {
      const center = cell[i]*512, extent = object.size[axis]/2;
      return object.position[axis]+extent >= center-9*512 &&
        object.position[axis]-extent < center+10*512;
    });
  });
}

async function enableStreaming(driver) {
  const setup = driver.wait(p=>p.type==="map_snapshot" && p.regional_land,15000);
  driver.send({type:"snapshot_format",version:0,regional_land:1});
  return setup;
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
    let seq = 0, crossed = false, far;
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
        far = checkCrossing(setup,complete,delta);
        crossed = true;
      }
      if (crossed && progress[1] > 98 && observedVehicle(full,stream).position[0] > 1035) break;
      await pause(34);
    }
    t.diagnostic(JSON.stringify({progress,maxError,crossed,added:stream.latest.get("regional_land")?.added.length}));
    assert.ok(crossed && progress[0]>50 && progress[1]>98 && observedVehicle(full,stream).position[0]>1035);

    const input = (driver, throttle, brake, steer=0) =>
      driver.send({type:"input",seq:++seq,dt:1/30,throttle,brake,steer,handbrake:0,vehicleMask:1,playerMask:0});
    for (const driver of drivers) input(driver,0,1);
    await stream.wait(p=>p.type==="snapshot" && Math.abs(stream.vehicle()?.speed)<.15,90000);
    const stopped = stream.vehicle().position;
    assert.ok(stopped[0]>1024);
    await stream.close();
    const resumed = await stream.reconnect();
    assert.equal(resumed.latest.get("session_restored")?.reason,"PRESERVED");
    assert.equal(resumed.latest.get("welcome").room_id,world_id);
    const replacement = await enableStreaming(resumed);
    assert.equal(replacement.world_id,world_id);
    assert.equal(replacement.data.map_revision,complete.data.map_revision);
    assert.equal(replacement.regional_land.sequence,0);
    assert.equal(replacement.regional_models.sequence,0);
    assert.deepEqual(replacement.data.authored_layout.objects,far.authored_layout.objects);
    await Promise.all([resumed,full].map(peer=>peer.wait(p=>p.type==="snapshot" &&
      p.data.entities.some(e=>e.id===resumed.self()) && !p.data.entities.some(e=>e.id===stream.self()),15000)));
    assert.ok(Math.hypot(...resumed.vehicle().position.map((v,i)=>v-stopped[i]))<1);
    // Reverse in the same lane to cross the boundary again without a teleport.
    const path = courses[1];
    const reverse = pilotCourse({points:[path.spans.at(-1).b,...path.spans.map(s=>s.a).reverse()]});
    let metres = Math.max(0,path.length-progress[1]-20);
    while (!resumed.latest.has("regional_land") && Date.now()<deadline) {
      const car = resumed.vehicle(), [x,,z] = car.position, [u,v,k,w] = car.rotation;
      const yaw = Math.atan2(2*(u*k+v*w),1-2*(u*u+v*v))+Math.PI;
      const control = driveLane(reverse,{x,z,yaw,speed:Math.abs(car.speed)},metres);
      metres = control.metres;
      input(resumed,-.6,0,Math.max(-1,Math.min(1,control.steering*.68/.6)));
      for (const peer of [full,resumed]) {
        assert.equal(observedVehicle(peer,resumed).wheels.filter(w=>w.grounded).length,4);
      }
      await pause(34);
    }
    input(resumed,0,1);
    const back = resumed.latest.get("regional_land");
    assert.equal(back?.sequence,1,"reverse crossing must resume streaming");
    const restored = applyRegionalLand({...replacement.data,combat_world_id:world_id,
      regionalLand:replacement.regional_land,regionalModels:replacement.regional_models},back);
    assert.equal(restored.regionalModels.sequence,1);
    assert.deepEqual(restored.authored_layout.objects,setup.data.authored_layout.objects);
    assert.equal(full.latest.has("regional_land"),false);
    // Reliable land updates can precede the physics frame for the same cell.
    const returned = await Promise.all([full,resumed].map(async peer => {
      const frame = await peer.wait(p=>p.type==="snapshot" &&
        p.data.entities.some(e=>e.id===resumed.self() && e.position[0]<1024),15000);
      const car = frame.data.entities.find(e=>e.id===resumed.self());
      assert.equal(car.wheels.filter(w=>w.grounded).length,4);
      return {tick:frame.data.tick,x:car.position[0]};
    }));
    t.diagnostic(JSON.stringify({stopped,returned,sequence:back.sequence}));

    // The owner used the full map for both crossings. Opt in at its own
    // stopped position, then replace its socket while the guest stays online.
    assert.equal(full.latest.get("map_snapshot"),complete);
    const before = full.vehicle().position;
    const cell = [0,2].map(axis=>Math.floor(before[axis]/512));
    const ownerWindow = await enableStreaming(full);
    assert.deepEqual(ownerWindow.data.authored_layout.objects,windowObjects(complete,cell));
    await full.close();
    const owner = await full.reconnect();
    assert.equal(owner.latest.get("session_restored")?.reason,"PRESERVED");
    assert.equal(owner.latest.get("welcome").room_id,world_id);
    assert.equal(owner.latest.get("map_snapshot").regional_land,undefined);
    const fresh = await enableStreaming(owner);
    assert.equal(fresh.world_id,world_id);
    assert.equal(fresh.data.map_revision,complete.data.map_revision);
    assert.equal(fresh.regional_land.sequence,0);
    assert.deepEqual(fresh.data.authored_layout.objects,ownerWindow.data.authored_layout.objects);
    await Promise.all([resumed,owner].map(peer=>peer.wait(p=>p.type==="snapshot" &&
      [owner,resumed].every(driver=>p.data.entities.some(e=>e.id===driver.self())) &&
      !p.data.entities.some(e=>e.id===full.self() || e.id===stream.self()),15000)));
    assert.ok(Math.hypot(...owner.vehicle().position.map((v,i)=>v-before[i]))<1);
    assert.equal(resumed.latest.get("map_snapshot"),replacement);
    assert.equal(resumed.latest.get("regional_land"),back);
    t.diagnostic(JSON.stringify({ownerCell:cell,restored:owner.vehicle().position}));

    // Shadow a guest that missed the return update. Use the next real
    // outbound delta, even though it brings us back to the original cell.
    const stale = {...replacement.data,combat_world_id:world_id,
      regionalLand:replacement.regional_land,regionalModels:replacement.regional_models};
    await resumed.wait(p=>p.type==="snapshot" && Math.abs(resumed.vehicle().speed)<.15,90000);
    assert.ok(resumed.vehicle().position[0]<1024);
    let forward = Math.max(0,path.length-metres-10);
    while (resumed.latest.get("regional_land")===back && Date.now()<deadline) {
      const car = resumed.vehicle(), [x,,z] = car.position, [u,v,k,w] = car.rotation;
      const yaw = Math.atan2(2*(u*k+v*w),1-2*(u*u+v*v));
      const control = driveLane(path,{x,z,yaw,speed:car.speed},forward);
      forward = control.metres;
      input(resumed,control.throttle,control.brake,Math.max(-1,Math.min(1,-control.steering*.68/.6)));
      for (const peer of [owner,resumed])
        assert.equal(observedVehicle(peer,resumed).wheels.filter(w=>w.grounded).length,4);
      await pause(34);
    }
    input(resumed,0,1);
    const outbound = resumed.latest.get("regional_land");
    assert.equal(outbound.sequence,2);
    assert.equal(applyRegionalLand(stale,outbound),null,"missing sequence 1 requires readmission");
    assert.deepEqual(stale.authored_layout.objects,far.authored_layout.objects);
    const healthy = applyRegionalLand(restored,outbound);
    assert.equal(healthy.regionalModels.sequence,2);
    assert.deepEqual(healthy.authored_layout.objects,windowObjects(complete,[2,4]));
    await resumed.wait(p=>p.type==="snapshot" && Math.abs(resumed.vehicle().speed)<.15,90000);
    const retained = resumed.vehicle().position;
    assert.ok(retained[0]>1024);

    // Exercise the retry requested by the reducer through the original
    // authenticated session. The full map must precede the new sequence.
    await resumed.close();
    const recovered = await stream.reconnect();
    assert.equal(recovered.latest.get("session_restored")?.reason,"PRESERVED");
    assert.equal(recovered.latest.get("welcome").room_id,world_id);
    const fallback = recovered.latest.get("map_snapshot");
    assert.equal(fallback.world_id,world_id);
    assert.equal(fallback.regional_land,undefined);
    assert.equal(fallback.data.map_revision,complete.data.map_revision);
    assert.deepEqual(fallback.data.authored_layout.objects,complete.data.authored_layout.objects);
    const readmitted = await enableStreaming(recovered);
    assert.equal(readmitted.world_id,world_id);
    assert.equal(readmitted.data.map_revision,complete.data.map_revision);
    assert.equal(readmitted.regional_land.sequence,0);
    assert.deepEqual(readmitted.data.authored_layout.objects,healthy.authored_layout.objects);
    await Promise.all([owner,recovered].map(peer=>peer.wait(p=>p.type==="snapshot" &&
      [owner,recovered].every(driver=>p.data.entities.some(e=>e.id===driver.self())) &&
      !p.data.entities.some(e=>e.id===resumed.self()),15000)));
    assert.equal(owner.latest.get("map_snapshot"),fresh);
    assert.ok(Math.hypot(...recovered.vehicle().position.map((v,i)=>v-retained[i]))<1);
    for (const peer of [owner,recovered])
      assert.equal(observedVehicle(peer,recovered).wheels.filter(w=>w.grounded).length,4);
    t.diagnostic(JSON.stringify({missed:back.sequence,rejected:outbound.sequence,
      admitted:readmitted.regional_land.sequence,retained,restored:recovered.vehicle().position}));
  },90000);
});

import assert from "node:assert/strict";
import test from "node:test";
import { setTimeout as pause } from "node:timers/promises";
import { buildDrivingMap } from "../../frontend/src/navigation/lanes/drivingLanes.ts";
import { bindCircuit, layoutCircuit } from "../../frontend/src/navigation/lanes/quayCircuit.ts";
import { driveLane, pilotCourse } from "../../frontend/src/navigation/lanes/lanePilot.ts";
import { binary, spawnGroundedPair, observedVehicle, withDrivers } from "./driver-fixture.mjs";
import { repairAlpine } from "../../frontend/src/worldBuilder/generation/repairAlpine.ts";
import { alpineCircuit, legacyAlpineCircuit } from "../../frontend/src/worldBuilder/generation/alpineCircuit.ts";
import { regionalDrive } from "../../frontend/src/worldBuilder/generation/regionalDrive.ts";
import { lakeMap } from "../../frontend/src/worldBuilder/generation/lakeAster.ts";
import { mountainPass } from "../../frontend/src/worldBuilder/generation/mountainPass.ts";
import { landSurvey } from "../../frontend/src/worldBuilder/generation/landSurvey.ts";
import { summitPath, summitSplit } from "../../frontend/src/worldBuilder/generation/summitTrail.ts";
import { mapExport } from "../../frontend/src/worldBuilder/document/mapDocument.ts";

async function joinPair(connect,layout) {
  const map=layout.map_id, document=JSON.parse(mapExport(lakeMap(layout)));
  const a=await connect("RidgeA","male"), b=await connect("RidgeB","female");
  const {world_id}=await a.ok("world_create",{name:"Ridge Drive",map,listed:true});
  await a.ok("mode_join",{mode:"editor",hero:"brz",map});
  await a.ok("editor_apply",{world_id,document});
  await a.ok("mode_leave");
  return spawnGroundedPair([a,b], world_id, map);
}

for (const biome of ["forest","desert"]) test("Two BRZ drivers stay grounded at the Summit crest and descent joint in "+biome, {
  skip: !binary && "Set AVENSKY_TEST_GAME_BIN to the built staging-capable server",
  timeout: 45000,
}, () => withDrivers(async connect => {
  const layout=mountainPass({seed:41,biome,levels:2,flicker:true,ridgeLoop:true});
  const {ridge}=summitPath(41,biome);
  const ground=landSurvey(layout.objects.filter(o=>o.terrain?.trail));
  // Only relocate the two start pads. The road, hill and fitted rails
  // are the same objects the generator sends to a regular Free Drive.
  const starts=[Math.floor(summitSplit/2),summitSplit-1];
  layout.spawns=layout.spawns.map((pad,i)=>{
    const k=starts[i], [x,y,z]=ridge[k], [u,,v]=ridge[k+2];
    return {...pad,position:[x,y,z],yaw:Math.atan2(u-x,v-z)*180/Math.PI};
  });
  const [a,b]=await joinPair(connect,layout);
  async function drive(driver,peer,k){
    let seq=0;
    const input=throttle=>driver.send({type:"input",seq:++seq,dt:1/30,throttle,steer:0,
      brake:0,handbrake:0,vehicleMask:1,playerMask:0});
    assert.ok(Math.abs(driver.vehicle().position[2]-ridge[k][2])<1);
    const until=Date.now()+12000;
    try {
      while(Date.now()<until){
        const cars = [driver.vehicle(), observedVehicle(peer, driver)];
        for (const car of cars) {
          const [x,y,z]=car.position;
          const lift=y-ground(x,z);
          assert.ok(lift>.65 && lift<1.1,"Chassis clearance "+lift);
          assert.equal(car.wheels.filter(w=>w.grounded).length,4);
        }
        if(cars.every(car => car.position[2] < ridge[k+1][2]-3)) return;
        input(cars[0].speed<6?.68:0);
        await pause(35);
      }
      assert.fail("BRZ failed to cross the next terrain row");
    } finally {
      input(0);
    }
  }
  await Promise.all([drive(a,b,starts[0]),drive(b,a,starts[1])]);
}));

test("Two BRZs pass on the Summit garage ramp and see each other reach the opposite deck", {
  skip: !binary && "Set AVENSKY_TEST_GAME_BIN to the built staging-capable server",
  timeout: 45000,
}, () => withDrivers(async connect => {
  const layout = mountainPass({seed:41, biome:"forest", levels:2, flicker:true, ridgeLoop:true});
  const ramps = buildDrivingMap(layout.objects).lanes.filter(lane => lane.road === "garage-ramp");
  assert.equal(ramps.length, 2);
  const landings = layout.objects.filter(item => item.piece === "garage-ramp-turn")
    .sort((a, b) => a.position[1] - b.position[1]);
  assert.equal(landings.length, 2);
  const floors = landings.map(item => item.position[1] + item.size[1]);
  const [up, down] = [ramps.find(lane => lane.start.y < lane.end.y), ramps.find(lane => lane.start.y > lane.end.y)];
  assert.ok(up && down);
  const lanes = [up, down];
  // Only move the two start pads. Line up with the two GPS lanes at the centers
  // of the stock landings, so both cars must cross both physical ramp seams.
  layout.spawns = layout.spawns.map((pad, i) => ({
    ...pad, position:[lanes[i].start.x, floors[i], landings[i].position[2]], yaw:i === 0 ? 0 : 180,
  }));
  const drivers = await joinPair(connect, layout);
  const sawPass = new Set();
  // Each socket must report both cars' wheel contact and chassis height,
  // including while the two vehicles pass each other on the slope.
  function observe(observerIndex, carIndex) {
    const car = observedVehicle(drivers[observerIndex], drivers[carIndex]);
    const [x, y, z] = car.position;
    const lane = lanes[carIndex];
    const grade = (lane.end.y - lane.start.y) / (lane.end.z - lane.start.z);
    const surface = Math.max(floors[0], Math.min(floors[1], lane.start.y + grade * (z - lane.start.z)));
    assert.ok(Math.abs(x - lane.start.x) < .55, "BRZ left its ramp lane at " + car.position);
    assert.ok(y - surface > .72 && y - surface < 1.1, "Incorrect ramp clearance at " + car.position);
    assert.equal(car.wheels.filter(wheel => wheel.grounded).length, 4, "Lost wheel contact at " + car.position);
    return car;
  }
  const distanceToLanding = (i, car) => (landings[1-i].position[2] - car.position[2]) * (i === 0 ? 1 : -1);
  for (let observer = 0; observer < 2; observer++) {
    for (let i = 0; i < 2; i++) {
      const car = observe(observer, i);
      assert.ok(Math.abs(car.position[2] - landings[i].position[2]) < 1, "Wrong departure floor");
    }
  }
  let seq = 0;
  const deadline = Date.now() + 25000;
  while (Date.now() < deadline) {
    seq++;
    const observations = drivers.map((_, observer) => drivers.map((__, i) => observe(observer, i)));
    for (const [observer, [ascending, descending]] of observations.entries()) {
      // The uphill car started behind the downhill car. Both must be on the
      // middle section of the incline when their longitudinal order reverses.
      if (ascending.position[2] >= descending.position[2] &&
          ascending.position[2] < up.end.z && descending.position[2] > up.start.z) {
        sawPass.add(observer);
      }
    }
    const settled = observations.every(cars => cars.every((car, i) =>
      Math.abs(distanceToLanding(i, car)) < 1.3 && Math.abs(car.speed) < .18));
    if (settled) {
      assert.equal(sawPass.size, 2, "Both drivers must see each other pass on the incline");
      return;
    }
    for (const [i, driver] of drivers.entries()) {
      const car = observations[i][i];
      const remaining = distanceToLanding(i, car);
      const stop = remaining < .3 + car.speed * car.speed / 13;
      driver.send({type:"input", seq, dt:1/30, throttle:!stop && car.speed < 4 ? .6 : 0,
        steer:0, brake:stop ? 1 : 0, handbrake:0, vehicleMask:1, playerMask:0});
    }
    await pause(33);
  }
  assert.fail("Garage traversal timed out at " + JSON.stringify(drivers.map(driver => driver.vehicle().position)));
}));

// This replay takes about three minutes at real-time physics speed.
test("Both BRZs complete the seed 41 forest loop from the original garage pads", {
  skip: (!binary || process.env.AVENSKY_FULL_LAP !== "1") && "Set AVENSKY_TEST_GAME_BIN and AVENSKY_FULL_LAP=1",
  timeout: 285000,
}, () => withDrivers(async connect => {
  const layout=mountainPass({seed:41,biome:"forest",levels:2,flicker:true,ridgeLoop:true});
  const lap=bindCircuit(buildDrivingMap(layout.objects),layout.objects,layoutCircuit(layout));
  assert.ok(lap && lap.metres>1600);
  const course=pilotCourse(lap);
  const [a,b]=await joinPair(connect,layout);
  let stopped=false;
  async function follow(driver,delay) {
    await pause(delay);
    let seq=0,metres=0;
    const until=Date.now()+245000;
    while(!stopped && Date.now()<until) {
      const car=driver.vehicle(), [x,,z]=car.position, [i,j,k,w]=car.rotation, speed=car.speed;
      const yaw=Math.atan2(2*(i*k+j*w),1-2*(i*i+j*j));
      const control=driveLane(course,{x,z,yaw,speed},metres);
      metres=control.metres;
      assert.equal(car.wheels.filter(w=>w.grounded).length,4,"Wheel contact at "+metres);
      if(metres>10) {
        const p=course.sample(metres);
        assert.ok(Math.hypot(x-p.x,z-p.z)<1.5,"Departed GPS lane at "+metres);
      }
      let {throttle,brake}=control;
      let steer=Math.max(-1,Math.min(1,-control.steering*.68/.6));
      // Approach the start stripe, ease through the city dips, then
      // slow down for the final right-angle turn beside the divider.
      if(!metres && z<lap.points[0].z-5) {steer=0; throttle=speed<8 ? .62 : 0; brake=0;}
      if(metres>433 && metres<598 && speed>9) {throttle=0; brake=Math.min(.55,(speed-9)*.42);}
      if(metres>1600 && speed>5) {throttle=0; brake=.5;}
      if(control.finished) {throttle=.65; brake=0; steer=0;}
      driver.send({type:"input",seq:++seq,dt:1/30,throttle,brake,steer,handbrake:0,vehicleMask:1,playerMask:0});
      if(control.finished) return;
      await pause(33);
    }
    if(!stopped) assert.fail("BRZ stalled at "+metres);
  }
  try {await Promise.all([follow(a,0),follow(b,2500)]);}
  finally {stopped=true;}
}));

const alpineRecipe={seed:41,biome:"forest",levels:2,flicker:true,outerRidges:true,switchbacks:true};
for (const [name,generate] of [
  ["Generated Alpine switchbacks",()=>alpineCircuit(alpineRecipe)],
  ["Repaired Alpine switchbacks",()=>repairAlpine(legacyAlpineCircuit(alpineRecipe))],
  ["Regional Alpine",()=>regionalDrive("alpine")],
]) test(name+" admits both BRZs at the original starts while the first car is parked", {
  skip: !binary && "Set AVENSKY_TEST_GAME_BIN to the built staging-capable server",
  timeout: 45000,
}, () => withDrivers(async connect => {
  const layout=generate();
  const [red,blue]=await joinPair(connect,layout);
  for (const observer of [red,blue]) {
    for (const [index,driver] of [red,blue].entries()) {
      const car=observedVehicle(observer,driver);
      const [x,,z]=layout.spawns[index].position;
      assert.ok(Math.hypot(car.position[0]-x,car.position[2]-z)<.25);
      assert.equal(car.wheels.filter(w=>w.grounded).length,4);
    }
  }
}));

// Opt-in engineering probe for the unresolved Summit crest between the tunnel
// ascent and the city underpass. Ordinary forest laps slow down at this joint.
test("Measure high-speed Summit city underpass wheel contact on both clients", {
  skip: (!binary || process.env.AVENSKY_UNDERPASS_PROBE !== "1") && "Set AVENSKY_TEST_GAME_BIN and AVENSKY_UNDERPASS_PROBE=1",
  timeout: 90000,
}, async t => withDrivers(async connect => {
  const layout = mountainPass({seed:41, biome:"forest", levels:2, flicker:true, ridgeLoop:true});
  const {lanes} = buildDrivingMap(layout.objects);
  const flat = lanes.filter(lane => lane.road === "evacuation" && lane.end.z > lane.start.z).at(-1);
  // Preserve every collider. The two stock pads move to the straight, level
  // bore so a BRZ can reach the target speed before the incline and crest.
  layout.spawns = layout.spawns.map((pad,i) => ({
    ...pad, position:[flat.start.x,flat.start.y,flat.start.z - 14*i], yaw:0,
  }));
  const drivers = await joinPair(connect, layout);
  const readings = drivers.map(() => drivers.map(() => ({
    tick:-1, count:0, lost:[], speedMin:Infinity, speedMax:0, endZ:-Infinity,
  })));
  let seq = 0;
  const deadline = Date.now() + 65000;
  while (Date.now() < deadline) {
    seq++;
    for (const [j,observer] of drivers.entries()) {
      const tick = observer.latest.get("snapshot").data.tick;
      for (const [i,driver] of drivers.entries()) {
        const read = readings[j][i], car = observedVehicle(observer,driver), z = car.position[2];
        read.endZ = Math.max(read.endZ,z);
        if (tick === read.tick || z < 271 || z > 400) continue;
        read.tick = tick;
        read.count++;
        read.speedMin = Math.min(read.speedMin,car.speed);
        read.speedMax = Math.max(read.speedMax,car.speed);
        const grounded = car.wheels.filter(w => w.grounded).length;
        if (grounded < 4) read.lost.push({z,grounded});
      }
    }
    if (readings.every(row => row.every(read => read.endZ >= 399))) break;
    for (const driver of drivers) {
      const car = driver.vehicle(), end = car.position[2] > 399;
      driver.send({type:"input",seq,dt:1/30,throttle:!end && car.speed < 18 ? .85 : 0,
        brake:end ? 1 : car.speed > 18.5 ? .4 : 0, steer:0,handbrake:0,vehicleMask:1,playerMask:0});
    }
    await pause(25);
  }
  for (const [j,row] of readings.entries()) for (const [i,r] of row.entries()) {
    assert.ok(r.endZ >= 399 && r.count > 60 && r.speedMin >= 17 && r.speedMax <= 20,
      "Drive the complete measured underpass at the intended speed");
    const span = r.lost.length ? r.lost[0].z.toFixed(1) + "–" + r.lost.at(-1).z.toFixed(1) + " m" : "none";
    t.diagnostic("Observer " + (j+1) + ", BRZ " + (i+1) + ": " + r.count + " snapshots; "
      + r.speedMin.toFixed(1) + "–" + r.speedMax.toFixed(1) + " m/s; contact loss at z=" + span
      + "; minimum grounded wheels " + Math.min(4,...r.lost.map(s => s.grounded)));
  }
  assert.ok(readings.every(row => row.every(r => r.lost.length === 0)),
    "At least one wheel left the surface; see the observed crest positions above");
}));

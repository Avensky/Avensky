import assert from "node:assert/strict";
import test from "node:test";
import { setTimeout as pause } from "node:timers/promises";
import { buildDrivingMap } from "../../frontend/src/navigation/lanes/drivingLanes.ts";
import { bindCircuit, layoutCircuit } from "../../frontend/src/navigation/lanes/quayCircuit.ts";
import { driveLane, pilotCourse } from "../../frontend/src/navigation/lanes/lanePilot.ts";
import { binary, withDrivers } from "./driver-fixture.mjs";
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
  for(const driver of [a,b]){
    await driver.ok("world_join",{world_id});
    const result=driver.wait(p=>["spawn_ready","spawn_error"].includes(p.type));
    driver.send({type:"spawn_request",map,vehicle:"brz",mode:"sandbox"});
    const ready=await result;
    assert.equal(ready.type,"spawn_ready",ready.message);
    await driver.wait(p=>p.type==="snapshot" && driver.vehicle());
  }
  await pause(700);
  return [a,b];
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
  async function drive(driver,k){
    let seq=0;
    const input=throttle=>driver.send({type:"input",seq:++seq,dt:1/30,throttle,steer:0,
      brake:0,handbrake:0,vehicleMask:1,playerMask:0});
    assert.ok(Math.abs(driver.vehicle().position[2]-ridge[k][2])<1);
    const until=Date.now()+12000;
    try {
      while(Date.now()<until){
        const car=driver.vehicle(),[x,y,z]=car.position;
        const lift=y-ground(x,z);
        assert.ok(lift>.65 && lift<1.1,"Chassis clearance "+lift);
        assert.equal(car.wheels.filter(w=>w.grounded).length,4);
        if(z<ridge[k+1][2]-3) return;
        input(car.speed<6?.68:0);
        await pause(35);
      }
      assert.fail("BRZ failed to cross the next terrain row");
    } finally {
      input(0);
    }
  }
  await Promise.all([drive(a,starts[0]),drive(b,starts[1])]);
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

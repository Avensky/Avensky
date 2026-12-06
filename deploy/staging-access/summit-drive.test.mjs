import assert from "node:assert/strict";
import test from "node:test";
import { setTimeout as pause } from "node:timers/promises";
import { binary, withDrivers } from "./driver-fixture.mjs";
import { lakeMap } from "../../frontend/src/worldBuilder/generation/lakeAster.ts";
import { mountainPass } from "../../frontend/src/worldBuilder/generation/mountainPass.ts";
import { landSurvey } from "../../frontend/src/worldBuilder/generation/landSurvey.ts";
import { summitPath, summitSplit } from "../../frontend/src/worldBuilder/generation/summitTrail.ts";
import { mapExport } from "../../frontend/src/worldBuilder/document/mapDocument.ts";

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

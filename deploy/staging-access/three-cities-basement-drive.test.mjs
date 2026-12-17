import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import test from "node:test";
import {setTimeout as pause} from "node:timers/promises";
import {binary, observedVehicle, spawnGroundedPair, withDrivers} from "./driver-fixture.mjs";
import {mapExport} from "../../frontend/src/worldBuilder/document/mapDocument.ts";
import {lakeMap} from "../../frontend/src/worldBuilder/generation/lakeAster.ts";

const installedFile = new URL("../../avenlab-server/src/assets/blocks/american_three_cities_colliders.json",import.meta.url);

for (const [site, street, topX, rampZ] of [
  ["ash", "Ash Street", -1454, -29], ["magnolia", "Magnolia Street", -1064, 74],
]) test(`Two drivers cross the ${street} residential basement ramp in opposite directions`, {
  skip: !binary && "Set AVENSKY_TEST_GAME_BIN to the game server", timeout:120000,
}, async t => withDrivers(async connect => {
  const source = JSON.parse(await readFile(installedFile,"utf8")).authored_layout;
  const ramp = source.objects.find(o => o.id===`resident-${site}-ramp`);
  // Survey all of the installed objects that can intersect the drive. The
  // test room fits in one editor request and uses the actual cut terrain,
  // neighboring buildings, driveway, roof and basement geometry.
  const intersects = o => {
    const radius = Math.hypot(o.size[0],o.size[2])/2;
    return o.position[0]+radius >= topX-16 && o.position[0]-radius <= topX+59 &&
      o.position[2]+radius >= rampZ-9 && o.position[2]-radius <= rampZ+12;
  };
  assert.ok(ramp?.terrain);
  const starts = [[topX+1,.045,rampZ-1.45],[topX+49,-4.25,rampZ+1.45]];
  const map = "coastal_district";
  const layout = {...source, map_id:map, objects:source.objects.filter(intersects), groups:[],
    spawns:source.spawns.map((pad,i)=>({...pad,position:starts[i],yaw:i===0 ? 90 : -90}))};
  const saved = JSON.parse(mapExport(lakeMap(layout,"Residential ramp driving check")));
  const drivers = [await connect("HousingWest","female"),await connect("HousingEast","male")];
  const owner=drivers[0];
  const {world_id}=await owner.ok("world_create",{map,name:"Residential ramp",listed:true});
  await owner.ok("mode_join",{mode:"editor",map,hero:"brz"});
  await owner.ok("editor_apply",{world_id,document:saved});
  await owner.ok("mode_leave");
  await spawnGroundedPair(drivers,world_id,map);

  const ticks=new Set(), passed=new Set();
  const directions = drivers.map(d=>d.vehicle().position[0]<topX+24 ? 1 : -1);
  assert.notEqual(directions[0],directions[1]);
  const goals = directions.map(direction=>direction===1 ? starts[1][0] : starts[0][0]);
  const finish = Date.now()+85000;
  for (let seq=1;Date.now()<finish;seq++) {
    const settled=[];
    for (const [j, observer] of drivers.entries()) {
      const cars=drivers.map(driver=>observedVehicle(observer,driver));
      const down=cars[directions.indexOf(1)], up=cars[directions.indexOf(-1)];
      if (down.position[0]>up.position[0] && down.position[0]<topX+42 && up.position[0]>topX+3) passed.add(j);
      for (const [i, car] of cars.entries()) {
        const [x,y,z]=car.position, lane=directions[i]===1 ? starts[0][2] : starts[1][2];
        assert.ok(Math.abs(z-lane)<.8,"BRZ left its ramp lane: "+car.position);
        assert.ok(car.wheels.every(w=>w.grounded),"Lost support: "+car.position);
        // The ceiling and the street above the lower floor cannot pass this test.
        const roadY=x < topX ? .095 : x > topX+44 ? -4.25 : .095-(x-topX)*4.345/44;
        assert.ok(y-roadY>.5 && y-roadY<1.35,"Unexpected chassis height: "+car.position);
        settled.push(Math.abs(goals[i]-x)<1.5 && car.speed<.24);
      }
    }
    ticks.add(drivers[1].latest.get("snapshot").data.tick);
    if (settled.every(Boolean)) {
      assert.equal(passed.size,2);
      t.diagnostic(`Both clients saw the passing BRZs settle on opposite levels across ${ticks.size} server snapshots.`);
      return;
    }
    for (const [i,d] of drivers.entries()) {
      const car=d.vehicle(), remaining=(goals[i]-car.position[0])*directions[i];
      const stop=remaining < .35+car.speed*car.speed/13;
      d.send({type:"input",seq,dt:1/30,steer:0,throttle:!stop && car.speed<4 ? .68 : 0,
        brake:stop ? 1 : car.speed>5 ? .4 : 0,handbrake:0,vehicleMask:1,playerMask:0});
    }
    await pause(33);
  }
  assert.fail("Garage crossing timed out: "+JSON.stringify(drivers.map(d=>d.vehicle().position)));
}));

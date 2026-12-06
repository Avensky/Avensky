import assert from "node:assert/strict";
import test from "node:test";
import { setTimeout as pause } from "node:timers/promises";
import { binary, withDrivers } from "./driver-fixture.mjs";
import template from "../../avenlab-server/src/assets/blocks/road_precision_colliders.json" with {type:"json"};
import { guardrail } from "../../frontend/src/worldBuilder/generation/harborPieces.ts";

const map = template.map_id;
test("two drivers share a fitted rail breach after reconnect", {
  skip: !binary && "Set AVENSKY_TEST_GAME_BIN to the built staging-capable server",
  timeout: 45000,
}, () => withDrivers(async connect => {
  const a = await connect("RailA", "male"), b = await connect("RailB", "female");
  const { world_id } = await a.ok("world_create", { name:"Rail Drive", map, listed:true });
  await a.ok("mode_join", {mode:"editor", hero:"brz", map});
  const rail = guardrail("barrier",-1.75,36,1.75,36,0);
  rail.size[0] = 10.5;
  const team_spawns = structuredClone(template.team_spawns);
  team_spawns.blue[0].yaw = 0;
  const document = {...template, team_spawns, authored_layout:{
    format:"avenlab-world-layout",version:1,map_id:map,title:"Rail Drive",
    base:"replace",ground:true,repeat:false,objects:[rail]
  }};
  await a.ok("editor_apply", {world_id,document});
  await a.ok("mode_leave");
  async function enter(driver) {
    await driver.ok("world_join", {world_id});
    const result=driver.wait(p=>["spawn_ready","spawn_error"].includes(p.type));
    driver.send({type:"spawn_request",map,vehicle:"brz",mode:"sandbox"});
    const ready=await result;
    assert.equal(ready.type,"spawn_ready",ready.message);
    await driver.wait(p=>p.type==="snapshot" && driver.vehicle());
  }
  await enter(a);
  await enter(b);
  await pause(500);
  const breach = { "@barrier:1": 0 };
  const damage = driver => driver.latest.get("snapshot").data.asset_health;
  assert.deepEqual(damage(b), {});
  async function drive(driver, target) {
    assert.ok(driver.vehicle().position[2] < 20);
    let seq = 0;
    const timer = setInterval(() => driver.send({
      type:"input", seq:++seq, dt:1/30, throttle:1, steer:0, brake:0,
      handbrake:0, vehicleMask:1, playerMask:0,
    }), 33);
    try {
      await driver.wait(p => p.type === "snapshot" && driver.vehicle()?.position[2] > target, 14000);
    } finally {
      clearInterval(timer);
      driver.send({type:"input", seq:++seq, dt:1/30, throttle:0, steer:0, brake:1,
        handbrake:0, vehicleMask:1, playerMask:0});
    }
    assert.ok(Math.abs(driver.vehicle().position[0]) < 1.75);
  }
  await drive(a, 60);
  assert.deepEqual(damage(a), breach);
  assert.deepEqual(damage(b), breach);
  await b.close();
  const returning = await b.reconnect();
  await enter(returning);
  assert.deepEqual(damage(returning), breach);
  await drive(returning, 41);
  assert.deepEqual(damage(returning), breach);
  assert.deepEqual(damage(a), breach);
}));

import assert from "node:assert/strict";
import test from "node:test";
import {lakeMap} from "../../frontend/src/worldBuilder/generation/lakeAster.ts";
import {parkPond} from "../../frontend/src/worldBuilder/generation/parkPond.ts";
import {mapExport} from "../../frontend/src/worldBuilder/document/mapDocument.ts";
import {binary, spawnGroundedPair, withDrivers} from "./driver-fixture.mjs";

test("Two clients see a driver walk from the dry bank across the duck pond footbridge", {
  skip: !binary && "Set AVENSKY_TEST_GAME_BIN to the built game server", timeout: 100000,
}, async t => withDrivers(async connect => {
  const driver = await connect("PondDriver", "female"), observer = await connect("PondObserver", "male");
  const layout = parkPond("duck"), map = layout.map_id;
  const {world_id} = await driver.ok("world_create", {map, name: "Pond crossing", listed: true});
  await driver.ok("mode_join", {mode:"editor", hero:"brz", map});
  await driver.ok("editor_apply", {world_id, document:JSON.parse(mapExport(lakeMap(layout)))});
  await driver.ok("mode_leave");
  await spawnGroundedPair([driver, observer], world_id, map);

  const reply = driver.wait(p => p.type === "hub_result" && p.request === 1);
  driver.send({type:"hub_interact", world_id, request:1});
  const ack = await reply;
  assert.equal(ack.walking, true, ack.message);
  await driver.wait(p => p.type === "hub_actors" && driver.feet()?.grounded && !driver.feet().transition, 45000);
  // Line up on dry land, then take the bridge's centerline in both directions.
  await driver.walkTo(world_id, 0, driver.feet().feet[2]);
  const bridge = layout.objects.find(o => o.id === "duck-pond-footbridge");
  assert.ok(bridge);
  for (const z of [8.2, 0, -8.2, 0, 8.2]) {
    await driver.walkTo(world_id, 0, z);
    const seen = await observer.wait(p => p.type === "hub_actors" && p.actors.some(a =>
      a.id === driver.self() && a.grounded && !a.transition && Math.hypot(a.feet[0], a.feet[2]-z)<.45 &&
      Math.abs(a.feet[1] - (z===0 ? .06 : .02))<.12));
    t.diagnostic(`Grounded walker at z=${z} on observer tick ${seen.tick}`);
  }
}));

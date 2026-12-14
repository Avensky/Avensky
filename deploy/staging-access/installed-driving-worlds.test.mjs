import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { binary, observedVehicle, spawnGroundedPair, withDrivers } from "./driver-fixture.mjs";

for (const map of ["lake_aster", "summit_crossing", "alpine_circuit", "regional_drive"]) {
  test(`Two drivers join the installed ${map} and share its original spawn pads`, {
    skip: !binary && "Set AVENSKY_TEST_GAME_BIN to the built game server", timeout: 60000,
  }, async () => withDrivers(async connect => {
    const source = new URL(`../../avenlab-server/src/assets/blocks/${map}_colliders.json`, import.meta.url);
    const {authored_layout: layout, metadata} = JSON.parse(await readFile(source, "utf8"));
    const drivers = [await connect("DriverOne", "female"), await connect("DriverTwo", "male")];
    const {world_id} = await drivers[0].ok("world_create", {map, name:metadata.name, listed:true});
    await spawnGroundedPair(drivers, world_id, map);
    for (const observer of drivers) {
      const usedPads = new Set();
      for (const driver of drivers) {
        const [x,y,z] = observedVehicle(observer, driver).position;
        const pad = layout.spawns.find(({position:[sx,sy,sz]}) =>
          Math.hypot(x - sx, z - sz) < 3 && y - sy > .5 && y - sy < 1.25);
        assert.ok(pad, `Unrecognized start at ${[x,y,z]} in ${map}`);
        usedPads.add(pad.id);
      }
      assert.equal(usedPads.size, 2, "Both clients see a different starting pad for each car");
    }
  }));
}

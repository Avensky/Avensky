import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {gardensApproach} from "./gardens-approach.mjs";

test("the braking entry is five metres into the elevated outbound lane and fails closed without its deck", () => {
  const world = JSON.parse(readFileSync(new URL(
    "../../avenlab-server/src/assets/blocks/american_three_cities_colliders.json", import.meta.url)));
  const {road, start, end, pose: [x, y, z, yaw]} = gardensApproach(world);
  assert.equal(road, "inner-viaduct-gardens-approach");
  assert.ok(Math.abs(y - 41.878681) < 0.001);
  assert.ok(Math.abs(Math.hypot(x - start.x, z - start.z) - 5) < 1e-6);
  assert.ok(Math.abs(Math.atan2(end.x - x, end.z - z) - yaw) < 1e-6);
  world.authored_layout.objects.find(o => o.id === road).solid = false;
  assert.throws(() => gardensApproach(world), /Gardens approach|Missing physical deck/);
});

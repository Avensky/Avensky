import assert from "node:assert/strict";
import test from "node:test";
import { shoppingMallReviewLayout, shoppingMallReviewRoute } from "../../frontend/src/worldBuilder/generation/shoppingMallScene.ts";
import { apronApproach, mallNetworkPlan, walkingDestinations } from "./shopping-mall-walk-plan.mjs";

test("the network plan preserves the complete surveyed walk and separates parked cars from its first waypoint", () => {
  const layout = shoppingMallReviewLayout(), before = structuredClone(layout);
  const review = shoppingMallReviewRoute(layout), plan = mallNetworkPlan(layout, review);
  assert.deepEqual(layout, before, "the review layout is not mutated");
  assert.deepEqual(plan.layout.objects, layout.objects);
  assert.deepEqual(plan.layout.spawns.map(spawn => spawn.position), [[4, 0, 76], [4, 0, -76]]);
  assert.equal(plan.south.length, 31);
  assert.equal(plan.north.length, 7);
  assert.deepEqual(plan.south[0].position, plan.south.at(-1).position);
  assert.deepEqual(plan.north[0].position, plan.north.at(-1).position);
  assert(plan.south.some(point => point.id === "south-escalator-middle" && point.position[1] > 2));
  assert(plan.south.some(point => point.id === "north-upper-bridge"));
  assert(plan.south.some(point => point.id === "south-upper-bridge"));
  const destinations = walkingDestinations(plan.south);
  assert.equal(destinations.length, 61);
  for (let index = 1; index < destinations.length; index++) {
    const a = destinations[index - 1].position, b = destinations[index].position;
    assert(Math.hypot(a[0] - b[0], a[2] - b[2]) <= 5.000001);
    assert(b.every(Number.isFinite));
  }
});

test("the network survey rejects different identities, transforms and disconnected legs", () => {
  const layout = shoppingMallReviewLayout(), review = shoppingMallReviewRoute(layout);
  const stale = structuredClone(review); stale.source_sha256 = "0".repeat(64);
  assert.throws(() => mallNetworkPlan(layout, stale));
  const moved = structuredClone(review); moved.placement.position[0] = 1;
  assert.throws(() => mallNetworkPlan(layout, moved), /native mall placement/);
  // JSON files do not retain the shared anchor references in the in-memory factory.
  const gap = JSON.parse(JSON.stringify(review)); gap.routes.find(route => route.id === "south-ascent").waypoints[0].position[2] += 1;
  assert.throws(() => mallNetworkPlan(layout, gap));
});

test("the apron approach clears each parked car before turning toward the mall", () => {
  const shape = { chassis_half_extents: [1, .7, 2.5], chassis_offset: [0, 0, 0] };
  for (const sign of [1, -1]) for (const side of [1, -1]) {
    const car = { position: [4, .8, sign * 76], rotation: sign > 0 ? [0, 1, 0, 0] : [0, 0, 0, 1], collider: shape };
    const feet = [4 + side * 1.4, .025, sign * 76];
    const approach = { id: "approach", position: [4, 0, sign * 70], level: "ground" };
    const points = apronApproach(car, feet, approach, "walker");
    assert.equal(points[1].position[0], 4 + side * 1.6);
    assert.equal(points[2].position[0], points[1].position[0]);
    assert.equal(points[2].position[2], sign * 70);
    assert.deepEqual(points.at(-1), approach);
    assert.throws(() => apronApproach(car, feet, { ...approach, position: [4, 0, sign * 76] }, "walker"), /Park behind/);
  }
});

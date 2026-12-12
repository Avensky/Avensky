import assert from "node:assert/strict";
import test from "node:test";
import { shoppingMallReviewLayout, shoppingMallReviewRoute } from "../../frontend/src/worldBuilder/generation/shoppingMallScene.ts";
import { apronApproach, mallNetworkPlan, rampSupportDestinations, walkingDestinations } from "./shopping-mall-walk-plan.mjs";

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
  const resized = structuredClone(layout); resized.objects[0].size[0] *= 2;
  assert.throws(() => mallNetworkPlan(resized, shoppingMallReviewRoute(resized)), /native mall dimensions/);
  const mismatchedSize = structuredClone(review); mismatchedSize.placement.size[1] *= 2;
  assert.throws(() => mallNetworkPlan(layout, mismatchedSize), /native mall dimensions/);
  // JSON files do not retain the shared anchor references in the in-memory factory.
  const gap = JSON.parse(JSON.stringify(review)); gap.routes.find(route => route.id === "south-ascent").waypoints[0].position[2] += 1;
  assert.throws(() => mallNetworkPlan(layout, gap));
});

// An original public fixture: a flat lead-in followed by an inclined floor.
// It intentionally cannot be described by a line between its end heights.
function floorStrip(profile) {
  const vertices = profile.flatMap(([z, y]) => [[-1, y, z], [1, y, z]]), indices = [];
  for (let i = 0; i < profile.length - 1; i++) indices.push([2 * i, 2 * i + 2, 2 * i + 1], [2 * i + 1, 2 * i + 2, 2 * i + 3]);
  return { role: "floor", vertices, indices };
}
const rampPoint = (y = .5, x = 0, z = 1) => ({ id: "surveyed-ramp", position: [x, y, z], level: "ramp" });

test("ramp destinations use the curved supporting floor while preserving the walking itinerary", () => {
  const curve = floorStrip([[0, 0], [2, 0], [8, 4]]);
  const waypoints = walkingDestinations([
    { id: "ramp-foot", position: [0, 0, 0], level: "ramp" },
    { id: "ramp-head", position: [0, 4, 8], level: "ramp" },
  ], 3);
  const upper = { id: "gallery", position: [4, 5.5, 8], level: "upper" };
  const ground = { id: "approach", position: [0, 0, -1], level: "ground" };
  waypoints.push(upper, ground);
  const before = structuredClone(waypoints), actual = rampSupportDestinations(waypoints, [curve]);
  assert.deepEqual(waypoints, before, "resolving expected support must not mutate the survey");
  assert.equal(actual.length, waypoints.length);
  assert(Math.abs(actual[1].position[1] - 4 / 9) < 1e-10);
  assert(Math.abs(waypoints[1].position[1] - 4 / 3) < 1e-10);
  assert(Math.abs(actual[1].support.deltaY + 8 / 9) < 1e-10);
  for (let i = 0; i < actual.length; i++) {
    assert.equal(actual[i].id, waypoints[i].id);
    assert.equal(actual[i].level, waypoints[i].level);
    assert.equal(actual[i].position[0], waypoints[i].position[0]);
    assert.equal(actual[i].position[2], waypoints[i].position[2]);
  }
  assert.equal(actual.at(-2), upper, "the upper gallery keeps its independent 5.5m survey assertion");
  assert.equal(actual.at(-1), ground);
});

test("support selection uses the surveyed floor, deduplicates shared faces and rejects ambiguity", () => {
  const lower = floorStrip([[0, 0], [2, 0]]), upper = floorStrip([[0, 1], [2, 1]]);
  const selected = rampSupportDestinations([rampPoint(.9)], [lower, upper, structuredClone(upper)])[0];
  assert.equal(selected.position[1], 1, "a lower actor position cannot select the floor below the surveyed branch");
  assert.equal(selected.support.nominalY, .9);
  assert(Math.abs(selected.support.deltaY - .1) < 1e-10);
  assert.throws(() => rampSupportDestinations([rampPoint(.5)], [lower, upper]), /Ambiguous surveyed floor support/);
  assert.throws(() => rampSupportDestinations([rampPoint(2.1)], [upper]), /Missing surveyed floor support/);
  assert.throws(() => rampSupportDestinations([rampPoint(.5, 3)], [upper]), /Missing surveyed floor support/);
});

test("the support oracle fails closed on non-floor, downward, vertical and malformed geometry", () => {
  const floor = floorStrip([[0, 0], [2, 0]]), point = rampPoint(0);
  for (const role of ["walls", "roof"]) assert.throws(() => rampSupportDestinations([point], [{ ...floor, role }]), /Missing upward-facing floor triangles/);
  const downward = { ...floor, indices: floor.indices.map(face => [...face].reverse()) };
  assert.throws(() => rampSupportDestinations([point], [downward]), /Missing upward-facing floor triangles/);
  const vertical = { role: "floor", vertices: [[-1, 0, 0], [1, 0, 0], [-1, 2, 0]], indices: [[0, 1, 2]] };
  assert.throws(() => rampSupportDestinations([point], [vertical]), /Missing upward-facing floor triangles/);
  assert.throws(() => rampSupportDestinations([point], [{ ...floor, role: "obstacle" }]), /Invalid mall collision role/);
  assert.throws(() => rampSupportDestinations([point], [{ ...floor, indices: [[0, 1, 99]] }]), /Invalid floor indices/);
  assert.throws(() => rampSupportDestinations([point], [{ ...floor, vertices: [[0, NaN, 0]] }]), /Invalid floor vertices/);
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

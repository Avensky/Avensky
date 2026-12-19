import assert from "node:assert/strict";
import test from "node:test";
import { screenSideAlignment } from "../scripts/ysidro-side-alignment.mjs";

function straight(toeY) {
  const points = [];
  for (const [index,x] of [[18,-1],[19,0],[47,30],[48,31]]) points[index] = {x,z:0};
  return screenSideAlignment(points,(x,z) => x <= (z < -1 ? 10 : 5) ? 10 : undefined,
    () => toeY,10,10);
}

test("each track budgets its own remaining distance after the deck", () => {
  const plan = straight(7.5);
  assert.equal(plan.minRadiusM,null); // Straight line
  const [left,center,right] = plan.tracks;
  assert.ok(Math.abs(left.availableM-20) <= 0.11);
  assert.ok(Math.abs(center.availableM-25) <= 0.11);
  assert.equal(right.availableM,center.availableM);
  assert.ok(left.shortfallM > 1.6 && left.shortfallM < 1.9);
  assert.equal(center.shortfallM,0);
  assert.throws(() => straight(undefined),/missing receiving pavement/);
});

test("a symmetric quarter-circle cubic recovers the design radius", () => {
  const points = [];
  points[18] = {x:-1,z:0}; points[19] = {x:0,z:0};
  points[47] = {x:20,z:20}; points[48] = {x:20,z:21};
  const handle = 20*4*(Math.SQRT2-1)/3;
  const plan = screenSideAlignment(points,x => x < 2 ? 0 : undefined,() => 0,handle,handle);
  assert.ok(Math.abs(plan.minRadiusM-20) < 0.25);
});

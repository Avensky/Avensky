import assert from "node:assert/strict";
import test from "node:test";
import {checkWheelTrace} from "./check-wheel-trace.mjs";

// Synthetic one-pose closure. A deeper pavement hit cannot restore contact.
const poses = [[1, 12.1, 3, 0.2]];
const first = {
  index: 0, pose: poses[0].map(Math.fround), wheelXZ: [1, 4], intactGrounded: true,
  intactRay: {object: "deck", pavement: true, dropFromGpsM: 0},
  ray: {object: "street", pavement: true, dropFromGpsM: 12},
};
const row = {
  closed: true, contacts: [0, 0, 0, 1, 0], firstLoss: {index: 0, grounded: 3, lost: ["FL"]},
  byWheel: [{wheel: "FL", misses: 1, first},
    ...["FR", "RL", "RR"].map(wheel => ({wheel, misses: 0, first: null}))],
};
const check = value => checkWheelTrace(value, poses, "deck");

test("lower pavement, unmapped ground and empty space remain distinct from wheel contact", () => {
  for (const ray of [first.ray, {...first.ray, object: null}, null]) {
    const copy = structuredClone(row);
    copy.byWheel[0].first.ray = ray;
    check(copy);
  }
  check({...row, contacts: [0, 0, 0, 0, 1], firstLoss: null,
    byWheel: row.byWheel.map(({wheel}) => ({wheel, misses: 0, first: null}))});
});

test("reject stale controls, missing or repeated wheels and inconsistent losses", () => {
  for (const change of [
    w => w.pop(), w => w[1].wheel = "FL", w => w[0].misses = 0,
    w => w[0].first = null, w => w[0].first.pose[3] = 0,
    w => w[0].first.ray.object = "deck", w => w[0].first.index = 1,
    w => w[0].first.ray.dropFromGpsM = NaN,
  ]) {
    const copy = structuredClone(row);
    change(copy.byWheel);
    assert.throws(() => check(copy), assert.AssertionError);
  }
  assert.throws(() => check({...row, firstLoss: {...row.firstLoss, lost: ["RL"]}}), assert.AssertionError);
});

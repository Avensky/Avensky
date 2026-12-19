import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_NATIVE_MAP_RANGE, sanitizeNativeMapRange, nextNativeMapRange } from "../src/vehicles/cockpit/brzMapRange.ts";

test("physical NAV key cycles nearby, wide and normal scale", () => {
  assert.equal(DEFAULT_NATIVE_MAP_RANGE, 480);
  assert.equal(nextNativeMapRange(480), 240);
  assert.equal(nextNativeMapRange(240), 960);
  assert.equal(nextNativeMapRange(960), 480);
});
test("old and malformed saved zoom preferences remain safe", () => {
  for (const value of [null, undefined, 0, 360, -1, Infinity, NaN, "240", {}, true])
    assert.equal(sanitizeNativeMapRange(value), 480);
  for (const value of [240, 480, 960])
    assert.equal(sanitizeNativeMapRange(value), value);
});

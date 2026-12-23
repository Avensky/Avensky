import test from "node:test";
import assert from "node:assert/strict";
import { cabinPower, wheelExposure } from "../src/game/preview/fleetLighting.ts";

test("exposure is scoped to the inspected model variant", () => {
  assert.equal(wheelExposure("review-tacoma-baja"), "bright");
  assert.equal(wheelExposure("review-tacoma-trd-pro-2024"), "standard");
  assert.equal(wheelExposure("review-model-3-standard-source"), "dark");
  assert.equal(wheelExposure("review-model-3-realistic-graphics"), "standard");
  assert.equal(wheelExposure("review-supra-jza80-varis"), "standard");
  assert.equal(wheelExposure("review-wrx-sti-spec-c"), "standard");
  assert.equal(wheelExposure("review-camry-stock-car-nascar-2015"), "standard");
});

test("closed and open Wranglers receive different cabin fill", () => {
  assert.equal(cabinPower("unknown"), 1.7);
  assert.ok(cabinPower("review-wrangler-adventure-rubicon") < 1.7);
  assert.ok(cabinPower("review-wrangler-rubicon-4xe-2024") > 1.7);
});

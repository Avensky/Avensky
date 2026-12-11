import assert from "node:assert/strict";
import test from "node:test";
import {checkGardensStops} from "./check-gardens-stops.mjs";

// Synthetic reports exercise the gate without invoking the server.
const fixture = () => ["brz", "sierra"].flatMap(vehicle =>
  [false, true].map(wet => ({
    vehicle, start: [5, 40, 1], clockS: wet ? 120 : 40, wetness: wet ? [0.58, 0.58] : [0, 0],
    ticks: 65, stopM: wet ? 6.3 : 6, endSpeedMps: 0.45, maxLateralM: 0.01, minLoadN: 1500, firstLoss: null,
  }))
);

test("matched supported stops require two complete pairs with distinct weather", () => {
  checkGardensStops(fixture());
  assert.throws(() => checkGardensStops(fixture().slice(1)));
  for (const patch of [{start: [5, 40, 2]}, {wetness: [0, 0]}, {wetness: [0.6, 0.55]},
    {vehicle: "brz"}, {clockS: 40}, {stopM: 5.98}, {stopM: 8}]) {
    const runs = fixture();
    Object.assign(runs[3], patch);
    assert.throws(() => checkGardensStops(runs));
  }
});

test("a plausible distance cannot mask loss, invalid telemetry or an incomplete stop", () => {
  for (const patch of [{ticks: 0}, {endSpeedMps: 0.5}, {stopM: null}, {maxLateralM: NaN},
    {minLoadN: 99}, {firstLoss: {tick: 3, wheel: "FL"}}]) {
    const runs = fixture();
    Object.assign(runs[0], patch);
    assert.throws(() => checkGardensStops(runs));
  }
});

test("pickup ties within a centimetre are inconclusive while the BRZ has a measurable delta", () => {
  const runs = fixture();
  runs[3].stopM = 5.999;
  checkGardensStops(runs);
  runs[1].stopM = 6.001;
  assert.throws(() => checkGardensStops(runs), /BRZ lost/);
  runs[0].stopM = 8.4;
  runs[1].stopM = 8.5;
  assert.throws(() => checkGardensStops(runs));
});

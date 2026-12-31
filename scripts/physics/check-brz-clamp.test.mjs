import test from "node:test";
import assert from "node:assert/strict";
import { analyzeCapture, compareCaptures } from "./check-brz-clamp.mjs";

const columns = ["tick", "station", "x", "z", "speed", "cmd_throttle", "cmd_brake", "body_contact", "guard_reset", "room_clamp"];
for (const wheel of ["FL", "FR", "RL", "RR"]) columns.push(`${wheel}_hit`, `${wheel}_load_N`, `${wheel}_travel`);
function row(tick, speed, clamp = 0) {
  return [tick, 296 + tick / 100, 0, 0, speed, clamp ? 0.67 : 0, 0, 0, 0, clamp, ...[1, 2800, 0.5, 1, 2200, 0.4, 1, 3200, 0.6, 1, 3000, 0.5]];
}
const capture = `${columns.join(",")}\n${row(0, 11.2).join(",")}\n${row(1, 0.01, 1).join(",")}\n`;

test("classifies a supported one-tick clamp with throttle and no brake", () => {
  const result = analyzeCapture(capture, 296.01);
  assert.equal(result.contactContinuity, 4);
  assert.equal(result.resetRows, 0);
  assert.equal(result.clampEvents.length, 1);
  assert.equal(result.clampEvents[0].brake_percent, 0);
  assert(result.clampEvents[0].before_mph > 20);
  assert.equal(result.clampEvents[0].wheels.FL.load_lbf.toFixed(0), "629");
});

test("does not classify braking or a reset as the clamp pattern", () => {
  const braking = capture.replace(",0.67,0,0,0,1,", ",0,0.5,0,0,1,");
  const reset = capture.replace(",0.67,0,0,0,1,", ",0.67,0,0,1,1,");
  assert.equal(analyzeCapture(braking).clampEvents.length, 0);
  assert.equal(analyzeCapture(reset).clampEvents.length, 0);
});

test("compares paired capture lines without requiring private files", () => {
  const other = capture.replace("11.2", "8.0").replace(",1,296.01,0,0,0.01", ",1,296.01,0,0,0.01");
  const result = compareCaptures(capture, other);
  assert.equal(result.comparedRows, 2);
  assert.equal(result.speedDifferences, 1);
  assert.equal(result.positionDifferences, 0);
});

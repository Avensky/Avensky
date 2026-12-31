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

function changeSample(column, value) {
  const lines = capture.trimEnd().split("\n");
  const values = lines[2].split(",");
  values[columns.indexOf(column)] = value;
  lines[2] = values.join(",");
  return lines.join("\n");
}

test("requires a recorded brake, clamp and wheel sample before classification", () => {
  for (const column of ["cmd_brake", "guard_reset", "body_contact", "FL_load_N", "RR_travel"]) {
    for (const blank of ["", "   "]) {
      assert.throws(() => analyzeCapture(changeSample(column, blank)), /missing numeric column/);
    }
  }
  assert.equal(analyzeCapture(changeSample("cmd_brake", "0")).clampEvents.length, 1);
});

test("requires both position channels on both sides of a paired comparison", () => {
  for (const column of ["x", "z"]) {
    const missing = capture.trimEnd().split("\n").map(line =>
      line.split(",").filter((_, i) => i !== columns.indexOf(column)).join(",")
    ).join("\n");
    assert.throws(() => compareCaptures(missing, capture), /missing numeric column/);
    assert.throws(() => compareCaptures(capture, changeSample(column, " ")), /missing numeric column/);
    assert.equal(analyzeCapture(missing).clampEvents.length, 1);
  }
});

test("rejects duplicate telemetry headers so a second brake column cannot mask the first", () => {
  const ambiguous = capture.trimEnd().split("\n").map((line, i) =>
    line + (i === 0 ? ",cmd_brake" : ",0")
  ).join("\n");
  assert.throws(() => analyzeCapture(ambiguous), /duplicate.*header/);
});

test("a wheel hit with zero measured normal load cannot identify a supported clamp", () => {
  assert.equal(analyzeCapture(changeSample("FL_load_N", "0")).clampEvents.length, 0);
});

test("counts contact flags separately from wheels bearing measured load", () => {
  const lines = capture.trimEnd().split("\n");
  const values = lines[2].split(",");
  values[columns.indexOf("FR_load_N")] = "0";
  values[columns.indexOf("RR_load_N")] = "0";
  const result = analyzeCapture([lines[0], lines[1], values.join(",")].join("\n"));
  assert.equal(result.contactContinuity, 4);
  assert.equal(result.loadedSupport.minimumWheels, 2);
  assert.deepEqual(result.loadedSupport.rowsByWheelCount, [0, 0, 1, 0, 1]);
  assert.equal(result.loadedSupport.firstMinimum.tick, 1);
  assert.deepEqual(result.loadedSupport.firstMinimum.supportedWheels, ["FL", "RL"]);
  assert.deepEqual(analyzeCapture(changeSample("FL_hit", "0")).loadedSupport.rowsByWheelCount, [0, 0, 0, 1, 1]);
});

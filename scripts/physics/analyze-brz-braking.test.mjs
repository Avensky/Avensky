import test from "node:test";
import assert from "node:assert/strict";
import { analyzeBraking } from "./analyze-brz-braking.mjs";

const columns = ["tick", "station", "x", "z", "speed", "cmd_brake"];
for (const wheel of ["FL", "FR", "RL", "RR"]) columns.push(wheel + "_hit", wheel + "_load_N");
function row(tick, speed, brake, x) {
  return [tick, tick, x, 0, speed, brake, 1, 2600, 1, 2500, 1, 2700, 1, 2550];
}
const capture = [
  columns.join(","),
  row(0, 13.4112, 0, 0).join(","),
  row(1, 10, 0.5, 0.18).join(","),
  row(2, 5, 0.5, 0.32).join(","),
  row(3, 0.1, 0.5, 0.4).join(","),
  row(4, 0.1, 0, 0.4).join(","),
  row(5, 3, 0, 0.5).join(","),
].join("\n");

test("measures a controlled brake interval and later restart", () => {
  const result = analyzeBraking(capture);
  assert.equal(result.intervals.length, 1);
  const interval = result.intervals[0];
  assert.equal(interval.first_tick, 1);
  assert.equal(interval.last_tick, 3);
  assert.equal(interval.elapsed_seconds, 2 / 60);
  assert(Math.abs(interval.distance_m - 0.22) < 1e-9);
  assert(interval.start_mph > interval.end_mph);
  assert.equal(interval.minimum_loaded_wheels, 4);
  assert.equal(interval.stopped, true);
  assert.equal(interval.restart_tick, 5);
});

test("a moving brake interval cannot report a restart", () => {
  const altered = capture.replace("3,3,0.4,0,0.1,0.5", "3,3,0.4,0,3,0.5");
  const result = analyzeBraking(altered);
  assert.equal(result.intervals.length, 1);
  assert.equal(result.intervals[0].stopped, false);
  assert.equal(result.intervals[0].restart_tick, null);
});

test("rejects missing loads and duplicate headers", () => {
  assert.throws(() => analyzeBraking(capture.replace("FL_load_N", "FL_load_N,FL_load_N")), /duplicate/);
  assert.throws(() => analyzeBraking(capture.replace(",2600,", ",,")), /missing numeric column/);
});

test("measures the sampled horizontal path around a corner", () => {
  const samples = [row(1, 4, 1, 0), row(2, 3, 1, 3), row(3, 2, 1, 3)];
  samples[2][3] = 4;
  const csv = [columns, ...samples].map(r => r.join(",")).join("\n");
  const [interval] = analyzeBraking(csv).intervals;
  assert.equal(interval.distance_m, 7);
  assert.equal(interval.distance_source, "sampled_xz_path");
  assert.throws(() => analyzeBraking(csv.replace("3,3,3,4,", "3,3,3,,")), /paired numeric/);
});

test("labels station-only distance and counts travel through a reversal", () => {
  const samples = [row(1, 3, 1, 0), row(2, 2, 1, 0), row(3, 1, 1, 0)];
  samples[2][1] = 1;
  const csv = [columns, ...samples].map(r => r.filter((_, i) => i !== 2 && i !== 3).join(",")).join("\n");
  const [interval] = analyzeBraking(csv).intervals;
  assert.equal(interval.distance_source, "guide_station_path");
  assert.equal(interval.distance_m, 2);
});

test("a fresh brake application ends the preceding restart search", () => {
  const samples = [row(1, 0, 1, 0), row(2, 0, 0, 0), row(3, 0, 1, 0), row(4, 3, 0, 1)];
  const csv = [columns, ...samples].map(r => r.join(",")).join("\n");
  assert.deepEqual(analyzeBraking(csv).intervals.map(interval => interval.restart_tick), [null, 4]);
});

import assert from "node:assert/strict";
import test from "node:test";
import { caysDriveGuide, verifyCaysDrive } from "../build-cays-drive-audit.mjs";

const success = "test result: ok. 1 passed; 0 failed; 0 ignored; 0 measured;";
const sampleCount = 1021;
const summary = (lane, supported, state) => `Cays lane=cays-nb-${lane} samples=${sampleCount} four_wheel=${supported} reviewed_rejected=${sampleCount-supported} unreviewed=0 drive=${state}`;
const log = (...rows) => [ ...rows, success ].join("\n");

test("native search guides cover both distinct surveyed lanes in northbound order", () => {
  const inner = caysDriveGuide("inner").sections[0].guide;
  const outer = caysDriveGuide("outer").sections[0].guide;
  assert.equal(inner.length, 205);
  assert.equal(outer.length, inner.length);
  for (const [i, point] of inner.entries()) {
    assert.ok(point.every(Number.isFinite) && outer[i].every(Number.isFinite));
    assert.equal(point[2], outer[i][2]);
    assert.ok(outer[i][0] - point[0] > 3 && outer[i][0] - point[0] < 4.5);
    if (i) assert.ok(point[2] < inner[i-1][2]);
  }
  assert.throws(() => caysDriveGuide("average"));
});

test("both physical holds and a completed drive require matching whole-lane counts", () => {
  for (const lane of ["inner", "outer"]) {
    const held = summary(lane, 0, "held");
    const passed = summary(lane, sampleCount, "passed");
    assert.equal(verifyCaysDrive(lane, log("private log data", held)), held);
    assert.equal(verifyCaysDrive(lane, log(passed)), passed);
    for (const invalid of [
      log(summary(lane, sampleCount, "held")), log(summary(lane, 2, "passed")),
      log(summary(lane, sampleCount, "failed")), log(held.replace("samples=1021", "samples=1020")),
      log(held.replace("unreviewed=0", "unreviewed=3")), log(held, held), log(held + " extra"), log(held, success), log(), held,
      log(summary(lane === "inner" ? "outer" : "inner", 0, "held")),
    ]) assert.throws(() => verifyCaysDrive(lane, invalid));
  }
});

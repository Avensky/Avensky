import assert from "node:assert/strict";
import test from "node:test";
import { portToe, tieInBudget } from "../scripts/ysidro-exit-profile.mjs";

test("unchanged lower or upper pavement needs sufficient horizontal run", () => {
  for (const [start,end] of [[16,14],[14,16]]) {
    const short=tieInBudget(start,end,8,.1);
    assert.equal(short.requiredMeanGrade,.25);
    assert.equal(short.minRunM,20);
    assert.equal(short.missingRunM,12);
    assert.equal(tieInBudget(start,end,20,.1).missingRunM,0);
  }
});

test("coincident pavement elevations need no grade change; missing faces cannot pass", () => {
  assert.equal(tieInBudget(16,16,1,.115).requiredMeanGrade,0);
  for(const args of [[16,undefined,1,.115],[16,15,0,.115],[16,15,1,0]]) {
    assert.throws(()=>tieInBudget(...args));
  }
});

test("a port tie must match the outgoing grade at the center and both edges", () => {
  const a = {x:8,z:2}, b = {x:8,z:4};
  const sample = surface => portToe(surface,a,b,0.115);
  const descending = sample((x,z) => -0.1*z);
  assert.ok(descending.withinBudget);
  assert.ok(descending.grades.every(g => Math.abs(g+0.1) < 1e-10));
  for (const slope of [-0.12, 0.12]) {
    assert.equal(sample((x,z) => x < 7 ? slope*z : 0).withinBudget,false);
  }
  const gap = sample((x,z) => x > 9 && z > 2 ? undefined : 0);
  assert.ok(gap.grades.includes(null));
  assert.equal(gap.withinBudget,false);
});

import assert from "node:assert/strict";
import test from "node:test";
import { tieInBudget } from "../scripts/ysidro-exit-profile.mjs";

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

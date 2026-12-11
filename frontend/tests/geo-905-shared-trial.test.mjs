import assert from "node:assert/strict";
import test from "node:test";
import { binationalRoads } from "../src/worldBuilder/roads/binationalRoads.ts";
import { sharedTrial } from "../scripts/905-shared-trial.mjs";

test("synthetic shared SR 905 support keeps both lane directions and all eight generated turns", () => {
  const built = binationalRoads();
  const surfaces = built.objects.filter(o=>o.terrain?.traffic && o.id.includes("905"));
  const before = structuredClone(surfaces);
  const {ramp,other,runs,turns} = sharedTrial(built);
  assert.deepEqual(surfaces,before);
  assert.equal(runs.length,2);
  assert.ok((runs[0].to.x-runs[0].from.x)*(runs[1].to.x-runs[1].from.x)<0);
  const approaches = ["bi-i5-0-1","bi-i5-1-0","bi-sr905-0",other];
  assert.deepEqual(turns.map(t=>t.ids.join(">")).sort(),
    approaches.flatMap(id=>[id+">"+ramp,ramp+">"+id]).sort());
  for (const {ids,installed,shared} of [...runs,...turns]) {
    assert.deepEqual(installed.owners,ids);
    assert.deepEqual(shared.owners,[...new Set(ids.map(id=>id===ramp ? other : id))]);
    // No approach may borrow the removed connector as backup support.
    if (ids[0]!=="bi-sr905-0") assert.deepEqual(shared.gaps,[]);
    if (ids[1]!=="bi-sr905-0") assert.deepEqual(shared.steps,[]);
    assert.ok(shared.gapM<=.925 && shared.maxStepM<=.0182);
    assert.ok(shared.gapM<=installed.gapM+1e-6);
    assert.ok(shared.maxStepM<=installed.maxStepM+1e-6);
  }
});

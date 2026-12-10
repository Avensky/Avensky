import assert from "node:assert/strict";
import test from "node:test";
import { compareClosure } from "./fixtures/viaductClosure.mjs";

test("westbound turn retains full open support and closure gaps cannot grow", async t => {
  const {open,closed,removed}=await compareClosure();
  assert.ok(open.ringLanes>0 && open.usesTurn);
  assert.equal(closed.ringLanes,0);
  assert.deepEqual(open.tracks.map(r=>r.offset),[-1.15,0,1.15]);
  for (const track of open.tracks) {
    assert.ok(track.samples>0);
    assert.equal(track.misses,0,JSON.stringify(track.firstMiss));
  }
  // A future fix may route around the absent supporting road.
  if (!closed.usesTurn) {
    t.diagnostic("The unsupported turn is no longer selected after closure");
    return;
  }
  assert.deepEqual(closed.tracks.map(r=>r.offset),[-1.15,0,1.15]);
  for (const [i,track] of closed.tracks.entries()) {
    assert.ok(track.samples>0);
    assert.ok(!Object.hasOwn(track.owners,removed));
    const accounted=Object.values(track.owners).reduce((a,b)=>a+b,0)+(track.edgeRecoveries??0)+track.misses;
    assert.equal(accounted,track.samples);
    assert.ok(track.misses<=[4,8,12][i],JSON.stringify(track));
    if (track.misses) t.diagnostic("Known closure gap at "+track.offset+" m: "+JSON.stringify(track));
  }
});

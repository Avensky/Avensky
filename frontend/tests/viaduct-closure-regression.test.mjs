import assert from "node:assert/strict";
import test from "node:test";
import { compareClosure } from "./fixtures/viaductClosure.mjs";
import { scanJunctions } from "./fixtures/viaductJunctions.mjs";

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

test("third-exit closures preserve open coverage and expose no new unsupported turns", async t => {
  const {openSamples,results}=await scanJunctions();
  assert.ok(openSamples>90000);
  const limits=new Map([
    ["ring-0",[1,183]],["ring-1",[4,555]],["ring-4",[12,446]],["ring-7",[12,139]]
  ]);
  assert.equal(new Set(results.map(r=>r.removed)).size,10);
  assert.equal(results.reduce((n,r)=>n+r.candidates,0),216);
  for (const row of results) {
    const [turns,misses]=limits.get(row.removed.replace(/^inner-viaduct-/,""))??[0,0];
    assert.ok(row.candidates>0 && row.samples>0);
    assert.ok(row.affected.length<=turns && row.misses<=misses,JSON.stringify(row));
    assert.equal(row.misses,row.affected.flatMap(m=>m.misses).reduce((a,b)=>a+b,0));
    if (row.misses) t.diagnostic(row.removed+" removed: "+row.affected.length+" affected turns, "+row.misses+" misses");
  }
});

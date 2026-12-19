import assert from "node:assert/strict";
import test from "node:test";
import { compareClosure, probeTurn } from "./fixtures/viaductClosure.mjs";
import { scanJunctions, simultaneousGaps } from "./fixtures/viaductJunctions.mjs";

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
    // Turns, misses, longest individual run and longest simultaneous run in metres.
    ["ring-0",[1,183,6.417,0]],["ring-1",[4,555,4.019,3.095]],
    ["ring-4",[12,446,1.442,1.049]],["ring-7",[12,139,.399,.295]]
  ]);
  assert.equal(new Set(results.map(r=>r.removed)).size,10);
  assert.equal(results.reduce((n,r)=>n+r.candidates,0),216);
  for (const row of results) {
    const [turns,misses,longest,combined]=limits.get(row.removed.replace(/^inner-viaduct-/,""))??[0,0,0,0];
    assert.ok(row.candidates>0 && row.samples>0);
    assert.ok(row.affected.length<=turns && row.misses<=misses,JSON.stringify(row));
    assert.equal(row.misses,row.affected.flatMap(m=>m.misses).reduce((a,b)=>a+b,0));
    for (const movement of row.affected) {
      for (const [i,offset] of [-1.15,0,1.15].entries()) {
        const runs=movement.gaps.filter(g=>g.offset===offset);
        assert.equal(runs.reduce((n,g)=>n+g.samples,0),movement.misses[i]);
      }
      for (const gap of movement.gaps) {
        assert.ok(gap.lengthM>0 && gap.lengthM<=longest,JSON.stringify(gap));
        assert.ok(gap.lengthM<=gap.samples*.05+1e-8);
      }
      for (const span of movement.simultaneous)
        assert.ok(span.lengthM>0 && span.lengthM<=combined,JSON.stringify(movement));
    }
    if (row.misses) t.diagnostic(row.removed+" removed: "+row.affected.length+" affected turns, "+row.misses+" misses");
  }
});

// Synthetic ray outcomes. The first two segments straddle one gap. The
// third has a valid strip between two misses and ends inside the last gap.
test("gap lengths follow station across vertices and split at supported samples", () => {
  const points=[0,.08,.16,.28].map(x=>({x,y:2,z:0}));
  const hit={normal:{y:1},toi:.7,collider:{parent:()=>({userData:{id:"deck"}})}};
  const physics={castRayAndGetNormal:({origin:{x,z}}) =>
    z>0 || x<.04 || (x>.16 && x<.24) ? hit : null};
  const [left,center,right]=probeTurn(physics,points);
  for (const track of [left,center]) {
    assert.equal(track.misses,4);
    assert.equal(track.gaps.length,2);
    assert.deepEqual(track.gaps.map(g=>g.samples),[3,1]);
    const [first,last]=track.gaps;
    assert.ok(Math.abs(first.startM-.04)<1e-8);
    assert.ok(Math.abs(first.endM-.16)<1e-8);
    assert.ok(Math.abs(last.endM-.28)<1e-8);
    assert.ok(Math.abs(first.lengthM-.12)<1e-8);
  }
  assert.deepEqual(right.gaps,[]);
});

test("simultaneous support losses require overlap on every track", () => {
  const track=(...ranges)=>({gaps:ranges.map(([startM,endM])=>({startM,endM}))});
  const a=track([0,2],[3,7]), b=track([1,4],[5,9]), c=track([2,8]);
  assert.deepEqual(simultaneousGaps([a,b,c]),[
    {startM:3,endM:4,lengthM:1},{startM:5,endM:7,lengthM:2}
  ]);
  assert.deepEqual(simultaneousGaps([a,b,track()]),[]);
});

import assert from "node:assert/strict";
import test from "node:test";
import { footprint, gardensFootprint, summarize } from "./fixtures/gardensFootprint.mjs";

test("axle spacing rotates with GPS yaw and uses the full track width",()=>{
  const pose={x:1,y:9,z:4,yaw:0};
  assert.deepEqual(footprint(pose,6,2).map(p=>[p.x,p.y,p.z]),
    [[0,9,7],[2,9,7],[0,9,1],[2,9,1]]);
  const east=footprint({...pose,yaw:Math.PI/2},6,2);
  for (const [i,[x,z]] of [[4,5],[4,3],[-2,5],[-2,3]].entries()) {
    assert.ok(Math.hypot(east[i].x-x,east[i].z-z)<1e-8);
  }
  assert.throws(()=>footprint(pose,-1,2),/Invalid/);
});

test("a single supported corner splits runs and cell widths determine distance",()=>{
  const samples=[0,0,1,0,4].map((count,i)=>({
    pose:{stationM:i+.5,cellM:1},owners:Array.from({length:4},(_,j)=>j<count?"deck":null),
  }));
  samples[0].pose={stationM:.75,cellM:.5};
  const {counts,gaps}=summarize(samples);
  assert.deepEqual(counts,[3,1,0,0,1]);
  assert.deepEqual(gaps.map(g=>[g.startM,g.lengthM]),[[.5,1.5],[3,1]]);
});

test("matched Gardens turns retain intact support and bound closure losses",async()=>{
  const {sha256,trials}=await gardensFootprint();
  assert.equal(sha256,"0674d0f34114d3777361a21dead12a10d71b5bbd3f83a84a36680d30a6fed277");
  assert.equal(trials.length,8);
  for (const [wheelbase,track,partial] of [[2.6,1.7,422],[6,2.3,527]]) {
    const rows=trials.filter(t=>t.wheelbaseM===wheelbase && t.trackM===track);
    assert.equal(new Set(rows.map(t=>JSON.stringify([t.start,t.end]))).size,4);
    let losses=0, missing=0;
    for (const row of rows) {
      const {counts,gaps}=row.closed;
      assert.ok(row.open.counts[4]>=300);
      assert.deepEqual(row.open.counts.slice(0,4),[0,0,0,0]);
      assert.equal(counts.reduce((a,b)=>a+b,0),row.open.counts[4]);
      assert.equal(row.allLostFromRemoved,counts[0]);
      assert.equal(gaps.reduce((n,g)=>n+g.samples,0),counts[0]);
      for (const gap of gaps) assert.ok(gap.lengthM<=.528,JSON.stringify(gap));
      missing+=counts[0];
      losses+=row.open.counts[4]-counts[4];
    }
    assert.ok(losses<=partial,JSON.stringify({wheelbase,losses}));
    assert.ok(missing<=(wheelbase===2.6 ? 11 : 0));
  }
});

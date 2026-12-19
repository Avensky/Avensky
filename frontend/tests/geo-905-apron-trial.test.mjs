import assert from "node:assert/strict";
import test from "node:test";
import { binationalRoads } from "../src/worldBuilder/roads/binationalRoads.ts";
import { apronTrial, continuousApron, flatApron, supportedProjections } from "../scripts/905-apron-trial.mjs";
import { vertices } from "../scripts/905-terminal-trial.mjs";

const built=binationalRoads();
const south="bi-i5-0-1", north="bi-i5-1-0", west="bi-sr905-west-0", ramp="bi-i5-905-ramp-0";
const input=[south,north,west].map(id=>built.objects.find(o=>o.id===id));

test("synthetic apron retains the outer edges and rejects a stacked or reversed approach",()=>{
  const [s,n,w]=input;
  const result=flatApron(s,n,w,.52).map(vertices);
  const edge=(a,b)=>a.forEach((p,j)=>p.forEach((v,i)=>assert.ok(Math.abs(v-b[j][i])<1e-6)));
  edge(result[0].slice(-2),result[1].slice(0,2));
  edge(result[0].slice(0,2),vertices(s).slice(0,2));
  edge(result[1].slice(-2),vertices(n).slice(-2));
  edge(result[2].slice(0,2),vertices(w).slice(0,2));
  edge(result[2].slice(-2),vertices(w).slice(-2));
  const stacked=structuredClone(n);
  stacked.position[1]+=5;
  assert.throws(()=>flatApron(s,stacked,w,.52),/landing/);
  const reversed=structuredClone(n);
  reversed.terrain.points.splice(0,2,...n.terrain.points.slice(0,2).reverse());
  assert.throws(()=>flatApron(s,reversed,w,.52),/headings/);
});

test("four full turns and both through lanes require continuous support across the entire overlap",async()=>{
  const before=structuredClone(built.objects);
  const {trials}=await apronTrial(built);
  assert.deepEqual(built.objects,before);
  for (const keepWest of [true,false]) {
    const [baseline,short,long]=trials.filter(t=>t.keepWest===keepWest);
    assert.equal(continuousApron(baseline),false);
    const turns=baseline.movements.filter(m=>m.roads.includes(ramp));
    assert.equal(turns.length,4);
    assert.ok(turns.every(m=>m.join.steps.length===1 && !m.join.projected.clearance));
    const reverse=baseline.movements.find(m=>m.roads.join()===[north,south].join());
    assert.equal(reverse.join,null);
    assert.equal(reverse.rapier.center.missing,4);
    assert.equal(reverse.rapier.missing,6);
    assert.equal(reverse.tracks.gaps.length,2);
    // At half length the east-aligned corner misses the plane despite clean tracks.
    assert.equal(continuousApron(short),keepWest);
    assert.ok(short.movements.every(m=>!m.tracks.steps.length && !m.join.steps.length));
    assert.equal(continuousApron(long),true);
    assert.equal(supportedProjections(baseline),false);
    assert.equal(supportedProjections(short),keepWest);
    assert.equal(supportedProjections(long),true);
    const shared=long.projections.filter(p=>p.owners.length===1);
    assert.deepEqual(shared.map(p=>p.roads),[[west,ramp],[ramp,west]]);
    assert.ok(shared.every(p=>p.owners[0]===west && p.headingChangeDeg>179));
    for (const p of long.projections) {
      assert.equal(p.rapier.center.maxErrorM,0);
      assert.ok(p.rapier.maxErrorM<(p.owners.length===1 ? .034 : .008));
      assert.ok(p.clearance[0].marginM>.082 && p.clearance[1].marginM>.238);
    }
    const mismatch=structuredClone(long);
    mismatch.projections[0].rapier.center.maxErrorM=.001;
    assert.equal(supportedProjections(mismatch),false);
    assert.deepEqual(long.movements.map(m=>m.roads),baseline.movements.map(m=>m.roads));
    assert.equal(long.movements.reduce((n,m)=>n+m.rapier.probes,0),9906);
    for (const m of long.movements) {
      assert.deepEqual(m.owners,m.roads.map(id=>id===ramp ? west : id));
      const [car,truck]=m.join.projected.clearance;
      assert.ok(car.marginM>.096 && truck.marginM>.292);
      assert.ok(Math.abs(m.join.projected.worstGrade)<.04);
      if (m.roads.includes(ramp)) assert.ok(m.rapier.maxErrorM>.5);
    }
  }
});

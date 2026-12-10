import assert from "node:assert/strict";
import test from "node:test";
import { binationalRoads } from "../src/worldBuilder/roads/binationalRoads.ts";
import { sharedTrial } from "../scripts/905-shared-trial.mjs";
import { matchTerminal, terminalTrial } from "../scripts/905-terminal-trial.mjs";

const built = binationalRoads();
const roads = built.objects.filter(o=>o.terrain?.traffic && o.id.includes("905"));
const w = roads.find(o=>o.id==="bi-sr905-west-0");
const e = roads.find(o=>o.id==="bi-sr905-0");

test("synthetic common terminal preserves the eight-turn comparison and includes both through directions", async () => {
  const before = structuredClone(roads);
  const prior = sharedTrial(built);
  const {trials,west,east,ramp} = await terminalTrial(built);
  assert.deepEqual(roads,before);
  const [baseline] = trials;
  assert.equal(baseline.name,"shared");
  for (const {ids,from,to,shared} of [...prior.runs,...prior.turns]) {
    const row = baseline.movements.find(m=>m.ids.join()===ids.join() && m.from.x===from.x && m.from.z===from.z);
    assert.deepEqual(row.to,to);
    assert.deepEqual(row.owners,shared.owners);
    assert.deepEqual(row.gaps,shared.gaps);
    assert.deepEqual(row.steps,shared.steps);
  }
  const through = baseline.movements.filter(m=>m.kind==="through");
  assert.deepEqual(through.map(m=>m.ids),[[west,east],[east,west]]);
  for (const side of ["west","east"]) {
    const trial = mode => trials.find(t=>t.name==="keep-"+side+"-"+mode);
    const exact = trial("exact"), packed = trial("packed"), anchored = trial("anchored");
    assert.ok(anchored.seamM<=packed.seamM && anchored.farM<=packed.farM);
    assert.ok(anchored.bytesDelta<=50);
    for (const t of [exact,anchored]) {
      assert.ok(t.seamM<1e-6 && t.farM<1e-6 && t.commonM2<.00001);
      assert.deepEqual(t.movements.map(m=>m.ids),baseline.movements.map(m=>m.ids));
      assert.equal(t.movements.reduce((n,m)=>n+m.rapier.probes,0),1926);
      for (const m of t.movements) {
        assert.ok(!m.owners.includes(ramp));
        assert.deepEqual(m.gaps,[]);
        assert.deepEqual(m.steps,[]);
        assert.equal(m.rapier.missing,0);
        assert.equal(m.rapier.maxCoverM,0);
        assert.ok(m.rapier.maxErrorM<=(side==="west" ? .264 : .281));
      }
    }
  }
});

test("terminal matching refuses a different level, reversed row, incompatible width or disabled pavement", () => {
  for (const [change,pattern] of [
    [item=>item.position[1]+=4,/stacked/],
    [item=>item.terrain.points.splice(0,2,...item.terrain.points.slice(0,2).reverse()),/orientation/],
    [item=>{item.terrain.points[0][0]-=.001; item.terrain.points[1][0]+=.001;},/width/],
    [item=>item.solid=false,/pavement/],
  ]) {
    const copy = structuredClone(e);
    change(copy);
    assert.throws(()=>matchTerminal(w,copy,true,"anchored"),pattern);
  }
});

import assert from "node:assert/strict";
import test from "node:test";
import { binationalRoads } from "../src/worldBuilder/roads/binationalRoads.ts";
import { buildDrivingMap } from "../src/navigation/lanes/drivingLanes.ts";
import { apronTrial, supportedProjection } from "../scripts/905-apron-trial.mjs";
import { localRoutes } from "../scripts/905-directed-trial.mjs";
import { exitPlan, exitTrial } from "../scripts/905-exit-trial.mjs";

const north="bi-i5-1-0", west="bi-sr905-west-0", ramp="bi-i5-905-ramp-0";
const exit="synthetic-tocayo-exit";
const built=binationalRoads(), map=buildDrivingMap(built.objects);
const {trials}=await apronTrial(built);
const alternatives=trials.filter(t=>t.fraction===.52);

test("a synthetic southbound exit ends locally without restoring the westbound reversal",()=>{
  assert.equal(alternatives.length,2);
  const before=structuredClone(map);
  for (const trial of alternatives) for (const setback of [0,8]) {
    const plan=exitPlan(map,trial,4,setback);
    assert.deepEqual(plan.owners,[north,west]);
    for (const blocked of [null,exit,ramp,west,north]) {
      const closed=new Set(blocked ? [blocked] : []);
      const control=localRoutes(map,trial,closed);
      const rows=plan.routes(closed);
      assert.equal(rows.length,4);
      for (const row of rows) {
        assert.equal(row.fromExit,null);
        const open=row.road===north && (!blocked || blocked===ramp);
        assert.deepEqual(row.toExit,open ? [north,exit] : null);
        assert.equal(row.through.length,3);
        for (const {to,path} of row.through) {
          assert.deepEqual(path,control.find(r=>r.from===row.road && r.to===to).filtered);
          if (row.road===north && to===west) assert.equal(path,null);
        }
      }
    }
  }
  assert.deepEqual(map,before);
});

test("stale levels, unsupported aprons and invalid exit dimensions fail before routing",()=>{
  const trial=alternatives[0], raised=structuredClone(map);
  for (const lane of raised.lanes) if (lane.road===west) lane.end.y+=5;
  assert.throws(()=>exitPlan(raised,trial,4),/GPS plan or level/);
  assert.throws(()=>exitPlan(map,trials[0],4),/static support/);
  for (const value of [NaN,Infinity,-1,1000]) {
    assert.throws(()=>exitPlan(map,trial,value),/reach/);
    assert.throws(()=>exitPlan(map,trial,4,value),/setback/);
  }
  assert.throws(()=>exitPlan(map,trial,2),/reach/);
});

test("both terminal alignments support the exit tracks but diverge placement changes curvature",async()=>{
  const before=structuredClone(built.objects);
  const report=await exitTrial(built);
  assert.equal(report.basis,"synthetic_exit_only");
  assert.deepEqual(built.objects,before);
  for (const {candidates} of report.alternatives) {
    assert.equal(candidates.length,12);
    for (const c of candidates) {
      assert.ok(supportedProjection(c));
      assert.deepEqual(c.owners,[north,west]);
      assert.ok(c.rapier.center.probes>500);
      assert.equal(c.rapier.probes,c.rapier.center.probes*2);
      assert.ok(c.maxGrade<.006);
      assert.deepEqual(c.clearance.map(p=>p.wheelbaseM),[2.6,6]);
    }
    const at=s=>candidates.find(c=>c.reachM===4 && c.setbackM===s);
    assert.ok(at(0).peakTurnDeg>29 && at(0).minSampleRadiusM<2.3);
    assert.ok(at(8).peakTurnDeg<11 && at(8).minSampleRadiusM>7.6);
    assert.ok(at(12).minSampleRadiusM<at(8).minSampleRadiusM);
  }
});

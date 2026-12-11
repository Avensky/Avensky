import assert from "node:assert/strict";
import test from "node:test";
import RAPIER from "@dimforge/rapier3d-compat";
import { makeWorld } from "./fixtures/threeCityCollisionWorld.mjs";
import { clearSharedFit, clearFittedEdges, fitOpening, medianOpening, railTrial } from "../scripts/905-rail-trial.mjs";

const run={key:"test",start:[5,2,9],end:[5,2,-1],widthM:.4};
const review=(fromM,toM)=>({runs:[{key:run.key,lengthM:10,widthM:.4,exclude:{fromM,toM}}]});

test("a reversed synthetic rail leaves one continuous opening with both flat caps flush",async()=>{
  await RAPIER.init();
  const {fromM,toM,panels,caps}=fitOpening(run,[review(5,7),review(2,4)]);
  assert.deepEqual([fromM,toM],[2,7]);
  const world=makeWorld({objects:[...panels,...caps]});
  try {
    const at=m=>world.castRay(new RAPIER.Ray({x:5,y:4,z:9-m},{x:0,y:-1,z:0}),3,true)
      ?.collider.parent().userData.piece;
    for (const m of [1.54,7.46]) assert.equal(at(m),"highway-guardrail");
    for (const m of [1.56,1.99,7.01,7.44]) assert.equal(at(m),"rail-cap");
    for (const m of [2.01,4.5,6.99]) assert.equal(at(m),undefined);
  } finally { world.free(); }
});

test("missing evidence and remnants too short to fit a cap fail closed",()=>{
  for (const rows of [[],[{runs:[]}],[review(3,2)],[review(.7,4)],[review(2,9.3)],
    [review(3,4),review(NaN,5)]]) assert.throws(()=>fitOpening(run,rows),/rail/);
});

test("each synthetic exit cuts both untrimmed runs and clears the fitted panels and caps",async()=>{
  const {alternatives}=await railTrial();
  assert.deepEqual(alternatives.map(a=>a.keepWest).sort(),[false,true]);
  for (const {edges,eased,shared} of alternatives) {
    assert.ok(clearSharedFit(shared));
    assert.equal(shared.radiusM,8);
    for (const {profile,roads} of shared.turns) {
      const {worst,rapier,duplicateControl,clearance,wheelPaths}=profile;
      assert.ok(rapier.center.probes>1000 && rapier.center.maxErrorM<=.0001);
      assert.equal(rapier.maxCoverM,0);
      assert.equal(duplicateControl.worstCover.id,roads[1]);
      assert.ok(duplicateControl.coveredBy[roads[1]]>0);
      assert.ok(Math.abs(worst.grade)<.04);
      assert.equal(Math.sign(worst.grade),roads[0]==="bi-sr905-0" ? -1 : 1);
      assert.ok(clearance[0].marginM>.096 && clearance[1].marginM>.291);
      assert.deepEqual(wheelPaths.map(w=>[w.wheelbaseM,w.trackM]),[[2.6,1.7],[6,2.3]]);
      assert.ok(wheelPaths.every(p=>p.wheels.every(w=>w.intervals>2000)));
    }
    const [north,south]=shared.turns.slice(1);
    for (const [turn,exit] of [[north,"bi-i5-1-0"],[south,"bi-i5-0-1"]]) {
      assert.deepEqual(turn.roads,["bi-sr905-0","bi-i5-905-ramp-0",exit]);
      assert.deepEqual(turn.owners,["bi-sr905-0","bi-sr905-west-0",exit]);
      assert.deepEqual(turn.cars.map(c=>c.id),["brz","sierra"]);
      assert.ok(turn.cars.every(c=>c.peakSteerDeg<28 && c.corners.length===4));
    }
    const [newEdge,oldEdge,opposite,widened]=shared.rails;
    assert.deepEqual(shared.rails.map(r=>r.caps),[1,1,2,2]);
    assert.equal(newEdge.before,null);
    assert.equal(newEdge.fromM,0);
    assert.ok(newEdge.toM>2.47 && newEdge.toM<2.48);
    for (const r of [oldEdge,opposite]) assert.deepEqual(r.before,{fromM:r.fromM,toM:r.toM});
    assert.equal(widened.key,"bi-sr905-west-0-edge-1");
    assert.equal(widened.fromM,widened.before.fromM);
    const extra=widened.toM-widened.before.toM;
    assert.ok(extra>.15 && extra<.16);
    assert.equal(shared.medians[0].fromM,0);
    assert.ok(shared.medians[0].toM<4.59 && shared.medians[1].toM<33.54);
    for (const r of shared.rails) {
      assert.equal(r.probes.filter(p=>p.roads).length,16);
      for (const turn of shared.turns) {
        const probes=r.probes.filter(p=>p.roads?.join()===turn.roads.join());
        assert.deepEqual(probes.map(p=>p.id),["brz","sierra"]);
        assert.ok(probes.every(p=>p.peakSteerDeg<28));
      }
    }
    for (const breakFit of [
      s=>s.rails[0].probes[0].hits++,
      s=>s.rails[1].probes.splice(0,1,s.rails[1].probes[1]),
      s=>s.rails[2].toM--,
      s=>s.turns[2].cars[0].supported=false,
      s=>s.medians.pop(),
      s=>s.turns[1].profile.wheelPaths[0].wheels[1].gaps.push({}),
      s=>s.turns[0].profile.rapier.maxCoverM=.1,
      s=>s.turns[2].profile.worst.grade=-.2,
      s=>s.turns[1].profile.clearance[0].marginM=-.01,
    ]) {
      const copy=structuredClone(shared);
      breakFit(copy);
      assert.equal(clearSharedFit(copy),false);
    }

    assert.deepEqual(eased.map(c=>c.radiusM),[5,6,8]);
    assert.deepEqual(eased.map(clearFittedEdges),[false,true,true]);
    for (const {radiusM,cars,owners,opposite,edges:original} of eased) {
      assert.deepEqual(owners,["bi-i5-0-1","bi-sr905-west-0","bi-sr905-0"]);
      assert.deepEqual(cars.map(c=>c.withinLock),[true,radiusM!==5]);
      assert.ok(cars.every(c=>c.supported && c.corners.length===4));
      assert.deepEqual(original.map(e=>e.key),edges.map(e=>e.key));
      assert.equal(opposite.key,"bi-sr905-west-0-edge-0");
      assert.ok(opposite.intact.every(p=>p.hits>0 && p.firstPanel));
      assert.equal(opposite.caps,2);
      assert.equal(opposite.probes.length,20);
      assert.ok(opposite.probes.every(p=>!p.hits && p.samples>0));
      assert.deepEqual(opposite.probes.slice(-2),opposite.intact.map(p=>({...p,hits:0,firstPanel:null})));
    }
    const blocked=structuredClone(eased[1]);
    blocked.opposite.probes[0].hits++;
    assert.equal(clearFittedEdges(blocked),false);
    assert.deepEqual(edges.map(e=>e.key),["bi-i5-1-0-edge-1","bi-sr905-west-0-edge-1"]);
    for (const {key,panels,caps,intact,trimmed,local,combined} of edges) {
      assert.ok(panels>2);
      assert.equal(caps,2);
      assert.deepEqual(intact.map(p=>[p.id,p.setbackM]),[["brz",8],["sierra",8],["brz",12],["sierra",12]]);
      assert.ok(intact.every(p=>p.hits>0 && p.firstPanel && p.samples>4000));
      assert.deepEqual(trimmed,intact.map(p=>({...p,hits:0,firstPanel:null})));

      const i5=key.startsWith("bi-i5");
      assert.equal(local.length,16);
      assert.equal(new Set(local.map(p=>[p.id,...p.roads].join())).size,16);
      const through=local.filter(p=>p.roads.length===2);
      assert.equal(through.length,8);
      assert.ok(through.every(p=>p.withinLock));
      assert.equal(through.filter(p=>p.hits>0).length,i5 ? 2 : 4);
      assert.equal(local.filter(p=>!p.withinLock).length,5);
      for (const {roads} of local.filter(p=>p.roads.length===3)) {
        assert.equal(roads[1],"bi-i5-905-ramp-0");
        assert.ok(!roads.includes("bi-sr905-west-0"));
      }
      if (i5) {
        assert.equal(combined.fromM,0);
        assert.equal(combined.caps,1);
      } else {
        assert.ok(combined.toM>25 && combined.toM<26);
        assert.equal(combined.caps,2);
      }
      assert.deepEqual(combined.probes,[...trimmed,...local].map(p=>({...p,hits:0,firstPanel:null})));
    }
  }
});

test("an occupied start leaves only the downstream cap and panel run",()=>{
  const {caps,panels}=fitOpening(run,[review(4,6),review(0,2)]);
  assert.equal(caps.length,1);
  assert.equal(caps[0].id,"test-out-cap");
  assert.ok(panels.length && panels.every(p=>p.id.includes("test-out")));
  assert.throws(()=>fitOpening(run,[review(0,10)]),/remnant/);
});

test("median openings retain the full two-tier divider only outside the swept interval",async()=>{
  await RAPIER.init();
  const pieces=medianOpening(run,2,7);
  assert.deepEqual(pieces.map(p=>p.id),["barrier-foot-test-in","barrier-top-test-in",
    "barrier-foot-test-out","barrier-top-test-out"]);
  const world=makeWorld({objects:pieces});
  try {
    const top=(station,side)=>world.castRay(new RAPIER.Ray({x:5+side,y:4,z:9-station},{x:0,y:-1,z:0}),3,true);
    for (const station of [1.99,7.01]) {
      assert.ok(Math.abs(top(station,0).toi-1.11)<.001);
      assert.ok(Math.abs(top(station,.38).toi-1.71)<.001);
      assert.equal(top(station,.45),null);
    }
    for (const station of [2.01,4.5,6.99]) assert.equal(top(station,0),null);
  } finally {world.free();}
  assert.equal(medianOpening(run,0,3).length,2);
  assert.equal(medianOpening(run,0,10).length,0);
  assert.throws(()=>medianOpening(run,7,2),/interval/);
});

import assert from "node:assert/strict";
import test from "node:test";
import RAPIER from "@dimforge/rapier3d-compat";
import { makeWorld } from "./fixtures/threeCityCollisionWorld.mjs";
import { clearFittedEdges, fitOpening, railTrial } from "../scripts/905-rail-trial.mjs";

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
  for (const {edges,eased} of alternatives) {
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

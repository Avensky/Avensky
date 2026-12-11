import assert from "node:assert/strict";
import test from "node:test";
import RAPIER from "@dimforge/rapier3d-compat";
import { makeWorld } from "./fixtures/threeCityCollisionWorld.mjs";
import { fitOpening, railTrial } from "../scripts/905-rail-trial.mjs";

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
  for (const {edges} of alternatives) {
    assert.deepEqual(edges.map(e=>e.key),["bi-i5-1-0-edge-1","bi-sr905-west-0-edge-1"]);
    for (const {panels,caps,intact,trimmed} of edges) {
      assert.ok(panels>2);
      assert.equal(caps,2);
      assert.deepEqual(intact.map(p=>[p.id,p.setbackM]),[["brz",8],["sierra",8],["brz",12],["sierra",12]]);
      assert.ok(intact.every(p=>p.hits>0 && p.firstPanel && p.samples>4000));
      assert.deepEqual(trimmed,intact.map(p=>({...p,hits:0,firstPanel:null})));
    }
  }
});

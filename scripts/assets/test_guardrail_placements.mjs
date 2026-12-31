import assert from "node:assert/strict";
import test from "node:test";
import { auditGuardrails, guardrailPlacements } from "./guardrail_placements.mjs";
import { railObjects } from "../../frontend/src/worldBuilder/fences/railRuns.ts";
import { measuredPiece } from "../../frontend/src/worldBuilder/generation/transport.ts";
import { addPiece, emptyLayout } from "../../frontend/src/worldBuilder/document/layoutDocument.ts";

const bridge=()=>measuredPiece("bridge","wb-bridgeset-bridge03",[0,0,0]);

test("saved rail counts include legacy Summit replacements exactly once",()=>{
  const rows=auditGuardrails();
  assert.equal(rows.length,20);
  assert.equal(rows.filter(r=>r.covered).length,14);
  assert.equal(rows.find(r=>r.map==="summit_crossing").covered,920);
  assert.equal(rows.reduce((n,r)=>n+r.covered,0),14764);
  for (const row of rows) {
    assert.deepEqual(row.issues,[]);
    assert.deepEqual(row.overrides,[]);
    assert.equal(row.legacy,0);
    assert.equal(row.maxCornerErrorM,0);
    assert.equal(row.covered,row.cost.panels);
    assert.equal(row.covered,row.cost.collisionBoxes);
    assert.equal(row.cost.matrixBytes,row.covered*64);
  }
});

test("object and wall masks explain visual-only placements, hiding removes the run",()=>{
  const piece=bridge();
  const {covered}=guardrailPlacements([piece]);
  assert.ok(covered>0);
  for (const reason of ["object-disabled","walls-disabled","hidden"]) {
    piece.solid=reason!=="object-disabled";
    piece.model.collision.walls=reason!=="walls-disabled";
    piece.model.visible.walls=reason!=="hidden";
    const before=structuredClone(piece);
    const row=guardrailPlacements([piece]);
    assert.deepEqual(row.overrides,[{parent:"bridge",reason,panels:covered}]);
    assert.equal(row.visualOnly,reason==="hidden" ? 0 : covered);
    assert.equal(row.hidden,reason==="hidden" ? covered : 0);
    assert.deepEqual(row.issues,[]);
    assert.deepEqual(piece,before);
  }
});

test("a missing fitted panel cannot be offset by a surplus or a duplicate",()=>{
  const piece=bridge();
  const panels=railObjects([piece]);
  const first=panels.find(o=>o.id.startsWith("@"));
  assert.throws(()=>guardrailPlacements([piece],[...panels,first]),/Duplicate/);
  const id=first.id;
  first.id="@bridge:99999";
  const {issues}=guardrailPlacements([piece],panels);
  assert.deepEqual(issues,[{parent:"bridge",id,kind:"missing-panel"},
    {parent:"bridge",id:first.id,kind:"unexpected-panel"}]);
});

test("a disabled or collapsed bend section fails even with six other boxes",()=>{
  const bend=addPiece(emptyLayout("coastal_district"),"rail-bend-a",[0,0,0]).objects[0];
  assert.equal(guardrailPlacements([bend]).covered,1);
  for (const damage of [part=>part.solid=false,part=>part.size[0]=0]) {
    const copy=structuredClone(bend);
    damage(copy.parts[3]);
    const report=guardrailPlacements([copy]);
    assert.equal(report.covered,0);
    assert.equal(report.visualOnly,0);
    assert.equal(report.issues[0].kind,"lost-coverage");
    assert.equal(report.issues[0].minimum,7);
  }
});

test("saved masks cannot excuse stale collision or visible output",()=>{
  const piece=bridge();
  const stale=railObjects([piece]);
  piece.model.collision.walls=false;
  assert.equal(guardrailPlacements([piece],stale).issues[0].kind,"unexpected-collision");
  piece.model.visible.walls=false;
  assert.equal(guardrailPlacements([piece],stale).issues[0].kind,"unexpected-visible");
  piece.model.source_sha256="stale";
  assert.throws(()=>guardrailPlacements([piece]),/revision/);
});

test("a rotated resized bend accepts reordered parts but flags one displaced box",()=>{
  const bend=addPiece(emptyLayout("coastal_district"),"rail-bend-a",[30,4,-72]).objects[0];
  bend.yaw=37;
  bend.size[0]=6;
  bend.parts.reverse();
  assert.equal(guardrailPlacements([bend]).maxCornerErrorM,0);
  bend.parts.find(p=>p.solid!==false).position[0]+=.01;
  const result=guardrailPlacements([bend]);
  assert.equal(result.issues[0].kind,"box-mismatch");
  assert.ok(Math.abs(result.maxCornerErrorM-.06)<1e-9);
});

test("stale fitted panel rise and world translation cannot hide behind matching IDs",()=>{
  const piece=bridge();
  const panels=railObjects([piece]);
  const first=panels.find(o=>o.id.startsWith("@"));
  first.position[2]+=.03;
  first.parts[0].rise=(first.parts[0].rise ?? 0)+.08/first.size[1];
  const result=guardrailPlacements([piece],panels);
  assert.equal(result.issues.length,1);
  assert.equal(result.issues[0].id,first.id);
  assert.ok(Math.abs(result.maxCornerErrorM-.05)<1e-9);
});

test("unfitted legacy excavation boxes remain explicit in the report",()=>{
  const rail=addPiece(emptyLayout("coastal_district"),"highway-guardrail",[0,0,0]).objects[0];
  rail.destruction={...rail.destruction,enabled:false};
  rail.parts=rail.parts.slice(0,1);
  rail.size=[.4,1,10];
  const result=guardrailPlacements([rail]);
  assert.equal(result.legacy,1);
  assert.equal(result.covered,1);
  assert.deepEqual(result.issues,[]);
});

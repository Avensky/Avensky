import test from "node:test";
import assert from "node:assert/strict";
import {railChord} from "../../frontend/src/worldBuilder/generation/roadEdges.ts";
import {measuredPiece} from "../../frontend/src/worldBuilder/generation/transport.ts";
import {railObjects} from "../../frontend/src/worldBuilder/fences/railRuns.ts";
import {savedLayouts} from "./authored_tunnels.mjs";
import {railJoints} from "./guardrail_joints.mjs";

const ramp=()=>railChord("grade",[3,8,10],[6,10,6]);

test("a rotated grade distinguishes a shortened collider from a displaced panel",()=>{
  const source=[ramp()],panels=railObjects(source);
  assert.equal(panels.length,2);
  assert.deepEqual(railJoints(source,panels).issues,[]);
  panels[1].parts[0].size[0]=.96;
  const [issue]=railJoints(source,panels).issues;
  assert.ok(issue.endOffsetM<1e-9);
  assert.ok(Math.abs(issue.separationM-.05)<1e-9);
  panels[1].parts[0].size[0]=1;
  panels[1].position[1]+=.03;
  const [overlap]=railJoints(source,panels).issues;
  assert.ok(Math.abs(overlap.endOffsetM-.03)<1e-9);
  assert.ok(overlap.separationM<1e-9);
});

test("independent profiles and disconnected placements preserve intentional openings",()=>{
  const bridge=measuredPiece("bridge","wb-bridgeset-bridge03",[0,0,0]);
  const objects=[bridge,ramp(),railChord("other",[-100,0,0],[-105,0,0])];
  const row=railJoints(objects,railObjects(objects).reverse());
  assert.equal(row.runs,5);
  assert.equal(row.joints,198);
  assert.equal(row.solid,198);
  assert.deepEqual(row.issues,[]);
  bridge.model.collision.walls=false;
  const visible=railJoints(objects);
  assert.equal(visible.solid,2);
  assert.equal(visible.joints,198);
  bridge.model.visible.walls=false;
  assert.equal(railJoints(objects).joints,2);
});

test("damaged panel identity, masks and zero-depth boxes cannot pass as continuous",()=>{
  const source=[ramp()],panels=railObjects(source);
  assert.throws(()=>railJoints(source,panels.slice(1)),/Missing/);
  assert.throws(()=>railJoints(source,[...panels,panels[1]]),/Duplicate/);
  panels[0].solid=false;
  assert.throws(()=>railJoints(source,panels),/mask/);
  panels[0].solid=true;
  panels[0].parts[0].size[2]=0;
  assert.throws(()=>railJoints(source,panels),/beam/);
});

test("saved layouts partition fitted rail IDs into source runs before comparison",()=>{
  const rows=savedLayouts().map(m=>railJoints(m.authored_layout.objects));
  assert.equal(rows.length,20);
  assert.equal(rows.reduce((n,r)=>n+r.runs,0),1627);
  assert.equal(rows.reduce((n,r)=>n+r.joints,0),7060);
  for (const row of rows) {
    assert.equal(row.solid,row.joints);
    assert.deepEqual(row.issues,[]);
  }
});

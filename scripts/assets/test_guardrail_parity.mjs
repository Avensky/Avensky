import assert from "node:assert/strict";
import test from "node:test";
import {railChord} from "../../frontend/src/worldBuilder/generation/roadEdges.ts";
import {railObjects} from "../../frontend/src/worldBuilder/fences/railRuns.ts";
import {corners} from "./guardrail_placements.mjs";
import {collisionReport,compareMasks,editorMasks,parityReport,railCases} from "./guardrail_parity.mjs";

test("equal totals cannot hide missing, extra, disabled or changed rail masks",()=>{
  const rows=["a","b","c","d"].map(id=>[id,"rail-bend-a",true,7]);
  assert.deepEqual(compareMasks(rows,rows.toReversed()),{rows:4,active:4,issues:[]});
  const altered=structuredClone(rows);
  altered[0][0]="extra";
  altered[1][1]="rail-bend-b";
  altered[2][2]=false;
  altered[3][3]--;
  const issues=compareMasks(rows,altered).issues;
  assert.deepEqual(issues.map(i=>i.id),["a","b","c","d","extra"]);
  assert.equal(issues[0].server,null);
  assert.equal(issues[4].editor,null);
  assert.throws(()=>compareMasks(rows,[...rows,rows[0]]),/Duplicate/);
  assert.throws(()=>compareMasks(rows,[["a","rail-bend-a",1,7]]),/Malformed/);
});

test("embedded Summit shoulders suppress only the matching bridge's outer runs",()=>{
  const cases=railCases();
  const masks=name=>editorMasks(cases.find(c=>c.name===name).layout.objects);
  const fitted=rows=>rows.filter(([id])=>id.startsWith("@"));
  const own=masks("prefixed"), foreign=masks("foreign-prefix");
  assert.equal(fitted(own).length,65);
  assert.equal(fitted(foreign).length,199);
  assert.equal(own.filter(([id])=>id.startsWith("land-12-river-rail-")).length,134);
  assert.ok(own.every(r=>r[2] && r[3]===1));
  for (const name of ["visual-only","disabled"]) {
    const rows=masks(name);
    assert.equal(rows.length,199);
    assert.ok(rows.every(r=>!r[2]));
  }
  assert.deepEqual(masks("hidden"),[]);
});

test("server retains deactivated compact parents alongside the editor's active panels",()=>{
  const {layout}=railCases().find(c=>c.name==="summit_crossing");
  const rows=editorMasks(layout.objects);
  assert.equal(rows.filter(r=>r[2]).length,920);
  const parents=rows.filter(r=>!r[2]);
  assert.equal(parents.length,134);
  for (const [id] of parents) assert.ok(rows.some(r=>r[0]==="@"+id+":0" && r[2]));
});

test("a synthetic pass cannot replace missing saved output or count a non-box as coverage",()=>{
  const rail={id:"downtown",piece:"downtown-metal-barrier",solid:true,
    parts:[{shape:"box"},{shape:"box",solid:false},{shape:"wedge"}]};
  const saved={name:"test-map",layout:{objects:[rail]}};
  const mask=editorMasks([rail]);
  assert.deepEqual(mask,[["downtown","downtown-metal-barrier",true,1]]);
  assert.throws(()=>parityReport([saved],[]),/Incomplete/);
  assert.throws(()=>parityReport([{...saved,synthetic:true}],[mask]),/No active/);
  for (const malformed of [null,{},[null],[[2,"rail",true,1]],[["a",1,true,1]]])
    assert.throws(()=>parityReport([saved],[malformed]),/Malformed/);
  const mismatch=parityReport([saved],[[]]);
  assert.equal(mismatch[0].issues[0].id,"downtown");
});

test("a rotated graded beam checks every installed vertex and rejects stale or extra hulls",()=>{
  const rail={id:"beam",piece:"downtown-metal-barrier",solid:true,position:[10,2,7],yaw:90,
    size:[4,2,1],parts:[{shape:"box",position:[0,.5,0],size:[1,.5,.4],rise:.25}]};
  const cases=[{name:"fixture",layout:{objects:[rail]}}];
  const masks=editorMasks([rail]);
  const check=boxes=>collisionReport(cases,[[masks,[boxes]]])[0];
  const points=[];
  for (const end of [-1,1]) for (const y of [2.5,3.5]) for (const x of [9.8,10.2])
    points.push([x,y+.25*end,7-2*end]);
  const good=check([points.toReversed()]);
  assert.equal(good.checkedBoxes,1);
  assert.ok(good.maxCornerErrorM<1e-10);
  assert.deepEqual(good.issues,[]);
  const shifted=points.map(([x,y,z])=>[x+.06,y,z]);
  assert.ok(Math.abs(check([shifted]).issues[0].errorM-.06)<1e-9);
  const duplicate=structuredClone(points);
  duplicate[0]=duplicate[1];
  assert.equal(check([duplicate]).issues.length,1);
  for (const boxes of [[],[points,points]]) assert.equal(check(boxes).issues[0].installedBoxes,boxes.length);
  assert.throws(()=>check([points.slice(1)]),/eight finite/);
  assert.throws(()=>collisionReport(cases,[[masks,[]]]),/Incomplete/);
});

test("two submillimetre panel shifts can open a failing installed joint",()=>{
  const source=[
    railChord("west",[0,2,0],[5,2,0]),
    railChord("east",[10,3,4],[15,4,4]),
  ];
  const panels=railObjects(source);
  const masks=editorMasks(source).toReversed();
  const offsets=new Map([["@west:0",-.00075],["@west:1",.00075]]);
  const boxes=masks.map(([id,,solid])=>{
    if(!solid) return [];
    const panel=panels.find(o=>o.id===id);
    const shift=offsets.get(id)??0;
    return [corners(panel,panel.parts[0]).toReversed().map(([x,y,z])=>[x+shift,y,z])];
  });
  const [row]=collisionReport([{name:"joint fixture",layout:{objects:source}}],[[masks,boxes]]);
  assert.ok(row.maxCornerErrorM<row.toleranceM);
  assert.equal(row.installedJoints,2);
  assert.ok(Math.abs(row.maxJointSeparationM-.0015)<1e-9);
  assert.equal(row.issues.length,1);
  assert.deepEqual(row.worstJoint,{before:"@west:0",after:"@west:1"});
  assert.deepEqual(row.issues[0],{...row.worstJoint,separationM:row.maxJointSeparationM});

  boxes[masks.findIndex(([id])=>id==="@west:1")]=[];
  const [missing]=collisionReport([{name:"missing beam",layout:{objects:source}}],[[masks,boxes]]);
  assert.equal(missing.installedJoints,1);
  assert.deepEqual(missing.issues,[{id:"@west:1",expectedBoxes:1,installedBoxes:0}]);
});

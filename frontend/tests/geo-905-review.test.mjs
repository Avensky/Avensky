import test from "node:test";
import assert from "node:assert/strict";
import RAPIER from "@dimforge/rapier3d-compat";
import { terrainPatch } from "../src/worldBuilder/document/terrainGrid.ts";
import { makeWorld } from "./fixtures/threeCityCollisionWorld.mjs";
import { reviewRampRun } from "../scripts/ramp-end-seam.mjs";
import { approachGrades, directionTrial, probeStep, review905, screenTracks } from "../scripts/review-905.mjs";

test("generated I-5 and SR 905 comparison covers both directions and all current GPS turns", async () => {
  const {grades, tracks, traffic, movements}=await review905();
  const ramp=grades.find(g=>g.id==="i5-905-ramp");
  assert.equal(ramp.lengthM,64.5434);
  assert.deepEqual(traffic,["two-way"]);
  assert.deepEqual(tracks.map(t=>t.exits.slice().sort()).sort(),[
    ["bi-i5-0-1","bi-i5-1-0"],["bi-sr905-0","bi-sr905-west-0"]
  ]);
  assert.ok(tracks.every(t=>t.probes>400 && t.missing===0 && t.maxErrorM<.001));
  assert.equal(movements.length,8);
  assert.equal(new Set(movements.map(m=>m.from+">"+m.to)).size,8);
  // Bound known defects without requiring future pavement fixes to retain them.
  const total=key=>movements.reduce((sum,m)=>sum+m[key],0);
  assert.ok(total("probes")>=826);
  assert.ok(total("missing")<=14 && total("unsupported")<=5);
  for (const [rows,limit,maxRise] of [[tracks,816,.105],[movements,536,.1705]]) {
    let covered=0;
    for (const row of rows) {
      assert.ok(row.maxCoverM<=maxRise);
      for (const [id,count] of Object.entries(row.coveredBy)) {
        assert.equal(id,"bi-sr905-west-0");
        assert.ok(count>0 && count<=row.probes-row.missing);
        covered+=count;
      }
    }
    assert.ok(covered<=limit);
  }
  const gaps=movements.flatMap(m=>m.continuous.gaps);
  assert.ok(gaps.reduce((sum,g)=>sum+g.lengthM,0)<=2.958);
  for (const m of movements) {
    assert.ok(m.continuous.intervals>0);
    assert.ok(m.continuous.maxStepM<=.091 && m.continuous.maxOverlapM<=.192);
    for (const step of m.continuous.steps) {
      for (const side of ["before","after"]) {
        assert.ok([m.from,m.to].includes(step[side].id));
        assert.equal(step.rapier[side]?.id,step[side].id);
      }
      assert.ok(Math.abs(step.rapier.deltaM-step.riseM)<.001);
    }
    assert.equal(m.missing,m.unsupported+Object.values(m.otherSupport).reduce((a,b)=>a+b,0));
    assert.ok(m.maxOverlapM<=.192 && m.maxErrorM<=.151);
  }
  const east=grades.find(g=>g.id==="sr905");
  assert.ok(east.steep.length<=2 && east.maxPercent<=10.65);
});

test("stationing measures signed grade changes and applies the shared road class limit",()=>{
  const points=[[0,0,0],[30,5,40],[30,0,90]];
  const review=approachGrades({id:"sr905",points});
  assert.deepEqual(review.steep,[
    {fromM:0,toM:50,percent:10},{fromM:50,toM:100,percent:-10}
  ]);
  assert.equal(review.maxChangePoints,20);
  assert.deepEqual(approachGrades({id:"i5-905-ramp",points}).steep,[]);
  assert.throws(()=>approachGrades({id:"sr905",points:[[0,0,0],[0,1,0]]}),/Invalid grade/);
});

test("synthetic crossing pavement cannot conceal a gap in either participating ribbon",async()=>{
  await RAPIER.init();
  const slab=(id,y)=>terrainPatch(id,id,[[[0,y,2],[0,y,-2]],[[10,y,2],[10,y,-2]]],"#474c4d");
  const world=makeWorld({objects:[slab("crossing",0),slab("raised",.2),slab("below",-4)]});
  const points=[{x:1,y:0,z:0},{x:9,y:0,z:0}];
  try {
    const wrong=screenTracks(world,points,["below"]);
    assert.equal(wrong.probes,66);
    assert.equal(wrong.missing,66);
    assert.deepEqual(wrong.otherSupport,{raised:66});
    const covered=screenTracks(world,points,["crossing"]);
    assert.equal(covered.missing,0);
    assert.deepEqual(covered.otherSupport,{});
    assert.deepEqual(covered.coveredBy,{raised:66});
    assert.equal(covered.maxCoverM,.2);
    assert.equal(covered.worstCover.id,"raised");
    const onTop=screenTracks(world,points,["raised"]);
    assert.deepEqual(onTop.coveredBy,{});
    assert.deepEqual(wrong.coveredBy,{});
    const both=screenTracks(world,points,["crossing","raised"]);
    assert.deepEqual(both.coveredBy,{});
    assert.equal(both.maxCoverM,0);
    assert.equal(both.missing,0);
    assert.equal(both.maxOverlapM,.2);
    assert.equal(both.maxErrorM,.2);
    const outside=screenTracks(world,points.map(p=>({...p,z:10})),["crossing"]);
    assert.equal(outside.unsupported,66);
  } finally {
    world.free();
  }
});

test("synthetic one-way trials remove reverse entries and preserve the connector collider",async()=>{
  for (const reverse of [false,true]) {
    const trial=await directionTrial(reverse);
    const inlet=reverse ? "bi-sr905-" : "bi-i5-";
    const outlet=reverse ? "bi-i5-" : "bi-sr905-";
    assert.equal(trial.basis,"synthetic_direction_only");
    assert.equal(trial.tracks.length,1);
    assert.equal(trial.tracks[0].missing,0);
    assert.equal(trial.movements.length,4);
    assert.equal(trial.movements.filter(m=>m.to==="bi-i5-905-ramp-0" && m.from.startsWith(inlet)).length,2);
    assert.equal(trial.movements.filter(m=>m.from==="bi-i5-905-ramp-0" && m.to.startsWith(outlet)).length,2);
    assert.ok(trial.movements.reduce((n,m)=>n+m.missing,0)<=(reverse ? 2 : 0));
  }
});

test("continuous offset tracks find a short overlap missed by both quarter-metre ray sets",async()=>{
  await RAPIER.init();
  const slab=(id,a,b,y,z)=>terrainPatch(id,id,
    [[[a,y,2],[a,y,-2]],[[b,z,2],[b,z,-2]]],"#474c4d","terrain-grid","firm");
  const lower=slab("lower",0,1.12,0,0);
  const upper=slab("upper",1.08,2,.04,.132);
  const points=[{x:.25,y:0,z:0},{x:1.75,y:.107,z:0}];
  const world=makeWorld({objects:[lower,upper]});
  try {
    const trace=screenTracks(world,points,["lower","upper"]);
    assert.equal(trace.missing,0);
    assert.equal(trace.maxOverlapM,0);
  } finally { world.free(); }
  for (const path of [points,points.toReversed()]) {
    const {tracks}=reviewRampRun([lower,upper],path);
    assert.deepEqual(tracks.gaps,[]);
    assert.ok(Math.abs(tracks.maxOverlapM-.044)<1e-6);
    assert.ok(Math.abs(tracks.maxStepM-.04)<1e-6);
  }
});

test("one-sided step survives a chord split but is never inferred across an air gap",()=>{
  const slab=(id,a,b,y)=>terrainPatch(id,id,
    [[[a,y,2],[a,y,-2]],[[b,y,2],[b,y,-2]]],"#474c4d","terrain-grid","firm");
  const path=[0,1,2].map(x=>({x,y:0,z:0}));
  for (const gap of [0,.01]) {
    const owners=[slab("first",0,1,0),slab("second",1+gap,2,.08)];
    const {tracks}=reviewRampRun(owners,path);
    assert.equal(tracks.maxOverlapM,0);
    assert.equal(tracks.gaps.length,gap ? 2 : 0);
    assert.equal(tracks.steps.length,gap ? 0 : 2);
    assert.ok(Math.abs(tracks.maxStepM-(gap ? 0 : .08))<1e-6);
  }
});

test("offset seam witnesses distinguish a signed owner step from a covering road",async()=>{
  await RAPIER.init();
  const slab=(id,a,b,y)=>terrainPatch(id,id,
    [[[a,y,2],[a,y,-2]],[[b,y,2],[b,y,-2]]],"#474c4d","terrain-grid","firm");
  const owners=[slab("entry",0,1,0),slab("exit",1,1.006,.08)];
  const points=[{x:.5,y:0,z:0},{x:1.006,y:.08,z:0}];
  const world=makeWorld({objects:[...owners,slab("crossing",0,2,.2)]});
  try {
    for (const reverse of [false,true]) {
      const run=reviewRampRun(owners,reverse ? points.toReversed() : points);
      assert.deepEqual(run.tracks.steps.map(s=>s.lateral),[-.85,.85]);
      for (const step of run.tracks.steps) {
        assert.ok(Math.abs(step.x-1)<1e-6);
        assert.ok(Math.abs(step.riseM-(reverse ? -.08 : .08))<1e-6);
        const hit=probeStep(world,run.colliderIds,step);
        assert.equal(hit.before.id,reverse ? "exit" : "entry");
        assert.equal(hit.after.id,reverse ? "entry" : "exit");
        assert.ok(Math.abs(hit.deltaM-step.riseM)<1e-5);
        for (const side of [hit.before,hit.after]) {
          assert.equal(side.overlying.id,"crossing");
          assert.ok(Math.abs(side.overlying.y-.2)<1e-5);
        }
        assert.equal(probeStep(world,["entry"],step).deltaM,null);
      }
    }
  } finally { world.free(); }
});

import test from "node:test";
import assert from "node:assert/strict";
import RAPIER from "@dimforge/rapier3d-compat";
import { terrainPatch } from "../src/worldBuilder/document/terrainGrid.ts";
import { makeWorld } from "./fixtures/threeCityCollisionWorld.mjs";
import { approachGrades, directionTrial, review905, screenTracks } from "../scripts/review-905.mjs";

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
  for (const m of movements) {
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
    const both=screenTracks(world,points,["crossing","raised"]);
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

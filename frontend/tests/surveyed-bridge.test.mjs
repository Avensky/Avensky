import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {buildSurveyedBridge,gradedGuide} from "../build-surveyed-bridge.mjs";
import {corridorPavement} from "../src/worldBuilder/roads/streetCorridor.ts";
import survey from "../src/worldBuilder/roads/coronadoTrace.json" with {type:"json"};

const trace=survey.bridge;
const sha=createHash("sha256").update(JSON.stringify(trace)).digest("hex");
const length=trace.slice(1).reduce((m,p,i)=>m+Math.hypot(p[0]-trace[i][0],p[1]-trace[i][1]),0);
function syntheticPack() {
  return {schemaVersion:1,horizontalCrs:"EPSG:6340",verticalCrs:"EPSG:5703",geoid:"GEOID18",profiles:{
    westbound:{direction:"westbound",traceSha256:sha,trace,gradeKeys:[[0,20],[1000,60],[Number(length.toFixed(3)),14]]}}};
}

test("measure station distances along bends and retain both the ground plan and grade breaks",()=>{
  const trace=[[0,0],[3,0],[3,4]],keys=[[0,3],[5,8],[7,7]];
  const a=gradedGuide(trace,keys,-2);
  assert.deepEqual(a.stationsM,[0,3,5,7]);
  assert.deepEqual(a.guide,[[0,1,0],[3,4,0],[3,6,2],[3,5,4]]);
  const reversed=gradedGuide(trace.toReversed(),[[0,7],[2,8],[7,3]],-2);
  assert.deepEqual(reversed.guide,a.guide.toReversed());
  const zero=gradedGuide(trace,keys,0);
  assert.ok(zero.guide.every((p,i)=>p[1]-a.guide[i][1]===2));
  for(const invalid of [null,undefined,NaN,Infinity]) assert.throws(()=>gradedGuide(trace,keys,invalid),/offset/);
  for (const broken of [[[1,3],[7,7]],[[0,3],[5,8],[4,8],[7,7]],[[0,3],[3.001,8],[7,7]],[[0,3],[5,8]]]) {
    assert.throws(()=>gradedGuide(trace,broken,-2));
  }
  assert.throws(()=>gradedGuide([[0,0],[0,0],[3,4]],keys,-2),/spacing/);
});

test("the registered westbound survey feeds the normal connected pavement generator",()=>{
  const pack=syntheticPack();
  const output=buildSurveyedBridge(pack,"westbound",-2);
  assert.equal(output.lengthM,length);
  assert.equal(output.approach,"westbound");
  const section=output.sections[0];
  assert.equal(section.reverse,true);
  assert.deepEqual(section.guide[0],[trace[0][0],18,trace[0][1]]);
  assert.deepEqual(section.guide.at(-1),[trace.at(-1)[0],12,trace.at(-1)[1]]);
  assert.ok(section.stationsM.every((s,i)=>!i||s>section.stationsM[i-1]));
  const pieces=[...corridorPavement(output)];
  assert.ok(pieces.length && pieces.every(p=>p.built.objects.some(o=>o.solid)));
  assert.ok(pieces.every(p=>p.built.lanes.length===5));
});

test("reject stale and reversed geometry, a reused opposite carriageway and a foreign vertical datum",()=>{
  const pack=syntheticPack(),west=pack.profiles.westbound;
  pack.profiles.eastbound={...west,direction:"eastbound"};
  assert.throws(()=>buildSurveyedBridge(pack,"eastbound",-2),/does not match/);
  assert.throws(()=>buildSurveyedBridge(pack,"southbound",-2),/westbound or eastbound/);
  pack.profiles.westbound={...west,trace:trace.toReversed()};
  assert.throws(()=>buildSurveyedBridge(pack,"westbound",-2),/does not match/);
  pack.profiles.westbound={...west,traceSha256:"wrong"};
  assert.throws(()=>buildSurveyedBridge(pack,"westbound",-2),/does not match/);
  assert.throws(()=>buildSurveyedBridge({...pack,verticalCrs:"MSL"},"westbound",-2),/datum/);
});

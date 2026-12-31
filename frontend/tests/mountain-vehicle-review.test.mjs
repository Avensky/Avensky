import assert from "node:assert/strict";
import test from "node:test";
import {reviewRankedTracks} from "../src/worldBuilder/generation/mountain/vehicleReview.ts";

const car={id:"low-car",wheelbaseM:2.6,trackWidthM:1.6,clearanceM:.10};
const truck={id:"truck",wheelbaseM:6,trackWidthM:2,clearanceM:.30};
const option=(id,path)=>({id,cost:{profile:{path,banks:path.map(()=>0)}}});
const ranked=[option("short",[[0,0,0],[5,0,0]]),option("long",[[0,0,0],[10,0,0]])];
const blocked=[{id:"gap",blocked:"linear",row:1}];
// Contract doubles isolate selection. The study runner uses the real #542 solvers.
const review={pathProfile:()=>({maxGrade:.1}),crestIntrusion:(path,base)=>
  path.at(-1)[0]<base ? null : {intrusionM:0,stationM:0}};

test("a missing truck axle span prevents selection despite both car tracks passing",()=>{
  const result=reviewRankedTracks({ranked,blocked},[car,truck],.16,review);
  assert.equal(result.selected,"long");
  assert.deepEqual(result.blocked,blocked);
  const [low,heavy]=result.profiles[0].vehicles;
  assert.equal(low.passes,true);
  assert.deepEqual(heavy.tracks.map(t=>t.marginM),[null,null]);
});

test("one track at zero clearance or over the grade limit blocks the route",()=>{
  for (const solver of [
    {...review,crestIntrusion:path=>({intrusionM:path[0][2]>0?.1:0,stationM:0})},
    {...review,pathProfile:path=>({maxGrade:path[0][2]>0?.161:.16})},
  ]) {
    const result=reviewRankedTracks({ranked,blocked},[car],.16,solver);
    assert.equal(result.selected,null);
    assert.deepEqual(result.profiles[0].vehicles[0].tracks.map(t=>t.passes),[true,false]);
  }
});

test("a folded track blocks only its candidate and malformed evidence raises an error",()=>{
  const options=[option("elbow",[[0,0,0],[.7,0,0],[.7,0,.7]]),ranked[1]];
  const result=reviewRankedTracks({ranked:options,blocked},[car],.16,review);
  assert.match(result.profiles[0].vehicles[0].geometry,/Folded/);
  assert.equal(result.selected,"long");
  for (const probes of [[],[car,car],[{...truck,wheelbaseM:NaN}]])
    assert.throws(()=>reviewRankedTracks({ranked,blocked},probes,.16,review),/probes/);
  assert.throws(()=>reviewRankedTracks({ranked,blocked},[car],.16,
    {...review,pathProfile:()=>({maxGrade:NaN})}),/evidence/);
  assert.throws(()=>reviewRankedTracks({ranked,blocked},[car],.16,
    {...review,crestIntrusion:()=>{throw Error("solver failure");}}),/solver failure/);
});

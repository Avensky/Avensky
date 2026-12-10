import assert from "node:assert/strict";
import test from "node:test";
import {terrainPatch} from "../src/worldBuilder/document/terrainGrid.ts";
import {terrainReader} from "../src/worldBuilder/generation/mountain/corridor.ts";
import {taperedTieIns} from "../src/worldBuilder/generation/mountain/taperedTieIns.ts";
import {studyTieIns} from "../src/worldBuilder/generation/mountain/widerTieIns.ts";
import {widerSculptTiles} from "../src/worldBuilder/generation/mountain/sculptPreview.ts";
import {wheelTracks} from "../src/worldBuilder/generation/mountain/tracks.ts";

const flat={path:[[0,0,0],[10,0,0]],banks:[0,0]};
const limits={negativeM:2,positiveM:5};
const ground=[terrainPatch("bank","Synthetic Highland",[-9,-3,3,9].map(z=>
  [0,5,10].map(x=>[x,z>0 ? .2+.02*x : 0,z])),"#888888")];
const survey={halfWidthM:3,shoulderM:2,maxStepM:1,maxSlope:.14,read:terrainReader(ground)};
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+" != "+b);

test("synthetic Highland taper reduces grade changes at the cost of additional cut",()=>{
  const before=structuredClone(ground);
  const base=studyTieIns(flat,survey,limits);
  const study=taperedTieIns(flat,survey,limits,.1);
  assert.deepEqual(study.baseline,base.baseline);
  assert.equal(study.alternative.reservations.runs.length,0);
  for (const [i,row] of study.alternative.strip.sections.entries()) {
    const original=base.alternative.strip.sections[i];
    assert.deepEqual(row.pavement,original.pavement);
    assert.deepEqual(row.shoulders[0],original.shoulders[0]);
    const widened=row.shoulders[1];
    near(widened.readings.at(-1).offsetM,Math.min(5,4.1+i*.1));
    assert.deepEqual(widened.readings.slice(0,original.shoulders[1].readings.length),original.shoulders[1].readings);
  }
  const prior=widerSculptTiles(base,ground,6);
  const after=widerSculptTiles(study,ground,6);
  assert.equal(after.kind,"tiles");
  assert.equal(after.tiles.length,2);
  assert.ok(after.seams[0].gapM<1e-5);
  near(prior.slopes[1].gradeChange.magnitude,.0990975);
  near(after.slopes[1].gradeChange.magnitude,.01127404);
  near(after.slopes[1].crossfallChange.magnitude,.05967998);
  near(after.earthwork.cutM3-prior.earthwork.cutM3,1.206875);
  assert.deepEqual(ground,before);
});

test("the rate bound follows distance on both sides of an isolated widening",()=>{
  const profile={path:[[0,0,0],[2.5,0,0],[5,0,0]],banks:[0,0,0]};
  const read=(x,z)=>({kind:"terrain",y:z<0 && x===2.5 ? .4 : 0});
  for (const rate of [0,.2]) {
    const result=taperedTieIns(profile,{...survey,read},{negativeM:5,positiveM:2},rate);
    for (const {stationM,shoulders} of result.alternative.strip.sections) {
      near(shoulders[0].readings.at(-1).offsetM,5-rate*Math.abs(2.5-stationM));
      near(shoulders[1].readings.at(-1).offsetM,2);
    }
  }
});

test("an unobserved or mismatched taper extension cannot silently replace a wall",()=>{
  const extend=ground=>taperedTieIns(flat,{...survey,datum:"fixture",
    read:(x,z)=>x===0 && z>7 ? ground : survey.read(x,z)},limits,.1);
  assert.equal(extend({kind:"unsurveyed"}).reason,"unsurveyed");
  assert.throws(()=>extend({kind:"measured",source:"synthetic",datum:"other",y:0}),/datum/);
  const blocked=taperedTieIns(flat,survey,{...limits,positiveM:4},.1);
  assert.equal(blocked.reason,"wall-review");
  assert.equal(blocked.alternative,null);
  for (const rate of [-.1,Infinity,NaN]) assert.throws(()=>taperedTieIns(flat,survey,limits,rate),/rate/);
});

for (const [name,width] of [["low car",1.6],["truck",2]]) {
  test(name+" tracks stay on the banked synthetic Soledad pavement after tapering",()=>{
    const profile={path:[[0,8,0],[10,7.2,0]],banks:[5,5]};
    const patch=terrainPatch("slope","Synthetic Soledad",[-10,-3,3,10].map(z=>
      [0,10].map(x=>[x,8-.08*x+Math.sign(z)*(.55+.01*x),z])),"#888888");
    const study=taperedTieIns(profile,{...survey,read:terrainReader([patch])},{negativeM:5,positiveM:5},.1);
    const result=widerSculptTiles(study,[patch],6);
    assert.equal(result.kind,"tiles");
    const read=terrainReader(result.tiles.map(t=>t.proposed));
    for (const {offsetM} of wheelTracks(profile,width)) {
      for (let x=0;x<=10;x+=.25) {
        const hit=read(x,offsetM);
        assert.equal(hit.kind,"terrain");
        near(hit.y,8-.08*x+offsetM*Math.tan(5*Math.PI/180));
      }
    }
  });
}

import assert from "node:assert/strict";
import test from "node:test";
import {terrainPatch} from "../src/worldBuilder/document/terrainGrid.ts";
import {terrainReader} from "../src/worldBuilder/generation/mountain/corridor.ts";
import {taperedTieIns} from "../src/worldBuilder/generation/mountain/taperedTieIns.ts";
import {reviewTapers} from "../src/worldBuilder/generation/mountain/taperReview.ts";
import {studyTieIns} from "../src/worldBuilder/generation/mountain/widerTieIns.ts";
import {widerSculptTiles} from "../src/worldBuilder/generation/mountain/sculptPreview.ts";
import {wheelTracks} from "../src/worldBuilder/generation/mountain/tracks.ts";

const flat={path:[[0,0,0],[10,0,0]],banks:[0,0]};
const limits={negativeM:2,positiveM:5};
const ground=[terrainPatch("bank","Synthetic Highland",[-9,-3,3,9].map(z=>
  [0,5,10].map(x=>[x,z>0 ? .2+.02*x : 0,z])),"#888888")];
const controls={halfWidthM:3,shoulderM:2,maxStepM:1,maxSlope:.14};
const survey={...controls,read:terrainReader(ground)};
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

const downhill={path:[[0,8,0],[10,7.2,0]],banks:[5,5]};
const hillside=terrainPatch("slope","Synthetic Soledad",[-10,-3,3,10].map(z=>
  [0,10].map(x=>[x,8-.08*x+Math.sign(z)*(.55+.01*x),z])),"#888888");
const bothSides={negativeM:5,positiveM:5};

for (const [name,width] of [["low car",1.6],["truck",2]]) {
  test(name+" tracks stay on the banked synthetic Soledad pavement after tapering",()=>{
    const study=taperedTieIns(downhill,{...controls,read:terrainReader([hillside])},bothSides,.1);
    const result=widerSculptTiles(study,[hillside],6);
    assert.equal(result.kind,"tiles");
    const read=terrainReader(result.tiles.map(t=>t.proposed));
    for (const {offsetM} of wheelTracks(downhill,width)) {
      for (let x=0;x<=10;x+=.25) {
        const hit=read(x,offsetM);
        assert.equal(hit.kind,"terrain");
        near(hit.y,8-.08*x+offsetM*Math.tan(5*Math.PI/180));
      }
    }
  });
}

// Synthetic review thresholds only. These are not district design standards.
const budget={cutM3:15.5,fillM3:.001,grade:.10,crossfall:.14,gradeChange:.02,crossfallChange:.09};
test("synthetic Soledad limits apply to the shoulder faces even with a steady 8% descent",()=>{
  const report=reviewTapers(downhill,[hillside],controls,bothSides,[1,.1,0],{...budget,fillM3:11.25},6);
  assert.deepEqual(report.map(r=>r.violations),[
    ["grade","gradeChange","crossfallChange"],[],["fillM3"],
  ]);
  near(report[0].values.grade,.17155118);
  near(report[1].values.grade,.09000007);
  near(report[1].values.fillM3,11.21984673);
});

test("synthetic Highland screens each rate against both earthwork and collision slopes",()=>{
  const rates=[1,.5,.1,0];
  const before=structuredClone({flat,ground,controls,limits,rates,budget});
  for (const rows of [6,2048]) {
    const report=reviewTapers(flat,ground,controls,limits,rates,budget,rows);
    assert.deepEqual(report.map(r=>[r.rate,r.kind,r.violations]),[
      [1,"over-limit",["gradeChange"]],
      [.5,"over-limit",["gradeChange","crossfallChange"]],
      [.1,"within-limits",[]],
      [0,"over-limit",["cutM3"]],
    ]);
    const pass=report[2];
    near(pass.values.cutM3,15.44534251);
    near(pass.values.gradeChange,.01127404);
    near(pass.values.crossfallChange,.05967998);
    assert.equal(pass.slopes[1].gradeChange.magnitude,pass.values.gradeChange);
    assert.ok(report.every(r=>!("tiles" in r)));
    for (const {slopes} of report) for (const side of slopes) {
      near(Math.abs(side.gradeFace.grade),side.maxGrade);
      near(Math.abs(side.crossfallFace.crossfall),side.maxCrossfall);
      for (const face of [side.gradeFace,side.crossfallFace]) {
        assert.equal(face.tile,Math.floor(face.row/(rows-1)));
        assert.ok(face.triangle===0 || face.triangle===1);
      }
    }
  }
  assert.deepEqual({flat,ground,controls,limits,rates,budget},before);
});

test("negative-side fill and absolute slope limits are independent and inclusive",()=>{
  const bank=terrainPatch("fill","Synthetic fill",[-9,-3,3,9].map(z=>
    [0,5,10].map(x=>[x,z<0 ? -.2-.02*x : 0,z])),"#888888");
  const screen=cap=>reviewTapers(flat,[bank],controls,{negativeM:5,positiveM:2},[.1],cap)[0];
  const result=screen({...budget,grade:.01,crossfall:.01});
  assert.deepEqual(result.violations,["fillM3","grade","crossfall"]);
  near(result.values.fillM3,16.47437194);
  assert.equal(result.slopes[0].maxCrossfall,result.values.crossfall);
  assert.equal(screen(result.values).kind,"within-limits");
});

test("missing taper extensions, residual walls and ambiguous ground cannot pass a budget",()=>{
  const partial=terrainPatch("partial","Synthetic survey edge",[-9,-3,3,9].map(z=>
    [0,5,10].map(x=>[x,z>0 ? .2+.02*x : 0,z===9 ? 7.2+.2*x : z])),"#888888");
  const report=reviewTapers(flat,[partial],controls,limits,[0,1],budget);
  assert.deepEqual(report[0],{rate:0,kind:"blocked",reason:"unsurveyed",location:{stationM:0,signedOffsetM:8}});
  assert.equal(report[1].kind,"over-limit");
  const buried=terrainPatch("lower","Buried",[-1,1].map(z=>[7,9].map(x=>[x,-1,z])),"#888888");
  for (const [objects,widths,reason,location] of [
    [[],limits,"unsurveyed",{stationM:0,signedOffsetM:-3}],
    [ground,{...limits,positiveM:2},"width-limit",{stationM:0,signedOffsetM:5}],
    [ground,{...limits,positiveM:4},"wall-review",{stationM:9,signedOffsetM:5}],
    [[...ground,buried],limits,"ambiguous-earthwork"],
  ]) {
    const blocked=reviewTapers(flat,objects,controls,widths,[.1,0],budget,6);
    assert.deepEqual(blocked,[.1,0].map(rate=>({rate,kind:"blocked",reason,...(location && {location})})));
  }
});

test("screening requires rates and explicit finite nonnegative limits",()=>{
  assert.throws(()=>reviewTapers(flat,[],controls,limits,[.1],budget,1),/row limit/);
  const screen=(rates,cap)=>reviewTapers(flat,ground,controls,limits,rates,cap);
  for (const rates of [[],[1,NaN],[-1],[Infinity]]) assert.throws(()=>screen(rates,budget),/rate/);
  for (const key of Object.keys(budget)) for (const value of [undefined,NaN,Infinity,-1]) {
    assert.throws(()=>screen([0],{...budget,[key]:value}),new RegExp(key));
  }
});

test("a survey gap identifies the original station and signed offset including the outer probe",()=>{
  for (const signedOffsetM of [0,2,-4,-6,6,7]) {
    const read=(x,z)=>x===4 && z===signedOffsetM ? {kind:"unsurveyed"} : survey.read(x,z);
    const study=studyTieIns(flat,{...survey,read},limits);
    assert.equal(study.reason,"unsurveyed");
    assert.deepEqual(study.location,{stationM:4,signedOffsetM});
    assert.equal(study.alternative,null);
  }
});

test("a width cap on the negative shoulder reports the retained wall rather than the trial width",()=>{
  const read=(x,z)=>survey.read(x,-z);
  const study=taperedTieIns(flat,{...controls,read},{negativeM:4,positiveM:2},.1);
  assert.equal(study.reason,"wall-review");
  assert.deepEqual(study.location,{stationM:9,signedOffsetM:-5});
});

test("an unsampled hole retains separate centerline stations and tapered edge length",()=>{
  const patch=(id,xs)=>terrainPatch(id,id,[-9,-3,3,9].map(z=>
    xs.map(x=>[x,z>0 ? .2+.02*x : 0,z])),"#888888");
  const terrain=[patch("before",[0,4.25]),patch("after",[4.75,10])];
  const [result]=reviewTapers(flat,terrain,controls,limits,[.1],budget);
  assert.equal(result.kind,"blocked");
  assert.equal(result.reason,"edge-review");
  assert.equal(result.issues.length,2);
  for (const issue of result.issues) {
    assert.equal(issue.missing.length,1);
    const [gap]=issue.missing;
    near(gap.fromM,4.25);
    near(gap.toM,4.75);
    near(gap.lengthM,issue.side===1 ? Math.hypot(.5,.05) : .5);
    near(issue.unknownM,gap.lengthM);
  }
  assert.ok(!("values" in result));
});

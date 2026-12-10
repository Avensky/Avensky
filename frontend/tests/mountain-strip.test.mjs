import assert from "node:assert/strict";
import test from "node:test";
import { terrainPatch } from "../src/worldBuilder/document/terrainGrid.ts";
import { terrainReader } from "../src/worldBuilder/generation/mountain/corridor.ts";
import { easeProfile } from "../src/worldBuilder/generation/mountain/profile.ts";
import { surveyStrip } from "../src/worldBuilder/generation/mountain/stripSurvey.ts";
import { reviewPavement } from "../src/worldBuilder/generation/mountain/pavementReview.ts";
import { sculptPreview } from "../src/worldBuilder/generation/mountain/sculptPreview.ts";
import { wheelTracks } from "../src/worldBuilder/generation/mountain/tracks.ts";

const near = (a,b) => assert.ok(Math.abs(a-b)<1e-6, a+" != "+b);
const terrain = y => ({kind:"terrain",y});
const flat = {path:[[0,0,0],[10,0,0]],banks:[0,0]};
const controls = {halfWidthM:3,shoulderM:2,maxStepM:1,maxSlope:.14,read:()=>terrain(0)};

test("collision ridge between stations intersects only the positive half of the pavement", () => {
  const ridge = terrainPatch("ridge","Synthetic",[-6,0,1,2,3,6].map(z =>
    [0,4,5,6,10].map(x => [x,x===5 && z===2 ? .14 : 0,z])), "#888888");
  const {sections,missing} = surveyStrip(flat,{...controls,read:terrainReader([ridge])});
  assert.equal(missing,0);
  assert.equal(sections.length,11);
  assert.equal(sections.flatMap(s => s.cuts).length,1);
  const [cut] = sections[5].cuts;
  assert.deepEqual(cut.design,[5,0,2]);
  assert.equal(cut.ground.kind,"terrain");
  near(cut.excessM,.14);
  assert.ok(sections.every(s => s.shoulders.every(r => r.decision.kind==="blend")));
});

test("Highland-style opposing tie-ins use real outward readings and preserve missing data", () => {
  const read = (x,z) => {
    if (x===3 && [0,5,-6].includes(z)) return {kind:"unsurveyed"};
    return terrain(Math.sign(z)*Math.max(0,Math.abs(z)-3)*.1);
  };
  const {sections,missing} = surveyStrip(flat,{...controls,read});
  assert.equal(missing,3);
  assert.equal(sections[3].pavement[3].excessM,null);
  assert.ok(sections[3].shoulders.every(s => s.decision.kind==="unsurveyed"));
  for (const {decision,side} of sections[4].shoulders) {
    assert.equal(decision.kind,"blend");
    near(decision.outgoing,side*.1);
    near(decision.maxGrade,2/15);
  }
  const wall = surveyStrip(flat,{...controls,read:(_,z)=>terrain(z>=5 ? 2 : 0)});
  assert.equal(wall.sections[0].shoulders[1].decision.kind,"wall-review");
  assert.equal(wall.sections[0].shoulders[0].decision.kind,"blend");
});

test("measured readings retain provenance and require a matching projected datum", () => {
  const measured = {kind:"measured",y:.12,source:"synthetic test",datum:"fixture"};
  const read = (x,z) => x===2 && z===0 ? measured : terrain(0);
  for (const datum of [undefined,"other"]) assert.throws(() =>
    surveyStrip(flat,{...controls,read,datum}),/datum/);
  const {sections} = surveyStrip(flat,{...controls,read,datum:"fixture"});
  assert.equal(sections[2].cuts[0].ground,measured);
  assert.deepEqual(sections[2].center,[2,0,0]);
});

test("resampling retains mitered edges, limits spacing and blocks folded outer shoulders", () => {
  const bend = {path:[[0,0,0],[10,0,0],[10,0,10]],banks:[0,5,0]};
  const {sections} = surveyStrip(bend,controls);
  const corner = sections.find(s => s.stationM===10);
  near(corner.bankDeg,5);
  assert.deepEqual(corner.pavement.at(-1).design.map(Math.round),[7,0,3]);
  const points = sections.map(s => s.pavement[0].design);
  for (let i=1; i<points.length; i++)
    assert.ok(Math.hypot(points[i][0]-points[i-1][0],points[i][2]-points[i-1][2])<=1.000001);
  assert.throws(()=>surveyStrip(bend,{...controls,shoulderM:8}),/Folded/);
  assert.throws(()=>surveyStrip(flat,{...controls,maxStepM:.00001}),/budget/);
  assert.throws(()=>surveyStrip(flat,{...controls,maxStepM:0}),/dimensions/);
});

for (const [vehicle,width] of [["low car",1.6],["truck",2]]) {
  test(vehicle+" tracks follow the eased synthetic Soledad section through the bank", () => {
    const keys = [[0,8,0],[50,1,5],[100,0,0]].map(([x,y,bankDeg])=>({design:[x,y,0],bankDeg}));
    const profile = easeProfile(keys,10,.1);
    const tracks = wheelTracks(profile,width);
    const {sections} = surveyStrip(profile,{...controls,halfWidthM:3,maxStepM:.2});
    const peak = sections.find(s => s.stationM===50);
    near(peak.center[1],1.3);
    for (const track of tracks) {
      const sample = peak.pavement.find(p => Math.abs(p.offsetM-track.offsetM)<1e-6);
      near(sample.design[1],track.path.find(p=>p[0]===50)[1]);
      near(sample.design[2],track.offsetM);
    }
  });
}

test("a six-degree bank remains valid at high design elevations", () => {
  const path = [[0,1000,0],[10,1000,0]];
  for (const bank of [-6,6]) {
    const {sections} = surveyStrip({path,banks:[bank,bank]},controls);
    for (const row of sections) {
      near(row.bankDeg,bank);
      for (const {decision,side} of row.shoulders) {
        assert.equal(decision.kind,"wall-review");
        near(decision.edgeY,1000+side*3*Math.tan(bank*Math.PI/180));
      }
    }
  }
});

const slab = (id,x0,x1,y=0) => terrainPatch(id,id,[-3,3].map(z =>
  [x0,x1].map(x => [x,y,z])), "#888888","terrain-grid","firm");

test("triangle review catches a narrow synthetic ridge between clear strip samples", () => {
  const ridge = terrainPatch("ridge","Synthetic",[-6,1.4,1.5,1.6,6].map(z =>
    [0,4.4,4.5,4.6,10].map(x => [x,x===4.5 && z===1.5 ? .12 : -.02,z])), "#888888");
  const sampled = surveyStrip(flat,{...controls,read:terrainReader([ridge])});
  assert.equal(sampled.missing,0);
  assert.equal(sampled.sections.flatMap(s => s.cuts).length,0);
  const road = slab("road",0,10);
  const report = reviewPavement(road,[ridge]);
  near(report.unknownM2,0);
  const {peak} = report.cuts[0];
  near(peak.excessM,.12);
  near(peak.design[0],4.5);
  near(peak.design[1],0);
  near(peak.design[2],1.5);
  assert.equal(peak.ground.kind,"terrain");
  assert.equal(peak.ground.id,"ridge");
});

test("an overlapping second patch cannot conceal an unsurveyed hole or a higher surface", () => {
  const road = slab("road",0,10);
  const left = slab("left",0,4), right = slab("right",6,10), raised = slab("raised",1,3,.2);
  for (const ground of [[left,right,raised],[raised,right,left]]) {
    const report = reviewPavement(road,ground);
    near(report.unknownM2,12);
    assert.ok(report.cuts.length);
    for (const cut of report.cuts) {
      near(cut.peak.excessM,.2);
      assert.equal(cut.peak.ground.id,"raised");
    }
  }
  const empty = reviewPavement(road,[{...left,solid:false}]);
  near(empty.unknownM2,60);
  assert.ok(empty.spans.every(s=>s.peak===null));
  assert.throws(()=>reviewPavement(road,[road]),/Exclude/);
});

test("clipping finds the high edge of a rotated inclined pavement with no ground vertices inside", () => {
  const pavement = terrainPatch("ramp","Ramp",[-3,3].map(z =>
    [0,10].map(x => [x,.1*x,z])), "#888888","terrain-grid","firm");
  pavement.position = [102,2,-40];
  pavement.yaw = 37;
  const ground = terrainPatch("hill","Hill",[-60,-20].map(z =>
    [80,120].map(x => [x,2.14,z])), "#888888");
  const report = reviewPavement(pavement,[ground]);
  near(report.unknownM2,0);
  near(Math.max(...report.cuts.map(c => c.peak.excessM)),.14);
});

test("opposite collision diagonals cross even though all four corner heights agree", () => {
  const rows = [[[0,0,0],[2,.2,0]],[[0,.2,2],[2,0,2]]];
  const patch = (id,points) => terrainPatch(id,id,points,"#888888","terrain-grid","firm");
  const ground = patch("ground",rows);
  const road = patch("road",rows.map(row=>[...row].reverse()));
  const report = reviewPavement(road,[ground]);
  near(report.unknownM2,0);
  assert.equal(report.cuts.length,2);
  for (const {peak} of report.cuts) {
    near(peak.design[0],1);
    near(peak.design[2],1);
    near(peak.excessM,.2);
  }
  assert.deepEqual(reviewPavement(patch("matched",rows),[ground]).cuts,[]);
});

const dimensions = {halfWidthM:3,shoulderM:2,maxStepM:1,maxSlope:.14};
const hillside = (id,x0,x1,change=0) => terrainPatch(id,id,[-6,-5,-3,3,5,6].map(z =>
  [x0,x1].map(x => [x,z>=5 ? change : 0,z])), "#888888");

test("a disposable sculpt grid clears a narrow Highland-style ridge without editing the source", () => {
  const ground = terrainPatch("highland","Synthetic",[-6,1.4,1.5,1.6,6].map(z =>
    [0,4.4,4.5,4.6,10].map(x => [x,x===4.5 && z===1.5 ? .12 : 0,z])), "#888888");
  const original = structuredClone(ground);
  const result = sculptPreview(flat,[ground],dimensions);
  assert.equal(result.kind,"preview");
  assert.equal(result.proposed.terrain.columns,6);
  near(Math.max(...result.before.cuts.map(c => c.peak.excessM)),.12);
  assert.deepEqual(result.after.cuts,[]);
  near(result.after.unknownM2,0);
  assert.deepEqual(ground,original);
});

test("missing ground, sub-sample holes and retaining faces block the proposal", () => {
  const absent = sculptPreview(flat,[],dimensions);
  assert.equal(absent.kind,"unsurveyed");
  const gap = sculptPreview(flat,[hillside("a",0,4.4),hillside("b",4.6,10)],dimensions);
  assert.equal(gap.kind,"coverage-gap");
  near(gap.unknownM2,2);
  const cut = sculptPreview(flat,[hillside("high",0,10,2)],dimensions);
  assert.equal(cut.kind,"revise");
  assert.equal(cut.side,1);
  assert.equal(cut.decision.kind,"wall-review");
  for (const result of [absent,gap,cut]) assert.ok(!("proposed" in result));
});

test("both signs of bank reach the shoulder edges on an 8% synthetic descent", () => {
  for (const bank of [-4,4]) {
    const slope = Math.tan(bank*Math.PI/180);
    const profile = {path:[[0,0,0],[10,-.8,0]],banks:[0,bank]};
    const ground = terrainPatch("hill","Synthetic",[-6,6].map(z =>
      [0,10].map(x => [x,-.08*x+z*slope*x/10,z])), "#888888");
    const result = sculptPreview(profile,[ground],{...dimensions,maxSlope:.25});
    assert.equal(result.kind,"preview");
    const read = terrainReader([result.proposed]);
    for (const z of [-5,-3,3,5]) near(read(10,z).y,-.8+z*slope);
  }
  assert.throws(() => sculptPreview(flat,[hillside("plain",0,10)],
    {...dimensions,maxStepM:.05}), /Split/);
});

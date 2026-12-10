import assert from "node:assert/strict";
import test from "node:test";
import { terrainPatch } from "../src/worldBuilder/document/terrainGrid.ts";
import { terrainReader } from "../src/worldBuilder/generation/mountain/corridor.ts";
import { easeProfile } from "../src/worldBuilder/generation/mountain/profile.ts";
import { surveyStrip } from "../src/worldBuilder/generation/mountain/stripSurvey.ts";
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

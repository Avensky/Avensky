import assert from "node:assert/strict";
import test from "node:test";
import { terrainPatch } from "../src/worldBuilder/document/terrainGrid.ts";
import { terrainReader } from "../src/worldBuilder/generation/mountain/corridor.ts";
import { easeProfile } from "../src/worldBuilder/generation/mountain/profile.ts";
import { surveyStrip } from "../src/worldBuilder/generation/mountain/stripSurvey.ts";
import { reviewWiderEdges, studyTieIns } from "../src/worldBuilder/generation/mountain/widerTieIns.ts";
import { reviewWallSpans, wallRuns } from "../src/worldBuilder/generation/mountain/wallRuns.ts";
import { reviewPavement, reviewTieIns } from "../src/worldBuilder/generation/mountain/pavementReview.ts";
import { sculptPreview, sculptTiles, widerSculptTiles } from "../src/worldBuilder/generation/mountain/sculptPreview.ts";
import { wheelTracks } from "../src/worldBuilder/generation/mountain/tracks.ts";
import { shoulderSlopes } from "../src/worldBuilder/generation/mountain/faceSlopes.ts";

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
    const hill = offsets => terrainPatch("hill","Synthetic",offsets.map(z =>
      [0,10].map(x => [x,-.08*x+z*slope*x/10,z])), "#888888");
    // On a single twisted quad the collision diagonal breaks the slope
    // between samples on both outside edges, despite correct endpoints.
    const twisted = sculptPreview(profile,[hill([-6,6])],{...dimensions,maxSlope:.25});
    assert.equal(twisted.kind,"tie-in-review");
    assert.ok(!("proposed" in twisted));
    assert.deepEqual(twisted.issues.map(i => [i.row,i.side]),[[0,1],[9,-1]]);
    for (const {worst} of twisted.issues) near(worst.excessM,-slope/6);
    const result = sculptPreview(profile,[hill([-6,-5,5,6])],{...dimensions,maxSlope:.25});
    assert.equal(result.kind,"preview");
    const read = terrainReader([result.proposed]);
    for (const z of [-5,-3,3,5]) near(read(10,z).y,-.8+z*slope);
  }
  assert.throws(() => sculptPreview(flat,[hillside("plain",0,10)],
    {...dimensions,maxStepM:.05}), /Split/);
});

const plain = terrainPatch("plain","Synthetic",[-25,70].map(z =>
  [-20,900].map(x => [x,0,z])), "#888888");

test("a split at a bend preserves the miter and checks the normalized collision rows", () => {
  const path = [[0,0,0],[10,0,0],[20,0,10]];
  const profile = {path,banks:[0,0,0]};
  const {sections} = surveyStrip(profile,controls);
  const bend = sections.findIndex(section => section.stationM === 10);
  const result = sculptTiles(profile,[plain],dimensions,bend+1);
  assert.equal(result.kind,"tiles");
  const {tiles,seams} = result;
  assert.equal(seams[0].row,bend);
  assert.ok(seams[0].gapM > 0 && seams.every(s => s.gapM <= 1e-5));
  assert.equal(new Set(tiles.map(t=>t.proposed.id)).size,tiles.length);
  const corner = wheelTracks(profile,6)[1].path[1];
  assert.ok(corner[0] < 9);
  for (const [index,fromEnd] of [[0,true],[1,false]]) {
    const {position,size,terrain} = tiles[index].proposed;
    const i = (fromEnd ? terrain.points.length-terrain.columns : 0)+terrain.columns/2-1;
    terrain.points[i].forEach((n,k) => near(position[k]+size[k]*n,corner[k]));
    near(tiles[index].after.unknownM2,0);
  }
});

test("tile budgets split long studies and a failing last tile withholds the entire strip", () => {
  const long = {path:[[0,0,0],[700,0,0]],banks:[0,0]};
  assert.throws(()=>sculptPreview(long,[plain],dimensions),/Split/);
  const result = sculptTiles(long,[plain],dimensions);
  assert.equal(result.kind,"tiles");
  assert.equal(result.tiles.length,2);
  assert.ok(result.tiles.every(t=>t.proposed.terrain.points.length<=4096));
  assert.throws(()=>sculptTiles(flat,[plain],dimensions,1),/row limit/);
  const gap = sculptTiles(flat,[hillside("a",0,8.4),hillside("b",8.6,10)],dimensions,6);
  assert.equal(gap.kind,"coverage-gap");
  assert.equal(gap.start,5);
  assert.ok(!("tiles" in gap));
});

test("independent normalization over long runs can open a seam even on flat ground", () => {
  const profile = {path:[[0,0,0],[300,0,0],[310,0,50]],banks:[0,0,0]};
  const result = sculptTiles(profile,[plain],{...dimensions,maxStepM:10},32);
  assert.equal(result.kind,"seam-review");
  assert.ok(result.seam.gapM > 1e-5);
  assert.ok(!("tiles" in result));
});

test("outer tie-ins retain a gap even with duplicate coverage and flag a narrow step", () => {
  const {proposed} = sculptPreview(flat,[plain],dimensions);
  const left = hillside("left",0,4.4), right = hillside("right",4.6,10);
  const issues = reviewTieIns(proposed,[left,right,{...left,id:"duplicate"}]);
  assert.deepEqual(issues.map(i => [i.row,i.side]),[[4,1],[4,-1]]);
  for (const issue of issues) near(issue.unknownM,.2);
  for (const change of [-.12,.12]) {
    const ridge = terrainPatch("ridge","Synthetic",[-6,4,5,6].map(z =>
      [0,4.4,4.5,4.6,10].map(x => [x,x===4.5 && z===5 ? change : 0,z])), "#888888");
    const result = sculptTiles(flat,[ridge],dimensions,5);
    assert.equal(result.kind,"tie-in-review");
    assert.equal(result.start,4);
    assert.equal(result.issues.length,1);
    const [{side,worst}] = result.issues;
    assert.equal(side,1);
    near(worst.design[0],4.5);
    near(worst.excessM,change);
    assert.ok(!("tiles" in result));
  }
});

test("earthwork splits a zero crossing within collision triangles without netting cut against fill", () => {
  const ground = terrainPatch("slope","Synthetic",[-3,3].map(z =>
    [[0,-1,z],[10,1,z]]), "#888888");
  for (const sign of [-1,1]) {
    const report = reviewPavement(slab("road",0,10,sign*.5),[ground]);
    near(report.earthwork.cutM3,sign>0 ? 3.75 : 33.75);
    near(report.earthwork.fillM3,sign>0 ? 33.75 : 3.75);
  }
  const split = [slab("left",0,4,.25),slab("right",4,10,-.5)];
  const report = reviewPavement(slab("road",0,10),split);
  near(report.earthwork.cutM3,6);
  near(report.earthwork.fillM3,18);
});

test("ambiguous and incomplete survey areas withhold volumes even when their sizes cancel", () => {
  const road = slab("road",0,10);
  const left = slab("a",0,5,.1), duplicate = slab("b",0,5,.1);
  for (const ground of [[left],[left,duplicate],[road,duplicate].map(p=>({...p,id:p.id+"-ground"}))]) {
    const report = reviewPavement(road,ground);
    assert.equal(report.earthwork,null);
    if (ground.length===2) assert.ok(report.spans.some(s=>s.ambiguous));
  }
});

test("sculpt quantities include both shoulders exactly once across tile boundaries", () => {
  const ground = terrainPatch("raised","Synthetic",[-6,6].map(z =>
    [0,10].map(x=>[x,.1,z])), "#888888");
  const whole = sculptPreview(flat,[ground],dimensions);
  const split = sculptTiles(flat,[ground],dimensions,5);
  // 6 m of pavement at 0.1 m plus two 2 m blends averaging 0.05 m.
  near(whole.earthwork.cutM3,8);
  near(whole.earthwork.fillM3,0);
  near(split.earthwork.cutM3,8);
  near(split.tiles.reduce((sum,t)=>sum+t.earthwork.cutM3,0),8);
});

test("a switchback crossing its earlier shoulder blocks single and tiled earthwork", () => {
  const profile = {path:[[0,0,0],[40,0,0],[40,0,30],[10,0,30],[10,0,4]],banks:[0,0,0,0,0]};
  const controls = {...dimensions,maxStepM:2};
  for (const result of [sculptPreview(profile,[plain],controls),sculptTiles(profile,[plain],controls,12)]) {
    assert.equal(result.kind,"overlap-review");
    assert.ok(result.overlap.overlapM2>0);
    assert.ok(result.overlap.secondRow-result.overlap.firstRow>12);
    assert.ok(!("earthwork" in result));
  }
  profile.path[4][2] = 12;
  const clear = sculptTiles(profile,[plain],controls,12);
  assert.equal(clear.kind,"tiles");
  assert.deepEqual(clear.earthwork,{cutM3:0,fillM3:0});
});

test("one tile with ambiguous ground withholds the entire corridor quantity", () => {
  const duplicate = slab("buried",7,9,-.2);
  const result = sculptTiles(flat,[plain,duplicate],dimensions,6);
  assert.equal(result.kind,"tiles");
  assert.equal(result.earthwork,null);
  assert.deepEqual(result.tiles[0].earthwork,{cutM3:0,fillM3:0});
  assert.equal(result.tiles[1].earthwork,null);
});

test("synthetic Highland wall runs split at cut/fill changes, blends and missing observations",()=>{
  const read=(x,z)=>{
    if ((x===2 && z===6) || (x===8 && z===0)) return {kind:"unsurveyed"};
    if (z<=-5) return terrain(-1);
    if (z<5 || x===6) return terrain(0);
    return terrain(x<4 ? 2 : -3);
  };
  const strip=surveyStrip(flat,{...controls,read});
  const original=structuredClone(strip);
  const report=wallRuns(strip);
  assert.deepEqual(strip,original);
  assert.equal(report.kind,"review-only");
  assert.equal(report.missing,2);
  assert.deepEqual(report.runs.map(r=>[r.side,r.work,r.fromM,r.toM,r.planLengthM,r.maxHeightM]),[
    [-1,"fill",0,7,7,1],[-1,"fill",9,10,1,1],
    [1,"cut",0,1,1,2],[1,"cut",3,3,0,2],[1,"fill",4,5,1,3],
    [1,"fill",7,7,0,3],[1,"fill",9,10,1,3]
  ]);
});

test("wall review follows the outside and inside miters instead of using centerline length",()=>{
  const bend={path:[[0,0,0],[10,0,0],[10,0,10]],banks:[0,0,0]};
  const patch=terrainPatch("hill","Synthetic",[-10,20].map(z=>
    [-10,20].map(x=>[x,2,z])),"#888888");
  const {runs}=wallRuns(surveyStrip(bend,{...controls,read:terrainReader([patch])}));
  assert.equal(runs.length,2);
  for (const run of runs) {
    near(run.toM,20);
    near(run.planLengthM,20-run.side*10);
    const corner=run.samples.find(s=>s.stationM===10);
    near(corner.designBench[0],10-run.side*5);
    near(corner.designBench[2],run.side*5);
    assert.equal(corner.ground.kind,"terrain");
    near(run.maxHeightM,2);
  }
});

test("a synthetic banked Soledad descent keeps assumed bench heights separate from measured ground",()=>{
  const path=[[0,8,0],[10,7.2,0]], banks=[5,5];
  const read=(x,z)=>({kind:"measured",source:"synthetic control",datum:"fixture",y:8-.08*x+Math.sign(z)*2});
  const {runs}=wallRuns(surveyStrip({path,banks},{...controls,datum:"fixture",read}));
  assert.equal(runs.length,2);
  for (const run of runs) {
    assert.equal(run.work,run.side<0 ? "fill" : "cut");
    for (const sample of run.samples) {
      const [x,y,z]=sample.designBench;
      near(z,run.side*5);
      near(y,8-.08*x+run.side*4*Math.tan(5*Math.PI/180));
      assert.deepEqual(sample.ground,read(x,z));
      near(sample.shoulderM,2);
    }
  }
});

test("wall review finds narrow collision peaks and smaller sign reversals between stations",()=>{
  for (const sign of [-1,1]) {
    const ridge=terrainPatch("ridge","Synthetic",[-7,7].map(z=>
      [0,2,2.25,2.5,3,6,6.5,7,10].map(x=>[x,sign*(x===2.25 ? 4 : x===6.5 ? -.5 : 2),z])), "#888888");
    const report=wallRuns(surveyStrip(flat,{...controls,read:terrainReader([ridge])}));
    const spans=reviewWallSpans(report,[ridge]);
    assert.equal(spans.length,20);
    for (const run of report.runs) near(run.maxHeightM,2);
    for (const span of spans) {
      assert.equal(span.work,sign===1 ? "cut" : "fill");
      near(span.unknownM,0);
      assert.equal(span.reversed,span.fromM===6);
      if (span.reversed) {
        assert.equal(span.maxHeightM,null);
        const opposite=sign===1 ? span.low : span.high;
        near(opposite.design[0],6.5);
        near(opposite.ground.y,-.5*sign);
        assert.equal(opposite.ground.kind,"terrain");
      } else near(span.maxHeightM,span.fromM===2 ? 4 : 2);
    }
  }
});

test("a duplicate patch cannot hide a gap between wall stations",()=>{
  const patch=(id,a,b)=>terrainPatch(id,id,[-7,7].map(z=>
    [a,b].map(x=>[x,2,z])), "#888888");
  const ground=[patch("west",0,4.3),patch("east",4.5,10),patch("duplicate",4.1,4.3)];
  const report=wallRuns(surveyStrip(flat,{...controls,read:terrainReader(ground)}));
  assert.equal(report.missing,0);
  const gaps=reviewWallSpans(report,ground).filter(s=>s.maxHeightM===null);
  assert.equal(gaps.length,2);
  for (const span of gaps) {
    near(span.fromM,4);
    near(span.unknownM,.2);
    assert.equal(span.reversed,false);
  }
  assert.ok(reviewWallSpans(report,[]).every(s=>s.low===null && s.high===null && s.maxHeightM===null));
});

test("coincident terrain edges can agree but multiple ground heights withhold a wall span",()=>{
  const patch=(id,y)=>terrainPatch(id,id,[-7,-5,5,7].map(z=>
    [0,10].map(x=>[x,y,z])), "#888888");
  const base=patch("base",2);
  const report=wallRuns(surveyStrip(flat,{...controls,read:terrainReader([base])}));
  const same=reviewWallSpans(report,[base,patch("copy",2)]);
  assert.equal(same.length,20);
  assert.ok(same.every(s=>!s.conflict && s.maxHeightM===2));
  const mixed=reviewWallSpans(report,[base,patch("upper",3)]);
  assert.ok(mixed.every(s=>s.conflict && !s.reversed && s.maxHeightM===null));
});

test("wall reservations flag a return across a prior blended shoulder even at a different height",()=>{
  const profile={path:[[0,0,0],[40,0,0],[40,0,30],[10,5,30],[10,5,4]],banks:[0,0,0,0,0]};
  const study=()=>wallRuns(surveyStrip(profile,{...controls,maxStepM:2}));
  const result=study();
  assert.equal(result.kind,"overlap-review");
  assert.ok(result.overlap.secondRow>result.overlap.firstRow+1);
  assert.ok(result.overlap.overlapM2>0);
  assert.ok(result.runs.every(r=>r.fromM>40));
  const spans=reviewWallSpans(result,[plain]);
  assert.ok(spans.length>0);
  assert.ok(spans.every(s=>s.maxHeightM===null));
  profile.path[4][2]=12;
  const clear=study();
  assert.equal(clear.kind,"review-only");
  assert.equal(clear.overlap,null);
  assert.ok(reviewWallSpans(clear,[plain]).some(s=>s.maxHeightM===5));
});

test("synthetic Highland tie-ins widen only within the permitted side and retain original walls",()=>{
  const survey={...controls,read:(_,z)=>terrain(z<0 ? -.3 : .3)};
  const original=surveyStrip(flat,survey);
  const result=studyTieIns(flat,survey,{negativeM:3.1,positiveM:3.25});
  assert.deepEqual(result.original,original);
  assert.equal(result.baseline.runs.length,2);
  const {strip,reservations,widened}=result.alternative;
  assert.equal(widened,11);
  assert.deepEqual(reservations.runs.map(r=>[r.side,r.work]),[[-1,"fill"]]);
  for (const {shoulders:[a,b]} of strip.sections) {
    assert.equal(a.decision.kind,"wall-review");
    assert.equal(b.decision.kind,"blend");
    assert.deepEqual(b.readings.map(r=>r.offsetM),[0,1,2,3,3.25]);
    near(b.outerXZ[1],6.25);
    near(b.beyond.offsetM,4);
    near(b.decision.maxGrade,.45/3.25);
  }
  for (const negativeM of [1.99,NaN,Infinity,undefined])
    assert.throws(()=>studyTieIns(flat,survey,{negativeM,positiveM:4}),/limits/);
  assert.equal(studyTieIns(flat,survey,{negativeM:3,positiveM:3}).reason,"width-limit");
});

test("widening cannot step over missing observations, mixed datums or an incompatible exit",()=>{
  const study=ground=>studyTieIns(flat,{...controls,datum:"fixture",
    read:(x,z)=>z>6 && x===5 ? ground : terrain(.3)},{negativeM:2,positiveM:5});
  for (const [ground,reason] of [[{kind:"unsurveyed"},"unsurveyed"],[terrain(1),"revise-tie-in"]]) {
    const result=study(ground);
    assert.equal(result.reason,reason);
    assert.equal(result.alternative,null);
    assert.equal(result.original.missing,0);
  }
  assert.throws(()=>study({kind:"measured",source:"fixture",datum:"other",y:.3}),/datum/);
});

test("an initially clear return can overlap a widened shoulder",()=>{
  const profile={path:[[0,0,0],[40,0,0],[40,0,30],[10,0,30],[10,0,6]],banks:[0,0,0,0,0]};
  const study=()=>studyTieIns(profile,{...controls,maxStepM:2,read:()=>terrain(.3)},
    {negativeM:4,positiveM:4});
  const result=study();
  assert.equal(result.baseline.overlap,null);
  assert.equal(result.reason,"overlap-review");
  assert.equal(result.alternative,null);
  profile.path[4][2]=12;
  assert.equal(study().alternative.reservations.runs.length,0);
});

test("an inside miter cannot widen back past the previous section",()=>{
  const bend={path:[[0,0,0],[7.5,0,0],[7.5,0,10]],banks:[0,0,0]};
  const result=studyTieIns(bend,{...controls,read:()=>terrain(.45)},{negativeM:5,positiveM:5});
  assert.equal(result.baseline.overlap,null);
  assert.equal(result.reason,"folded-shoulder");
  assert.equal(result.alternative,null);
});

test("synthetic Soledad alternatives preserve the banked profile and observation source",()=>{
  const path=[[0,8,0],[10,7.2,0]],banks=[5,5];
  const read=(x,z)=>({kind:"measured",source:"synthetic control",datum:"fixture",y:8-.08*x+Math.sign(z)*.55});
  const {original,baseline,alternative}=studyTieIns({path,banks},{...controls,datum:"fixture",read},
    {negativeM:4,positiveM:4});
  assert.equal(baseline.runs.length,2);
  assert.equal(alternative.widened,22);
  assert.equal(alternative.reservations.runs.length,0);
  for (const [i,row] of alternative.strip.sections.entries()) {
    assert.deepEqual(row.pavement,original.sections[i].pavement);
    for (const {decision,side,outerXZ:[x,z]} of row.shoulders) {
      assert.equal(decision.kind,"blend");
      near(z,side*6);
      assert.deepEqual(decision.section.at(-1).ground,read(x,z));
      near(decision.section[0].designY,8-.08*x+side*3*Math.tan(5*Math.PI/180));
    }
  }
});

test("widened outer spans expose hidden ridges, holes and conflicting collision layers",()=>{
  const patch=(id,xs,y)=>terrainPatch(id,id,[-9,0,9].map(z=>xs.map(x=>[x,y(x,z),z])), "#888888");
  const study=studyTieIns(flat,{...controls,read:()=>terrain(.3)},{negativeM:4,positiveM:4});
  const level=()=>.3, base=patch("level",[0,10],level);
  const check=(...ground)=>reviewWiderEdges(study,ground);
  assert.deepEqual(check(base),{kind:"edges-clear",checked:20,issues:[]});
  const ridge=patch("ridge",[0,4,4.5,5,10],(x,z)=>x===4.5 && z>0 ? .48 : .3);
  const raised=check(ridge);
  assert.equal(raised.kind,"review");
  assert.equal(raised.issues.length,1);
  const [issue]=raised.issues;
  assert.equal(issue.side,1);
  near(issue.fromM,4);
  near(issue.worst.excessM,.14);
  assert.equal(issue.worst.ground.id,"ridge");
  assert.equal(check(base,ridge).issues[0].conflict,true);
  const gaps=check(patch("west",[0,4.3],level),patch("east",[4.5,10],level));
  assert.equal(gaps.issues.length,2);
  for (const gap of gaps.issues) {
    near(gap.unknownM,.2);
    assert.equal(gap.missing.length,1);
    near(gap.missing[0].fromM,4.3);
    near(gap.missing[0].toM,4.5);
    near(gap.missing[0].lengthM,.2);
  }
  const partial=check(patch("island",[4.25,4.75],level));
  const open=partial.issues.find(i=>i.fromM===4);
  assert.deepEqual(open.missing,[
    {fromM:4,toM:4.25,lengthM:.25},{fromM:4.75,toM:5,lengthM:.25},
  ]);
  assert.deepEqual(partial.issues[0].missing,[{fromM:0,toM:1,lengthM:1}]);
  assert.deepEqual(issue.missing,[]);
});

test("a lone residual wall blocks both neighboring tie-ins and a refused study stays blocked",()=>{
  const ground=terrainPatch("level","Synthetic",[-9,9].map(z=>[[0,.3,z],[10,.3,z]]),"#888888");
  const survey={...controls,read:(x,z)=>terrain(x===5 && z>0 ? 2 : .3)};
  const study=studyTieIns(flat,survey,{negativeM:4,positiveM:4});
  const report=reviewWiderEdges(study,[ground]);
  assert.equal(report.checked,18);
  assert.deepEqual(report.issues.map(i=>[i.kind,i.side,i.fromM]),[["wall-review",1,4],["wall-review",1,5]]);
  const denied=studyTieIns(flat,survey,{negativeM:2,positiveM:2});
  assert.deepEqual(reviewWiderEdges(denied,[ground]),{kind:"blocked",reason:"width-limit"});
});

test("variable-width Highland blends tile across the width change without moving pavement",()=>{
  const patch=terrainPatch("bank","Synthetic",[-9,-3,3,9].map(z=>[0,5,10].map(x=>
    [x,z>0 ? .2+.02*x : 0,z])),"#888888");
  const study=studyTieIns(flat,{...controls,read:terrainReader([patch])},{negativeM:2,positiveM:5});
  const original=structuredClone(study);
  const result=widerSculptTiles(study,[patch],6);
  assert.equal(result.kind,"tiles");
  assert.equal(result.tiles.length,2);
  assert.equal(result.seams.length,1);
  assert.ok(result.seams[0].gapM<1e-5);
  for (const tile of result.tiles) {
    assert.equal(tile.proposed.terrain.columns,9);
    assert.equal(tile.after.unknownM2,0);
    assert.deepEqual(tile.after.cuts,[]);
  }
  assert.ok(result.earthwork.cutM3>0);
  const whole=widerSculptTiles(study,[patch]);
  assert.equal(whole.tiles.length,1);
  near(result.earthwork.cutM3,whole.earthwork.cutM3);
  near(result.earthwork.fillM3,whole.earthwork.fillM3);
  const [level,widened]=result.slopes;
  assert.equal(level.maxGrade,0);
  assert.equal(widened.faces,100);
  near(widened.maxGrade,.0890975);
  near(widened.maxCrossfall,.134815);
  near(widened.gradeChange.magnitude,.0990975);
  near(widened.crossfallChange.magnitude,.08794);
  near(widened.gradeChange.magnitude,whole.slopes[1].gradeChange.magnitude);
  near(widened.crossfallChange.magnitude,whole.slopes[1].crossfallChange.magnitude);
  assert.deepEqual(study,original);
});

test("clear outer edges cannot hide a hole within a widened shoulder or authorize a wall",()=>{
  const slab=(id,a,b)=>terrainPatch(id,id,[a,b].map(z=>[0,10].map(x=>[x,.3,z])),"#888888");
  const ground=[slab("inside",-9,5.3),slab("outside",5.5,9)];
  const survey={...controls,read:terrainReader(ground)};
  const study=studyTieIns(flat,survey,{negativeM:4,positiveM:4});
  assert.equal(reviewWiderEdges(study,ground).kind,"edges-clear");
  const gap=widerSculptTiles(study,ground);
  assert.equal(gap.kind,"coverage-gap");
  near(gap.unknownM2,2);
  const wall=widerSculptTiles(studyTieIns(flat,survey,{negativeM:2,positiveM:4}),ground);
  assert.equal(wall.kind,"edge-review");
  assert.ok(!("tiles" in gap) && !("tiles" in wall));
});

test("a synthetic banked descent measures the plane independently of shoulder taper",()=>{
  // Heading +Z, positive crossfall towards -X. The outer rail moves
  // sideways by 2 m, so its edge slope differs from longitudinal grade.
  const strip=terrainPatch("taper","Synthetic",[0,10].map(z=>
    [4+z/5,3,-3,-5].map(offset=>[-offset,8-.08*z+.04*offset,z])),"#888888");
  for (const side of shoulderSlopes([strip],1)) {
    assert.equal(side.faces,2);
    near(side.maxGrade,.08);
    near(side.maxCrossfall,.04);
    near(side.gradeChange.magnitude,0);
    near(side.crossfallChange.magnitude,0);
    near(side.gradeChange.from.grade,-.08);
    near(side.gradeChange.from.crossfall,.04);
  }
});

test("a shoulder crest at a normalized tile join survives a change in tile size",()=>{
  const rows=[0,1,2].map(x=>[5,3,-3,-5].map(z=>[x,x===1 ? .1 : 0,z]));
  const patch=points=>terrainPatch("crest","Synthetic",points,"#888888");
  const split=shoulderSlopes([patch(rows.slice(0,2)),patch(rows.slice(1))],1);
  const whole=shoulderSlopes([patch(rows)],1);
  for (const [i,side] of split.entries()) {
    near(side.gradeChange.magnitude,.2);
    near(side.gradeChange.magnitude,whole[i].gradeChange.magnitude);
    near(side.crossfallChange.magnitude,0);
    assert.deepEqual([side.gradeChange.from.tile,side.gradeChange.to.tile],[0,1]);
    assert.deepEqual([side.gradeChange.from.row,side.gradeChange.to.row],[0,1]);
  }
});

test("the two physical triangles reveal a twisted shoulder and its pavement edge",()=>{
  const patch=terrainPatch("twist","Synthetic",[0,1].map(x=>
    [5,3,-3,-5].map(z=>[x,z===5 ? .1*x : 0,z])),"#888888");
  const [negative,positive]=shoulderSlopes([patch],1);
  near(negative.maxGrade,0);
  near(positive.gradeChange.magnitude,.1);
  near(positive.crossfallChange.magnitude,.05);
  assert.equal(positive.gradeChange.from.triangle,0);
  assert.equal(positive.gradeChange.to.triangle,1);
  const edge=terrainPatch("edge","Synthetic",[0,1].map(x=>
    [5,3,-3,-5].map(z=>[x,z===-5 ? .2 : 0,z])),"#888888");
  const [slope]=shoulderSlopes([edge],1);
  near(slope.crossfallChange.magnitude,.1);
  assert.deepEqual([slope.crossfallChange.from.column,slope.crossfallChange.to.column],[1,2]);
});

test("synthetic Highland wall gaps follow mitered bench length and centerline station separately",()=>{
  const bend={path:[[0,0,0],[10,0,0],[10,0,10]],banks:[0,0,0]};
  const report=wallRuns(surveyStrip(bend,{...controls,read:()=>terrain(2)}));
  // Both sides cross this same plan gap, at different centerline stations.
  const patch=(id,a,b)=>terrainPatch(id,id,[-10,20].map(z=>
    [a,b].map(x=>[x,2,z])),"#888888");
  const ground=[patch("left",-2,2.1),patch("right",2.2,18)];
  const spans=reviewWallSpans(report,ground).filter(s=>s.unknownM>1e-8);
  // The inside gap straddles a station. Both fragments must survive.
  assert.deepEqual(spans.map(s=>s.side),[-1,1,1]);
  for (const [i,span] of spans.entries()) {
    const stretch=span.side===1 ? .5 : 1.5;
    const [x0,x1]=[[2.1,2.2],[2.1,2.1875],[2.1875,2.2]][i];
    assert.equal(span.maxHeightM,null);
    assert.equal(span.missing.length,1);
    const [gap]=span.missing;
    near(gap.fromM,x0/stretch);
    near(gap.toM,x1/stretch);
    near(gap.lengthM,x1-x0);
    near(gap.fromXZ[0],x0);
    near(gap.toXZ[0],x1);
    near(gap.fromXZ[1],5*span.side);
    near(gap.toXZ[1],5*span.side);
  }
});

test("synthetic Soledad wall gaps preserve disjoint intervals and measured endpoints on a descent",()=>{
  const design={path:[[10,8,0],[0,7.2,0]],banks:[5,5]};
  const read=(x,z)=>({kind:"measured",source:"synthetic",datum:"fixture",y:7.2+.08*x+Math.sign(z)*2});
  const report=wallRuns(surveyStrip(design,{...controls,datum:"fixture",read}));
  const before=structuredClone(report);
  const patch=(id,a,b)=>terrainPatch(id,id,[-7,7].map(z=>
    [a,b].map(x=>[x,7.2+.08*x+Math.sign(z)*2,z])),"#888888");
  const ground=[patch("top",5.9,10),patch("bottom",0,5.3),patch("island",5.5,5.7)];
  const spans=reviewWallSpans(report,ground).filter(s=>s.fromM===4);
  assert.deepEqual(spans.map(s=>s.work),["cut","fill"]);
  for (const span of spans) {
    assert.equal(span.maxHeightM,null);
    assert.equal(span.missing.length,2);
    near(span.unknownM,.4);
    for (const [i,gap] of span.missing.entries()) {
      near(gap.fromM,4.1+.4*i);
      near(gap.toM,4.3+.4*i);
      near(gap.lengthM,.2);
      near(gap.fromXZ[0],10-gap.fromM);
      near(gap.toXZ[0],10-gap.toM);
      near(gap.toXZ[1],-5*span.side);
    }
  }
  assert.deepEqual(report,before);
});

test("overlapping layers within the tie-in tolerance individually can disagree with each other",()=>{
  const {proposed}=sculptPreview(flat,[plain],dimensions);
  const layer=(id,y)=>terrainPatch(id,id,[-7,7].map(z=>[0,10].map(x=>[x,y,z])),"#888888");
  const lower=layer("below",-8e-6), upper=layer("above",8e-6);
  for (const surface of [lower,upper]) assert.deepEqual(reviewTieIns(proposed,[surface]),[]);
  const middle=layer("middle",0);
  for (const layers of [[lower,upper],[upper,lower],[middle,lower,upper]]) {
    const issues=reviewTieIns(proposed,layers);
    assert.equal(issues.length,20);
    for (const {conflictAt,unknownM,worst} of issues) {
      near(unknownM,0);
      assert.ok(Math.abs(worst.excessM)<1e-5);
      assert.equal(conflictAt.lower.id,"below");
      assert.equal(conflictAt.upper.id,"above");
      near(conflictAt.upper.y-conflictAt.lower.y,16e-6);
    }
  }
});

test("a wall conflict locates both terrain triangles where overlapping heights disagree",()=>{
  const patch=(id,lo,hi,y)=>terrainPatch(id,id,[-7,7].map(z=>
    [lo,hi].map(x=>[x,y,z])),"#888888");
  const base=patch("base",0,10,2), high=patch("upper",4.125,4.25,3);
  const report=wallRuns(surveyStrip(flat,{...controls,read:terrainReader([base])}));
  const spans=reviewWallSpans(report,[high,base]);
  const blocked=spans.filter(s=>s.conflict);
  assert.equal(blocked.length,2);
  assert.ok(spans.filter(s=>!s.conflict).every(s=>s.conflictAt===null));
  for (const {side,conflictAt,maxHeightM,missing} of blocked) {
    assert.equal(maxHeightM,null);
    assert.deepEqual(missing,[]);
    near(conflictAt.stationM,4.125);
    near(conflictAt.xz[0],4.125);
    near(conflictAt.xz[1],5*side);
    assert.equal(conflictAt.lower.id,"base");
    assert.equal(conflictAt.upper.id,"upper");
    near(conflictAt.lower.y,2);
    near(conflictAt.upper.y,3);
    for (const face of [conflictAt.lower,conflictAt.upper]) {
      assert.equal(face.kind,"terrain");
      assert.ok([0,1].includes(face.triangle));
    }
  }
});

test("a shared wall seam compares both endpoint heights without extending a face over a hole",()=>{
  const patch=(id,a,b,y)=>terrainPatch(id,id,[-8,8].map(z=>
    [a,b].map(x=>[x,y,z])),"#888888");
  const report=wallRuns(surveyStrip(flat,{...controls,read:()=>terrain(2)}));
  const left=patch("west",0,4.25,2);
  const inspect=start=>reviewWallSpans(report,[left,patch("east",start,10,3)])
    .filter(s=>s.fromM===4);
  const joined=inspect(4.25);
  assert.equal(joined.length,2);
  for (const span of joined) {
    near(span.unknownM,0);
    near(span.conflictAt.stationM,4.25);
    assert.equal(span.maxHeightM,null);
  }
  for (const span of inspect(4.3)) {
    near(span.unknownM,.05);
    assert.equal(span.conflictAt,null);
    assert.equal(span.maxHeightM,null);
  }
});

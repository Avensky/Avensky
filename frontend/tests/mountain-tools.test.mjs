import assert from "node:assert/strict";
import test from "node:test";
import { wheelTracks } from "../src/worldBuilder/generation/mountain/tracks.ts";
import { terrainPatch } from "../src/worldBuilder/document/terrainGrid.ts";
import { compareProfileCost } from "../src/worldBuilder/generation/mountain/profileCost.ts";
import { rankProfileCosts } from "../src/worldBuilder/generation/mountain/profileRanking.ts";
import { contourPath, contourReader, terrainReader } from "../src/worldBuilder/generation/mountain/corridor.ts";
import { easeProfile } from "../src/worldBuilder/generation/mountain/profile.ts";
import { shoulderSection } from "../src/worldBuilder/generation/mountain/shoulder.ts";

const terrain = y => ({ kind: "terrain", y });
const missing = { kind: "unsurveyed" };
const point = (x, y, z, ground = terrain(y)) => ({ design: [x,y,z], ground });
const key = (x, y, bankDeg = 0) => ({ design: [x,y,0], bankDeg });
const near = (a,b) => assert.ok(Math.abs(a-b) < 1e-6, `${a} != ${b}`);
const readings = (...ys) => ys.map((y, offsetM) => ({ offsetM, ground: y === null ? missing : terrain(y) }));

test("survey follows the collision diagonal and leaves holes unknown", () => {
  const grid = terrainPatch("ridge", "Ridge", [
    [[0,0,0],[2,2,0]], [[0,2,2],[2,0,2]],
  ], "#888888");
  const sample = terrainReader([grid]);
  assert.deepEqual(sample(1,1), terrain(2));
  assert.deepEqual(sample(0,0), terrain(0));
  assert.deepEqual(sample(3,1), missing);
});

test("global contour choice preserves evidence and avoids an unreachable steep exit", () => {
  const measured = { kind: "measured", source: "synthetic", datum: "test", y: 9.5 };
  const rows = [[point(0,10,0)], [point(10,10,0), point(10,9,0,measured),
    point(10,9,2,terrain(8)), point(10,9,1,missing)], [point(20,8,0)]];
  const original = structuredClone(rows);
  const result = contourPath(rows);
  assert.deepEqual(result.samples[1], rows[1][1]);
  near(result.correctionM2, 5);
  assert.deepEqual(rows, original);
  assert.deepEqual(contourPath([rows[0],[point(10,9,0,missing)],rows[2]]), { blockedRow: 1 });
  assert.deepEqual(contourPath(rows,.04), { blockedRow: 2 });
  assert.throws(() => contourPath([[point(0,10,0,{...measured,datum:""})],rows[2]]), /evidence/);
});

test("synthetic descent preserves pins, eases the sag and interpolates signed banks", () => {
  const keys = [key(0,8), key(50,1,5), key(100,0)];
  const result = easeProfile(keys, 10, .1);
  assert.equal(result.inDescentBand, true);
  near(result.descent, .08);
  assert.deepEqual(result.path[0], keys[0].design);
  assert.deepEqual(result.path.at(-1), keys[2].design);
  near(result.path.find(p => p[0] === 50)[1], 1.3);
  for (let i = 1; i < result.path.length; i++) {
    const [x,y] = result.path[i], [u,v] = result.path[i-1];
    assert.ok(x > u && y < v && (v-y)/(x-u) <= .14 + 1e-8);
    near(result.banks[i], Math.min(x,100-x)*.1);
  }
  assert.throws(() => easeProfile(keys,10,.09), /Abrupt/);
  assert.throws(() => easeProfile([key(0,0),key(1,0,7)],1,10), /bank/);
  assert.throws(() => easeProfile([key(0,0),key(1,.17)],1,1), /steep/);
});

// Independent centered axle check on a symmetric synthetic crest.
// #542 performs the full sliding-wheelbase review.
for (const [name, wheelbase, clearance] of [["low car",2.6,.10],["truck",6,.30]]) {
  test(name + " clears the eased crest and contacts the sharp one", () => {
    const keys = [key(-20,0),key(0,3.2),key(20,0)];
    const { path } = easeProfile(keys,10,.1);
    const height = x => {
      const i = path.findIndex(p => p[0] >= x);
      const [u,v] = path[i-1], [a,b] = path[i];
      return v + (b-v)*(x-u)/(a-u);
    };
    assert.ok(.16 * wheelbase/2 > clearance);
    const intrusion = height(0) - (height(-wheelbase/2) + height(wheelbase/2))/2;
    assert.ok(intrusion > 0 && intrusion < clearance);
  });
}

test("banked pavement ties into both shoulders and back to sampled ground", () => {
  for (const side of [-4,4]) {
    const blend = shoulderSection(1,side,4,readings(1,1,1,1,1,1),.16);
    assert.equal(blend.kind,"blend");
    near(blend.section[0].designY, 1 + side*Math.tan(4*Math.PI/180));
    near(blend.section.at(-1).designY,1);
    const grid = terrainPatch("blend","Blend",[0,1].map(z =>
      blend.section.map(p => [p.offsetM,p.designY,z])), "#888888");
    near(terrainReader([grid])(0,.5).y,blend.section[0].designY);
  }
});

test("cut and fill stay separate across sign changes and gaps block sculpting", () => {
  const result = shoulderSection(0,4,0,readings(-1,1,0),.16);
  near(result.cutM2,.75);
  near(result.fillM2,.25);
  assert.equal(shoulderSection(0,4,0,readings(0,null,0),.16).kind,"unsurveyed");
  assert.equal(shoulderSection(0,4,6,readings(0,0),.08).kind,"revise-bank");
});

test("a short tie-in with acceptable average slope can still need a wall", () => {
  for (const y of [-.14,.14]) {
    const result = shoulderSection(0,4,0,readings(0,y),.16);
    assert.equal(result.kind,"wall-review");
    assert.equal(result.side, y > 0 ? "cut" : "fill");
    near(result.maxGrade,.21);
    assert.equal(shoulderSection(0,4,0,readings(0,0,y),.16).kind,"blend");
  }
});

test("wall review reserves the whole banked shoulder before sizing its face", () => {
  const cut = shoulderSection(2,4,5,readings(2,3,5),.16);
  const fill = shoulderSection(2,-4,5,readings(2,1,0),.16);
  assert.equal(cut.wall.offsetM,2);
  near(cut.wall.topY,5);
  near(cut.wall.bottomY,2 + 5*Math.tan(5*Math.PI/180));
  near(fill.wall.topY,2 - 5*Math.tan(5*Math.PI/180));
  near(fill.wall.bottomY,0);
});

test("midspan collision ridges change the preferred contour and holes block it", () => {
  const patch = terrainPatch("ridge", "Ridge", [0,2,4].map(z =>
    [0,5,10,15,20].map(x => [x, z === 0 && x === 5 ? 2 : 0, z])), "#888888");
  const read = terrainReader([patch]);
  const rows = [[point(0,0,0)], [point(10,0,0),point(10,0,4)], [point(20,0,0)]];
  assert.equal(contourPath(rows).samples[1],rows[1][0]);
  const result = contourPath(rows,.16,{ read, maxStepM: 6 });
  assert.equal(result.samples[1],rows[1][1]);
  near(result.correctionM2,0);
  assert.deepEqual(result.observations[1],point(5,0,2));
  const gap = { read: x => x === 5 ? missing : terrain(0), maxStepM: 6 };
  assert.deepEqual(contourPath(rows,.16,gap),{ blockedRow: 1 });
  assert.throws(() => contourPath(rows,.16,{read,maxStepM:0}),/spacing/);
});

test("opposite corrections split at the ground crossing and preserve survey evidence", () => {
  const rows = [[point(0,0,0,terrain(-1))],[point(4,0,0,terrain(1))]];
  const ground = { kind:"measured", source:"fixture", datum:"test", y:0 };
  const dense = contourPath(rows,.16,{read: () => ground,maxStepM:2});
  near(contourPath(rows).correctionM2,2);
  near(dense.correctionM2,2);
  assert.equal(dense.observations[1].ground,ground);
  assert.equal(dense.samples.length,2);
});

test("Highland synthetic shoulder follows sloped ground beyond the tie-in", () => {
  const beyond = y => ({ offsetM:3, ground:terrain(y) });
  for (const sign of [-1,1]) {
    const data = readings(0,0,.2*sign);
    const blend = shoulderSection(0,4,0,data,.14,beyond(.3*sign));
    assert.equal(blend.kind,"blend");
    near(blend.outgoing,.1*sign);
    near(blend.section[1].designY,.075*sign);
    near(blend.maxGrade,2/15);
    assert.equal(shoulderSection(0,4,0,data,.14).kind,"wall-review");
    assert.equal(shoulderSection(0,4,0,data,.14,beyond(.4*sign)).kind,"revise-tie-in");
  }
  assert.equal(shoulderSection(0,4,0,readings(0,0,0),.16,
    { offsetM:3,ground:missing }).kind,"unsurveyed");
});

test("wheel tracks use the signed perpendicular bank through a bend and reject folds", () => {
  const bend = { path:[[0,0,0],[10,0,0],[10,0,10]], banks:[0,5,0] };
  const [outer,inner] = wheelTracks(bend,2);
  const rise = Math.tan(5*Math.PI/180);
  assert.deepEqual(inner.path[1],[9,rise,1]);
  assert.deepEqual(outer.path[1],[11,-rise,-1]);
  assert.throws(() => wheelTracks(bend,21),/Folded/);
  assert.throws(() => wheelTracks({...bend,banks:[0]},2),/controls/);
});

for (const [name,width,base,clearance] of [["low car",1.6,2.6,.10],["truck",2,6,.30]]) {
  test(name + " bank reversal exposes a crest on only one track", () => {
    const keys = [key(-base/2,0,-6),key(0,0,6),key(base/2,0,-6)];
    const [low,high] = wheelTracks(easeProfile(keys,1,10),width);
    const peak = ({path}) => path.find(p => p[0] === 0)[1] - (path[0][1]+path.at(-1)[1])/2;
    near(peak(high),width*Math.tan(6*Math.PI/180));
    near(peak(low),-peak(high));
    assert.equal(peak(high) > clearance,name === "low car");
  });
}

test("conflicting collision layers block the cheap contour before sculpting",()=>{
  const patch=(id,y,x0,x1,z0,z1)=>terrainPatch(id,id,[z0,z1].map(z=>
    [x0,x1].map(x=>[x,y,z])),"#888888");
  const base=patch("ground",0,0,20,-1,5);
  const buried=patch("lower",-3,4,6,-1,1);
  const rows=[[point(0,0,0)],[point(10,0,0),point(10,0,4)],[point(20,0,0)]];
  for (const pieces of [[base,buried],[buried,base]]) {
    assert.deepEqual(terrainReader(pieces)(5,0),terrain(0));
    const read=contourReader(pieces);
    const survey={read,maxStepM:6};
    assert.equal(contourPath(rows,.16,survey).samples[1],rows[1][1]);
    assert.deepEqual(contourPath([rows[0],[rows[1][0]],rows[2]],.16,survey),{blockedRow:1});
    const sample=read(5,0);
    assert.equal(sample.kind,"unsurveyed");
    assert.ok(!("y" in sample));
    assert.deepEqual(sample.conflictAt.xz,[5,0]);
    assert.equal(sample.conflictAt.lower.id,"lower");
    assert.equal(sample.conflictAt.upper.id,"ground");
    assert.equal(sample.conflictAt.lower.y,-3);
    assert.ok(Number.isInteger(sample.conflictAt.upper.triangle));
    assert.deepEqual(read(5,2),terrain(0));
  }
});

test("point survey distinguishes an empty cell, an agreeing seam and a three-layer conflict",()=>{
  const layer=(id,y)=>terrainPatch(id,id,[[[30,y,0],[34,y,0]],[[30,y,4],[34,y,4]]],"#888888");
  const base=layer("base",0), high=layer("high",.000008), low=layer("low",-.000008);
  const read=contourReader([base,high,low]);
  assert.deepEqual(read(35,2),missing);
  assert.equal(read(32,2).kind,"unsurveyed");
  assert.deepEqual(contourPath([[point(32,0,2,read(32,2))],[point(33,0,2)]]),{blockedRow:0});
  near(contourReader([base,high])(32,2).y,.000008);
  assert.deepEqual(contourReader([base,{...low,solid:false}])(32,2),terrain(0));
});

test("contour spans reject narrow conflicting layers between samples and keep a clear detour",()=>{
  const patch=(id,y,x0,x1,z0,z1)=>terrainPatch(id,id,[z0,z1].map(z=>
    [x0,x1].map(x=>[x,y,z])),"#888888");
  const base=patch("base",0,0,20,-1,5), lens=patch("buried",-2,3.1,3.2,-1,.5);
  const rows=[[point(0,0,0)],[point(10,0,0),point(10,0,4)],[point(20,0,0)]];
  const read=contourReader([base,lens]);
  for (const maxStepM of [100,1,.05]) {
    const result=contourPath(rows,.16,{read,maxStepM});
    assert.equal(result.samples[1],rows[1][1]);
  }
  const review=read.reviewSpan(rows[0][0].design,rows[1][0].design);
  near(review.conflictAt.fraction,.31);
  assert.equal(review.conflictAt.lower.id,"buried");
  near(review.unknownM,0);
});

test("a narrow hole blocks a terrain chord in both directions without inventing ground",()=>{
  const slab=(id,a,b)=>terrainPatch(id,id,[-1,1].map(z=>[[a,0,z],[b,0,z]]),"#888888");
  const rows=[[point(0,0,0)],[point(10,0,0)]];
  const read=contourReader([slab("left",-1,3.1),slab("right",3.2,11)]);
  for (const path of [rows,rows.toReversed()]) {
    assert.deepEqual(contourPath(path,.16,{read,maxStepM:1}),{blockedRow:1});
    const span=read.reviewSpan(path[0][0].design,path[1][0].design);
    near(span.unknownM,.1);
    assert.equal(span.conflictAt,null);
  }
  const continuous=contourReader([slab("left",-1,3.1),slab("right",3.1,11)]);
  near(contourPath(rows,.16,{read:continuous,maxStepM:1}).lengthM,10);
});

test("a narrow synthetic ridge changes contour cost and route even with coarse spacing",()=>{
  const patch=terrainPatch("crest","Crest",[0,1,4].map(z=>
    [0,3.1,3.2,3.3,20].map(x=>[x,x===3.2 && z===0?2:0,z])),"#888888");
  const read=contourReader([patch]);
  const rows=[[point(0,0,0)],[point(10,0,0),point(10,0,4)],[point(20,0,0)]];
  for (const maxStepM of [100,1,.05]) {
    const survey={read,maxStepM};
    for (const endpoints of [[rows[0],rows[2]],[rows[2],rows[0]]]) {
      const direct=contourPath(endpoints,.16,survey);
      near(direct.correctionM2,.2);
      assert.equal(direct.observations.filter(p=>Math.abs(p.design[0]-3.2)<1e-8).length,1);
      near(Math.max(...direct.observations.map(p=>p.ground.y)),2);
    }
    const detour=contourPath(rows,.16,survey);
    assert.equal(detour.samples[1],rows[1][1]);
    near(detour.correctionM2,0);
  }
});

test("synthetic downhill retains a costlier arrival until the next grade is known", () => {
  const rows = [[point(0,.8,0)], [point(10,0,0), point(10,.8,0,terrain(0))],
    [point(20,0,0)], [point(30,-1.6,0)]];
  // At station 20 the cheaper arrival is level. It needs 0.08/m to
  // turn downhill, twice the rate of the descending alternative.
  const survey = {read: () => terrain(0), maxStepM: 2};
  const direct = contourPath(rows,.16,survey);
  assert.equal(direct.samples[1],rows[1][0]);
  for (const [base,clearance,index] of [[2.6,.10,0],[6,.30,1]]) {
    const curve = {halfCurveM: 1, maxGradeChangePerM: 8*clearance/base**2};
    const result = contourPath(rows,.16,survey,curve);
    assert.equal(result.samples[1],rows[1][index]);
    assert.equal(result.observations.length,16);
    near(result.correctionM2,direct.correctionM2 + 8*index);
    const keys = result.samples.map(({design}) => ({design,bankDeg:0}));
    const {path,inDescentBand} = easeProfile(keys,curve.halfCurveM,1);
    assert.ok(inDescentBand);
    const y = x => path.find(p => p[0] === x)[1];
    near(y(20),index ? -.02 : -.04);
    const reverse = contourPath([...rows].reverse(),.16,survey,curve);
    assert.deepEqual(reverse.samples,[...result.samples].reverse());
    near(reverse.correctionM2,result.correctionM2);
  }
});

test("vertical limits use the shorter available tangent on either side of a break", () => {
  const curve = {halfCurveM: 10, maxGradeChangePerM: .04};
  for (const sign of [-1,1]) {
    const rows = [[point(0,0,0)],[point(2,0,0)],[point(12,sign,0)]];
    for (const order of [rows,[...rows].reverse()]) {
      assert.deepEqual(contourPath(order,.16,undefined,curve),{blockedRow:2});
      assert.equal(contourPath(order,.16,undefined,{...curve,maxGradeChangePerM:.05}).lengthM,12);
    }
  }
  const short = [[point(0,0,0)],[point(.005,0,0)]];
  assert.deepEqual(contourPath(short,.16,undefined,curve),{blockedRow:1});
  for (const value of [0,-1,NaN,Infinity]) {
    for (const field of Object.keys(curve))
      assert.throws(()=>contourPath(short,.16,undefined,{...curve,[field]:value}),/curve limit/);
  }
});

test("contour cost matches exhaustive eased profiles across four synthetic cross-sections", () => {
  const rows = [0,.4,-.4,.4,-.4,0].map((y,i) =>
    (i === 0 || i === 5 ? [0] : [-.4,0,.4]).map(h => point(i*10,h,0,terrain(y))));
  const paths = rows.reduce((paths,row) => paths.flatMap(p => row.map(q => [...p,q])),[[]]);
  assert.equal(paths.length,81);
  // Recover grade change independently from the 0.5 m samples around
  // each parabola midpoint. Score the original, uneased row controls.
  for (const halfCurveM of [1,3,5]) {
    const trials = paths.map(samples => {
      const {path} = easeProfile(samples.map(({design}) => ({design,bankDeg:0})),halfCurveM,1);
      const rates = [10,20,30,40].map(x => {
        const y = s => path.find(p => p[0] === s)[1];
        return Math.abs(y(x-.5)-2*y(x)+y(x+.5))/.25;
      });
      return {peak:Math.max(...rates),cost:contourPath(samples.map(p => [p])).correctionM2};
    });
    for (const maxGradeChangePerM of [.005,.015,.03,.08]) {
      const best = Math.min(...trials.filter(t => t.peak <= maxGradeChangePerM+1e-12).map(t => t.cost));
      near(contourPath(rows,.16,undefined,{halfCurveM,maxGradeChangePerM}).correctionM2,best);
    }
  }
});

test("easing a synthetic terrain crest requires cut and its mirror requires fill", () => {
  for (const sign of [-1,1]) {
    const keys = [key(0,0),key(10,sign),key(20,0)];
    const land = terrainPatch("fold","Fold",[-1,1].map(z =>
      keys.map(({design:[x,y]}) => [x,y,z])),"#888888");
    const read = contourReader([land]);
    for (const step of [.1,100]) {
      const result = compareProfileCost(keys,2,1,read,step);
      near(result.linear.correctionM2,0);
      // Trapezoids across the emitted half-metre chords, both sides.
      near(result.deltaM2,.1375);
      near(result.eased.cutM2,sign > 0 ? .1375 : 0);
      near(result.eased.fillM2,sign < 0 ? .1375 : 0);
      near(keys[1].design[1],sign);
      assert.ok(result.eased.observations.every(p => p.ground.kind === "terrain"));
    }
  }
});

test("profile comparison splits signs at terrain breaks and withholds totals across holes", () => {
  const keys = [key(0,0),key(10,0)];
  const ridge = terrainPatch("ridge","Ridge",[-1,1].map(z =>
    [0,3.1,3.2,3.3,10].map(x => [x,x===3.2 ? 1 : -1,z])),"#888888");
  assert.throws(() => compareProfileCost(keys,2,1,terrainReader([ridge]),100),/span evidence/);
  const result = compareProfileCost(keys,2,1,contourReader([ridge]),100);
  near(result.eased.cutM2,.05);
  near(result.eased.fillM2,9.85);
  near(result.deltaM2,0);
  const slab = (id,a,b) => terrainPatch(id,id,[-1,1].map(z=>[[a,0,z],[b,0,z]]),"#888888");
  const read = contourReader([slab("left",-1,3.1),slab("right",3.2,11)]);
  assert.deepEqual(compareProfileCost(keys,2,1,read,100),{blocked:"linear",row:1});
});

// Assumed 8% Soledad-style descent, entirely synthetic collision terrain.
const downhill = (id,y,bank=2) => ({id,keys:[key(0,1.6),key(10,y,bank),key(20,0)]});
const slopeReader = () => contourReader([terrainPatch("hill","Hill",[-2,2].map(z =>
  [[0,1.6,z],[10,1.5,z],[20,0,z]]),"#888888")]);
const limit = {halfCurveM:5,maxGradeChangePerM:.02};

test("easing reverses the linear ranking on a banked downhill for both vehicle screens", () => {
  const options = [downhill("match",1.5),downhill("raised",1.54)];
  const original = structuredClone(options);
  for (const [base,width,clearance] of [[2.6,1.6,.10],[6,2,.30]]) {
    const curve = {...limit,maxGradeChangePerM:8*clearance/base**2};
    for (const spacing of [.1,100]) {
      const {linearOrder,ranked,blocked}=rankProfileCosts(options,curve,.25,slopeReader(),spacing);
      assert.deepEqual(blocked,[]);
      assert.deepEqual(linearOrder,["match","raised"]);
      assert.deepEqual(ranked.map(r=>r.id),["raised","match"]);
      const [best,other]=ranked.map(r=>r.cost);
      near(best.linear.correctionM2,.4);
      near(other.linear.correctionM2,0);
      near(best.eased.correctionM2,.53058379);
      near(other.eased.correctionM2,.58625);
      near(best.eased.cutM2+best.eased.fillM2,best.eased.correctionM2);
      assert.ok(best.eased.observations.every(p=>p.ground.kind==="terrain"));
      near(best.profile.descent,.08);
      const tracks=wheelTracks(best.profile,width);
      assert.deepEqual(tracks.map(t=>t.offsetM),[-width/2,width/2]);
      assert.ok(tracks.every(t=>t.path.length===best.profile.path.length));
    }
  }
  assert.deepEqual(options,original);
});

test("a tighter curve or roll limit blocks only the affected profiles before ranking", () => {
  const options=[downhill("sharp",1.54),downhill("steep",1.61),downhill("abrupt",1.5,3),
    downhill("smooth",1.5),downhill("tie",1.5)];
  const result=rankProfileCosts(options,{...limit,maxGradeChangePerM:.014},.25,slopeReader(),1);
  assert.deepEqual(result.blocked,[
    {id:"sharp",blocked:"controls",row:2},{id:"steep",blocked:"controls",row:2},
    {id:"abrupt",blocked:"roll",row:1},
  ]);
  assert.deepEqual(result.linearOrder,["smooth","tie"]);
  assert.deepEqual(result.ranked.map(r=>r.id),result.linearOrder);
});

test("Highland-style terrain gaps cannot win as zero earthwork or produce partial totals", () => {
  const slab=(id,a,b)=>terrainPatch(id,id,[-2,2].map(z=>[[a,0,z],[b,0,z]]),"#888888");
  const read=contourReader([slab("left",-1,3.1),slab("right",3.2,21)]);
  const options=[downhill("a",1.5),downhill("b",1.54)];
  assert.deepEqual(rankProfileCosts(options,limit,.25,read,100),{
    linearOrder:[],ranked:[],blocked:options.map(({id})=>({id,blocked:"linear",row:1})),
  });
  const b=options[1];
  assert.throws(()=>rankProfileCosts([b,b],limit,.25,read,1),/distinct/);
  for (const end of [key(20,.1),key(20,0,1),key(21,0)]) {
    b.keys[2]=end;
    assert.throws(()=>rankProfileCosts(options,limit,.25,read,1),/endpoints/);
  }
});

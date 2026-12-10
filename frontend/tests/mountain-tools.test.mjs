import assert from "node:assert/strict";
import test from "node:test";
import { terrainPatch } from "../src/worldBuilder/document/terrainGrid.ts";
import { contourPath, terrainReader } from "../src/worldBuilder/generation/mountain/corridor.ts";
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

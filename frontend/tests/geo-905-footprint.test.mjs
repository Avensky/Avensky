import assert from "node:assert/strict";
import test from "node:test";
import { landSurvey } from "../src/worldBuilder/generation/landSurvey.ts";
import { terrainPatch } from "../src/worldBuilder/document/terrainGrid.ts";
import { compareFootprints, reviewFootprint } from "../scripts/905-footprint.mjs";

function synthetic(id, left, right, y = () => 0) {
  return terrainPatch(id,id,[0,10].map(z=>[left,right].map(x=>[x,y(x),z])),"#444444","terrain-grid","firm");
}

test("synthetic tilted pavement changes owner inside the footprint in either direction", () => {
  const flat = synthetic("flat",0,10), slope = synthetic("slope",2,12,x=>(x-4)/10);
  const a = compareFootprints(flat,slope), b = compareFootprints(slope,flat);
  assert.deepEqual(a.otherMinusRampM,[-.2,.6]);
  assert.deepEqual(b.otherMinusRampM,[-.6,.2]);
  assert.deepEqual(a.extremaXZ.map(([x])=>x),[2,10]);
  assert.equal(a.rampOnlyM2,20);
  assert.equal(a.commonM2,80);
  assert.equal(a.otherAboveM2,59.999);
  assert.equal(a.otherBelowM2,19.999);
  assert.equal(a.tiedM2,.002);
  assert.equal(a.otherAboveM2,b.otherBelowM2);
  assert.equal(a.otherBelowM2,b.otherAboveM2);
});

test("synthetic shared edge, reversed winding and rotated coincident decks", () => {
  const a = synthetic("a",0,10), b = synthetic("b",20,10);
  assert.equal(compareFootprints(a,b).otherMinusRampM,null);
  b.position[0] -= 10;
  b.yaw = 45;
  assert.ok(Math.abs(compareFootprints(a,b).commonM2-200*(Math.SQRT2-1))<1e-6);
  b.yaw = 90;
  assert.equal(compareFootprints(a,b).tiedM2,100);
  b.position[1] = 6;
  assert.equal(compareFootprints(a,b).otherAboveM2,100);
  b.solid = false;
  assert.throws(()=>compareFootprints(a,b),/Invalid pavement/);
});

test("synthetic folded ribbon cannot double count the same surface", () => {
  const a = synthetic("a",0,10);
  a.terrain.points.push(...a.terrain.points.slice(0,2));
  assert.throws(()=>compareFootprints(a,synthetic("b",0,5)),/Overlapping faces/);
  assert.throws(()=>reviewFootprint([]),/Expected one traffic ribbon/);
});

test("generated connector area partitions independently of GPS ray density", async () => {
  const { binationalRoads } = await import("../src/worldBuilder/roads/binationalRoads.ts");
  const { objects } = binationalRoads();
  const r = reviewFootprint(objects);
  assert.ok(r.rampM2>0);
  assert.ok(Math.abs(r.commonM2+r.rampOnlyM2-r.rampM2)<2e-6);
  assert.ok(Math.abs(r.otherAboveM2+r.otherBelowM2+r.tiedM2-r.commonM2)<2e-6);
  assert.ok(r.commonM2<=761.365 && r.otherAboveM2<=756.992);
  if (r.otherMinusRampM) {
    const [ramp,other] = [r.ramp,r.other].map(id=>landSurvey(objects.filter(o=>o.id===id)));
    for (const [i,[x,z]] of r.extremaXZ.entries()) {
      const delta = other(x,z)-ramp(x,z);
      assert.ok(Math.abs(delta-r.otherMinusRampM[i])<1e-6);
    }
    assert.ok(r.otherMinusRampM[0]>=-.002 && r.otherMinusRampM[1]<=.1311);
  }
});

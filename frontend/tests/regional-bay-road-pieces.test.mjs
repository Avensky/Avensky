import assert from "node:assert/strict";
import test from "node:test";
import { generateBayRoad } from "../src/worldBuilder/roads/bayRoadPieces.ts";
import { buildDrivingMap } from "../src/navigation/lanes/drivingLanes.ts";
import { emptyLayout, parseLayout } from "../src/worldBuilder/document/layoutDocument.ts";

const guide = [[0,3,0],[0,3.6,10],[0,4,20],[0,4.1,30],[0,4,40],[0,3.6,50]];
function make(profile, extra = {}) {
  const result = generateBayRoad({ id:"probe", profile, guide, ...extra });
  parseLayout({...emptyLayout("binational_practice"),objects:result.objects});
  return result;
}

test("a GPS trace cannot authorize a default lane count or shoulder taper", () => {
  for (const profile of [undefined,"toString","freeway","auto",2]) {
    assert.throws(() => make(profile), /Confirm the road section/);
  }
  assert.throws(() => make("i5Link"),/shoulder/);
  assert.throws(() => make("i5Through",{guide:[[0,1,0],[0,1,1],[1,1,1]]}),/folds/);
  assert.throws(() => make("i5Through",{guide:[[0,1,0],[0,2,0]]}),/duplicate/);
});

test("a four-lane Strand and five-lane bridge have different splits on the same footprint", () => {
  for (const [profile, reverse, forward] of [["strand",2,2], ["coronado",2,3],
    ["i5Through",0,4], ["i5Auxiliary",0,6], ["sr54Feed",0,2]]) {
    const {objects,lanes} = make(profile);
    assert.equal(lanes.length,reverse+forward);
    assert.deepEqual(lanes.map(l=>l.points[0][2]), [...Array(reverse).fill(50),...Array(forward).fill(0)]);
    assert.ok(lanes.every(l=>Math.abs(l.points[3][1]-(l.points[0][2]===0 ? 4.1 : 4))<1e-6));
    const traffic = objects.filter(o => o.terrain?.traffic === "one-way");
    assert.equal(traffic.length, lanes.length);
    const graph = buildDrivingMap(objects);
    assert.deepEqual(new Set(graph.lanes.map(l => l.road)),new Set(lanes.map(l=>l.id)));
    const stripes = objects.filter(o=>o.name==="Road marking");
    assert.ok(stripes.every(o=>!o.solid && !o.terrain.traffic));
    assert.equal(stripes.filter(o=>o.color==="#e4b638").length,reverse ? 2 : 1);
    assert.equal(new Set(stripes.filter(o=>o.id.includes("dash")).map(o=>o.id.split("-")[2])).size,
      forward-1+Math.max(0,reverse-1));
  }
});

test("dash phase crosses the cut between pieces without restarting the pattern", () => {
  const { objects }=make("i5Through",{startStation:11.5});
  const line=objects.find(o=>o.id==="probe-dash-1-0");
  assert.equal(line.size[2],1.5);
  assert.ok(line.position[1] > 3 && line.position[1] < 3.03);
});

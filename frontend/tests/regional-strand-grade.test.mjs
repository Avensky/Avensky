import test from "node:test";
import assert from "node:assert/strict";
import { estimateStrandGrade } from "../src/worldBuilder/roads/strandGrade.ts";
import { buildBaySector } from "../src/worldBuilder/roads/baySector.ts";
import trace from "../src/worldBuilder/roads/strandTrace.json" with { type: "json" };

test("the SR-75 estimate preserves its measured ends, grades, lane joins and support", () => {
  const { qa, stations, sections, sectionGround, gaps } = estimateStrandGrade();
  assert.deepEqual(gaps, []);
  assert.equal(qa.continuous, true);
  assert.ok(qa.lengthM > 12210 && qa.lengthM < 12230);
  assert.equal(qa.coveredM, qa.lengthM);
  assert.deepEqual([qa.forward, qa.backward, qa.widthM], [2, 2, 19]);
  assert.deepEqual([stations[0].x, stations[0].z], trace.at(-1));
  assert.deepEqual([stations.at(-1).x, stations.at(-1).z], trace[0]);
  assert.deepEqual(estimateStrandGrade([...trace].reverse()).stations, stations);
  assert.ok(qa.maxGradePct > 1 && qa.maxGradePct <= qa.limitPct);
  let last = null;
  for (const [i, section] of sections.entries()) {
    assert.equal(section.profile, "strand");
    assert.equal(section.structure, "road");
    const built = buildBaySector([section], sectionGround[i]);
    const road = built.inventory[0];
    assert.equal(road.lanes.length, 4);
    assert.ok(built.roadTriangles.indices.length > 0);
    if (last) assert.ok(Math.abs(last.endStation - section.startStation) < 1e-6);
    for (let j = 0; j < 4; j++) {
      const points = road.lanes[j].points;
      if (last) {
        const a = last.lanes[j].points.at(j < 2 ? 0 : -1);
        const b = points.at(j < 2 ? -1 : 0);
        assert.ok(Math.hypot(...a.map((v, k) => v - b[k])) < .001);
      }
      for (let k = 1; k < points.length; k++) {
        const [x, y, z] = points[k], [u, v, w] = points[k-1];
        assert.ok(100 * Math.abs(y - v) <= qa.limitPct * Math.hypot(x - u, z - w) + 1e-6);
      }
    }
    last = road;
  }
  assert.ok(Math.abs(last.endStation - qa.lengthM) < 1e-6);
});

test("water and explicit bridge openings never receive road or support triangles", () => {
  const ocean = estimateStrandGrade([[-5000, 11000], [-5000, 11200]]);
  assert.equal(ocean.sections.length, 0);
  assert.equal(ocean.ground.indices.length, 0);
  assert.equal(ocean.qa.coveredM, 0);
  assert.equal(ocean.gaps[0].toM, 200);
  const opening = { fromM: 1020, toM: 1070, reason: "protected span" };
  const { gaps, qa, sections, ground, stations } = estimateStrandGrade(undefined, [opening]);
  assert.equal(qa.continuous, false);
  assert.equal(gaps.length, 1);
  assert.ok(gaps[0].fromM <= opening.fromM && gaps[0].toM >= opening.toM);
  assert.ok(Math.abs(qa.lengthM - qa.coveredM - gaps[0].toM + gaps[0].fromM) < 1e-6);
  assert.equal(ground.positions.length, 6 * stations.length);
  assert.equal(ground.indices.length, 6 * (stations.length - 2));
  assert.ok(sections.every(s => s.startStation < opening.fromM || s.startStation > opening.toM));
  for (let i = 0; i < ground.indices.length; i += 3) {
    const d = ground.indices.slice(i, i+3).map(k => stations[Math.floor(k / 2)].distanceM);
    assert.ok(Math.max(...d) <= opening.fromM || Math.min(...d) >= opening.toM);
  }
});

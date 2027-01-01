import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import grid from "../src/worldBuilder/roads/coronadoStreetGrid.json" with { type: "json" };
import data from "../src/worldBuilder/roads/coronadoStreetGrades.json" with { type: "json" };
import { roadGradeAt, roadGradeBreaks, roadGradeSources, roadGradeSpans, roadNavd88At } from "../src/worldBuilder/roads/coronadoStreetGrades.ts";

test("sampling stations belong to the original graph and in native plan metres", () => {
  const source = new URL("../src/worldBuilder/roads/coronadoStreetGrid.json", import.meta.url);
  assert.equal(createHash("sha256").update(readFileSync(source)).digest("hex"), data.source.networkSha256);
  assert.equal(Object.keys(data.edges).length, grid.roads.length);
  for (const {tlid, points} of grid.roads) {
    let length = 0;
    for (let i = 1; i < points.length; i++)
      length += Math.hypot(points[i][0]-points[i-1][0], points[i][1]-points[i-1][1]);
    assert.ok(Math.abs(length*100-data.edges[tlid].lengthCm) <= .5000001);
  }
});

test("round-tripped controls keep their datum and never fill the interior of holds", () => {
  for (const [id, {spans, holds, lengthCm, cohorts}] of Object.entries(data.edges)) {
    const tlid = Number(id), breaks = new Set(roadGradeBreaks(tlid));
    assert.deepEqual(roadGradeSources(tlid).map(it => it.source), cohorts);
    assert.deepEqual(roadGradeSpans(tlid), spans.map(span => [span[0][0]/100, span.at(-1)[0]/100]));
    const coverage = [...spans.map(span => [span[0][0],span.at(-1)[0]]), ...holds.map(h => h.slice(0,2))]
      .sort((a,b) => a[0]-b[0]);
    let position = 0;
    for (const [first,last] of coverage) {
      assert.equal(first, position, "intervals partition an edge without cuts or overlaps");
      assert.ok(last > first);
      position = last;
    }
    assert.equal(position, lengthCm);
    for (const span of spans) for (const [s,z] of span) {
      assert.ok(breaks.has(s/100));
      assert.ok(Math.abs(roadNavd88At(tlid,s/100) - z/100) < 1e-7);
      assert.ok(Math.abs(roadGradeAt(tlid,s/100,2) - (z/100-2)) < 1e-7);
    }
    for (const [a,b] of holds) {
      assert.equal(roadNavd88At(tlid,(a+b)/200),undefined);
      assert.equal(roadGradeAt(tlid,(a+b)/200,0),undefined);
    }
    for (const station of [-.01,NaN,Infinity,lengthCm/100 + .01])
      assert.equal(roadNavd88At(tlid,station),undefined);
    assert.equal(roadGradeAt(tlid,0,NaN),undefined);
  }
  assert.equal(roadNavd88At(-1,0),undefined);
});

test("shared surveyed ground nodes use one quantized height", () => {
  const nodes = new Map(), duplicates = new Set();
  for (const {tlid,from,to} of grid.roads) {
    for (const [node,station] of [[from,0],[to,data.edges[tlid].lengthCm/100]]) {
      const y = roadNavd88At(tlid,station);
      if (y === undefined) continue;
      if (nodes.has(node)) {
        duplicates.add(node);
        assert.equal(y,nodes.get(node),String(node));
      }
      nodes.set(node,y);
    }
  }
  assert.equal(nodes.size,data.statistics.sharedOrTerminalSurfaceNodes);
  assert.equal(duplicates.size,data.statistics.matchingSharedGroundNodes);
  assert.ok(duplicates.size>0);
});

test("both bare-earth sources have positive overlap checks and structural exclusions", () => {
  assert.equal(data.reference.vertical,"EPSG:5703");
  assert.equal(data.source.county.vertical,"EPSG:6360");
  assert.ok(data.statistics.surfaceKmBySource.county > 0);
  assert.ok(data.statistics.countyOverlapStations > 0);
  assert.ok(data.statistics.countyOverlapAbsP95M < data.source.transitionReviewToleranceM);
  assert.ok(data.statistics.fitToDemMaxM <= .09);
  assert.ok(data.statistics.heldKmByReason["crossing-review"] > 0);
  for (const id of Object.keys(data.source.structureReviewPointsEPSG6340))
    assert.ok(data.statistics.heldKmByReason["structure:"+id] > 0);
});

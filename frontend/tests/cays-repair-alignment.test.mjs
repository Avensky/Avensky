import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import grid from "../src/worldBuilder/roads/coronadoStreetGrid.json" with { type: "json" };
import { buildCaysAlignment } from "../src/worldBuilder/roads/caysNorthAlignment.ts";
import { buildCaysRepairAlignment } from "../src/worldBuilder/roads/caysRepairAlignment.ts";
import pinnedSurvey from "../src/worldBuilder/roads/caysRepairSurvey.json" with { type: "json" };

const survey = buildCaysRepairAlignment(grid);
const previous = buildCaysAlignment(grid);
const heading = (a, b) => Math.atan2(b[0] - a[0], b[1] - a[1]);

test("northbound survey starts on both prior driver guides with matching tangent", () => {
  const first = survey.spans[0];
  for (const key of ["points", "innerLane", "outerLane"]) {
    const old = previous[key];
    const start = first[key];
    assert.deepEqual(start[0], old.at(-1));
    assert.ok(Math.abs(heading(old.at(-2), old.at(-1)) - heading(start[0], start[1])) < 0.005);
  }
  const incomingId = previous.from;
  assert.equal(buildCaysRepairAlignment({ roads: grid.roads.filter(road => road.tlid !== incomingId) }), undefined);
  const shifted = grid.roads.map(road => road.tlid !== incomingId ? road : {
    ...road, points: road.points.map(([x, z]) => [x + 0.5, z]),
  });
  assert.equal(buildCaysRepairAlignment({ roads: shifted }), undefined);
});

test("350 at-grade rows preserve distinct crossing holds and local route chainages", () => {
  assert.deepEqual(survey.holds, [
    { source: "57 0332L", southZ: 10158, northZ: 10018 },
    { source: "57 0333", southZ: 9584, northZ: 9446 },
  ]);
  const limits = survey.spans.map(span => [
    span.rows[0].z, span.rows.at(-1).z, span.rows.length, span.startM, span.endM,
  ]);
  assert.deepEqual(limits, [
    [10336, 10158, 90, 0, 185.114],
    [10018, 9584, 218, 330.348, 781.667],
    [9446, 9364, 42, 925.416, 1013.386],
  ]);
  for (let i = 0; i < survey.holds.length; i++) {
    const gap = survey.holds[i];
    assert.equal(survey.spans[i].rows.at(-1).z, gap.southZ);
    assert.equal(survey.spans[i + 1].rows[0].z, gap.northZ);
  }
});

test("two full northbound lanes stay smooth, with independent shoulder controls at the checkpoint", () => {
  for (const [spanIndex, span] of survey.spans.entries()) {
    assert.equal(span.shoulderEdge?.length ?? 0, spanIndex === 2 ? span.rows.length : 0);
    for (let i = 0; i < span.rows.length; i++) {
      const row = span.rows[i];
      const previousRow = span.rows[Math.max(0, i - 1)];
      const nextRow = span.rows[Math.min(span.rows.length - 1, i + 1)];
      const slope = (nextRow.dividerX - previousRow.dividerX) / (nextRow.z - previousRow.z);
      const crossSectionScale = Math.hypot(1, slope);
      const laneWidth = (row.eastX - row.westX) / (2 * crossSectionScale);
      assert.ok(laneWidth > 3.25 && laneWidth < 4.0);
      assert.ok(row.westX < span.innerLane[i][0] && span.innerLane[i][0] < row.dividerX);
      assert.ok(row.dividerX < span.outerLane[i][0] && span.outerLane[i][0] < row.eastX);
      if (span.shoulderEdge) {
        const width = (row.shoulderX - row.eastX) / crossSectionScale;
        assert.ok(width > 2 && width < 3.85);
        assert.deepEqual(span.shoulderEdge[i], [row.shoulderX, row.z]);
      } else assert.equal(row.shoulderX, null);
      if (i > 0) {
        assert.equal(previousRow.z - row.z, 2);
        assert.ok(previousRow.stationM < row.stationM);
      }
      if (i > 0 && i < span.rows.length - 1) {
        const incoming = heading(span.points[i - 1], span.points[i]);
        const outgoing = heading(span.points[i], span.points[i + 1]);
        assert.ok(Math.abs(incoming - outgoing) < 0.011, `Sharp vertex at Z ${row.z}`);
      }
    }
  }
  const bay = survey.spans[2];
  assert.ok(bay.p95EdgeResidualM < 0.06);
  const mid = bay.rows.find(row => row.z === 9420);
  assert.deepEqual([mid.westX, mid.dividerX, mid.eastX, mid.shoulderX], [2159.016, 2162.727, 2166.438, 2169.673]);
});

test("image manifest, CRS, resolution, picks and source route are reproducible", () => {
  assert.equal(survey.source.sourcePixelM, 0.6);
  assert.equal(survey.source.crs, "EPSG:6340");
  assert.equal(survey.source.images.length, 4);
  assert.ok(survey.source.images.every(image => /^[a-f0-9]{64}$/.test(image.sha256)));
  const manifest = JSON.parse(readFileSync(new URL("../../scripts/gis/cays-repair-imagery.json", import.meta.url)));
  assert.deepEqual(survey.source.images, manifest);
  const route = readFileSync(new URL("../src/worldBuilder/roads/strandNorth.json", import.meta.url));
  assert.equal(createHash("sha256").update(route).digest("hex"), survey.source.routeSha256);
  for (const span of pinnedSurvey.spans) {
    assert.equal(span.picks.length, span.sections.length);
    assert.equal(span.picks[0][0], span.sections[0][0]);
    assert.equal(span.picks.at(-1)[0], span.sections.at(-1)[0]);
    assert.ok(span.p95EdgeResidualM < survey.source.sourcePixelM);
  }
});

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { geometrySha256, measureProfile, screenDesignedTunnel } from "../screen-designed-tunnel.mjs";

const conceptPath = new URL("../fixtures/la-jolla-shores-tunnel.concept.json", import.meta.url);
const concept = () => JSON.parse(readFileSync(conceptPath, "utf8"));
const codes = (report, field) => report[field].map(v => v.code);

// All "verified" values below are synthetic unit-test evidence. They do not
// describe La Jolla, actual roads, real terrain, or an authentic source survey.
function suppliedScreen() {
  const input = concept();
  const evidence = { kind: "verified", source: "synthetic unit-test evidence", date: "2026-01-01", complete: true };
  for (const key of ["frame", "route", "terrain", "protectedRoads", "topology", "obstacles", "exclusions"])
    Object.assign(input[key], evidence);
  input.id = "synthetic-tunnel-screen";
  input.route.samples = [[0, 0, 0], [10, .896, 0], [20, 1.792, 0], [30, 2.688, 0]];
  input.route.sourceElevationsM = [0, 3.2, 6.4, 9.6];
  input.design.portalTransitionLengthM = 8;
  input.terrain.samples = input.route.samples.map(([x, y, z], i) => {
    const worldY = y + 6.4 + (i === 0 || i === 3 ? 0 : 4.2);
    return { at: [x, z], worldY, sourceElevationM: worldY / .28, sampledHalfWidthM: 6 };
  });
  input.protectedRoads.roads = [0, 3].map((index, i) => {
    const [x, y] = input.route.samples[index], baseline = [[x, y, -15], [x, y, 15]];
    return { id: "fixed-" + i, widthM: 6, thicknessM: .5, baseline, current: structuredClone(baseline), baselineSha256: geometrySha256(baseline) };
  });
  input.topology.attachments = [0, 3].map((routeIndex, i) => ({
    routeIndex, roadId: "fixed-" + i, segmentIndex: 0, fraction: .5,
    allowedConnection: true, directions: ["in", "out"], junctionRadiusM: 9,
  }));
  return input;
}
function obstruction(kind, minY = 0, maxY = 12) {
  return { id: "independent-" + kind, kind, polygon: [[14.99, -2], [15.01, -2], [15.01, 2], [14.99, 2]], minY, maxY };
}

test("the shipped fixture remains an explicit concept and demonstrates 4% source -> 8.96% game grade", () => {
  const input = concept(), report = screenDesignedTunnel(input);
  assert.equal(report.status, "concept");
  assert.equal(report.geometryViolations.length, 0);
  assert.equal(report.runtimeReady, false);
  assert.equal(report.constructionReady, false);
  assert.equal(report.protectedGeometryUnchanged, null);
  assert.equal(input.geographicLocation, null);
  for (const key of ["frame", "route", "terrain"]) {
    assert.equal(input[key].kind, "illustrative");
    assert.equal(input[key].source, null);
    assert.equal(input[key].date, null);
  }
  assert.equal(report.measurements.profile.gradeMultiplier, 2.24);
  for (const s of report.measurements.profile.segments) {
    assert.equal(s.sourceGradePercent, 4);
    assert.equal(s.worldGradePercent, 8.96);
  }
  assert.ok(codes(report, "evidenceGaps").includes("endpoint-attachment-missing"));
});

test("a complete supplied synthetic profile can be screened without implying construction/runtime approval", () => {
  const input = suppliedScreen(), before = JSON.stringify(input), report = screenDesignedTunnel(input);
  assert.equal(report.status, "screened", JSON.stringify(report, null, 2));
  assert.deepEqual(report.evidenceGaps, []);
  assert.deepEqual(report.geometryViolations, []);
  assert.equal(report.protectedGeometryUnchanged, true);
  assert.equal(report.runtimeReady, false);
  assert.equal(report.constructionReady, false);
  assert.equal(JSON.stringify(input), before, "screening must never move source geometry");
});

test("profile measurement handles descending grades and explicit elevation offsets", () => {
  const input = suppliedScreen();
  input.frame.sourceElevationOffsetM = 100;
  input.frame.worldElevationOffsetM = 20;
  const points = [[0, 20, 0], [10, 19.104, 0]];
  const profile = measureProfile(points, input.frame);
  assert.equal(profile.segments[0].sourceGradePercent, -4);
  assert.equal(profile.segments[0].worldGradePercent, -8.96);
  assert.throws(() => measureProfile([[0, 0, 0], [0, 1, 0]], input.frame), /distinct horizontal/);
  assert.throws(() => measureProfile(points, { ...input.frame, horizontalScale: 0 }), /positive scales/);
});

test("an oversteep compressed profile is a numerical violation rather than a missing-evidence label", () => {
  const input = suppliedScreen();
  input.route.samples[1][1] = 5;
  input.route.sourceElevationsM[1] = 5 / .28;
  const report = screenDesignedTunnel(input);
  assert.equal(report.status, "needs-review");
  assert.ok(codes(report, "geometryViolations").includes("world-grade-exceeded"));
  assert.ok(codes(report, "geometryViolations").includes("source-grade-exceeded"));
});

test("insufficient earth cover, bore headroom and portal headroom are measured separately", () => {
  const input = suppliedScreen();
  input.terrain.samples[1].worldY = input.route.samples[1][1] + 6.4 + .25;
  input.terrain.samples[1].sourceElevationM = input.terrain.samples[1].worldY / .28;
  let report = screenDesignedTunnel(input);
  assert.equal(report.status, "needs-review");
  assert.ok(codes(report, "geometryViolations").includes("insufficient-cover"));
  assert.equal(report.measurements.cover.find(c => c.index === 1).worldCoverM, .25);
  const low = suppliedScreen();
  low.design.clearanceM = 4;
  low.design.portalClearancesM[0] = 3.5;
  report = screenDesignedTunnel(low);
  assert.ok(codes(report, "geometryViolations").includes("insufficient-headroom"));
  assert.ok(codes(report, "geometryViolations").includes("insufficient-portal-headroom"));
});

test("a road structure cannot be treated as carveable earth", () => {
  const input = suppliedScreen();
  input.obstacles.features = [obstruction("road")];
  const roadReport = screenDesignedTunnel(input);
  assert.equal(roadReport.status, "needs-review");
  assert.ok(codes(roadReport, "geometryViolations").includes("protected-road-obstacle"));
  input.obstacles.features = [obstruction("earth")];
  const earthReport = screenDesignedTunnel(input);
  assert.equal(earthReport.status, "screened", JSON.stringify(earthReport.geometryViolations));
  assert.ok(earthReport.measurements.encounters.some(e => e.classification === "earth-design-cut"));
  input.terrain.kind = "unknown";
  input.terrain.samples[1] = null;
  assert.notEqual(screenDesignedTunnel(input).status, "screened", "an earth obstacle cannot replace unknown terrain evidence");
});

test("an independent elevated road above the roof does not become a false at-grade crossing", () => {
  const input = suppliedScreen();
  input.obstacles.features = [obstruction("road", 20, 21)];
  assert.equal(screenDesignedTunnel(input).status, "screened");
  input.obstacles.features[0].minY = 7;
  assert.ok(codes(screenDesignedTunnel(input), "geometryViolations").includes("protected-road-obstacle"));
});

test("a thin exclusion between profile samples is detected by continuous segment geometry", () => {
  const input = suppliedScreen();
  input.exclusions.features = [{ ...obstruction("exclusion"), allHeights: true }];
  const report = screenDesignedTunnel(input);
  assert.ok(codes(report, "geometryViolations").includes("exclusion-intersection"));
  assert.equal(report.status, "needs-review");
});

test("moving the current mainline or replacing its pinned baseline is rejected", () => {
  const moved = suppliedScreen();
  moved.protectedRoads.roads[0].current[0][0] += 1;
  let report = screenDesignedTunnel(moved);
  assert.equal(report.protectedGeometryUnchanged, false);
  assert.ok(codes(report, "geometryViolations").includes("protected-road-moved"));
  const replaced = suppliedScreen();
  replaced.protectedRoads.roads[0].baseline[0][0] += 1;
  replaced.protectedRoads.roads[0].current = structuredClone(replaced.protectedRoads.roads[0].baseline);
  report = screenDesignedTunnel(replaced);
  assert.equal(report.protectedGeometryUnchanged, false);
  assert.ok(codes(report, "geometryViolations").includes("protected-baseline-changed"));
});

test("endpoint attachment checks exact segment/fraction/elevation instead of snapping the mainline", () => {
  const input = suppliedScreen();
  input.topology.attachments[0].fraction = .6;
  const before = JSON.stringify(input.protectedRoads), report = screenDesignedTunnel(input);
  assert.ok(codes(report, "geometryViolations").includes("attachment-mismatch"));
  assert.equal(JSON.stringify(input.protectedRoads), before);
  const unknown = suppliedScreen();
  unknown.topology.attachments[0].allowedConnection = false;
  assert.ok(codes(screenDesignedTunnel(unknown), "evidenceGaps").includes("topology-unverified"));
});

test("another fixed road crossing the middle of the bore is checked outside endpoint exceptions", () => {
  const input = suppliedScreen(), baseline = [[15, 3, -15], [15, 3, 15]];
  input.protectedRoads.roads.push({
    id: "fixed-middle", widthM: 6, thicknessM: .5,
    baseline, current: structuredClone(baseline), baselineSha256: geometrySha256(baseline),
  });
  const report = screenDesignedTunnel(input);
  assert.ok(report.geometryViolations.some(v => v.code === "protected-road-conflict" && v.roadId === "fixed-middle"));
  assert.equal(report.protectedGeometryUnchanged, true, "conflict discovery never authorizes moving the road");
});

test("an enlarged attachment exception cannot hide a later segment of the same protected road", () => {
  const input = suppliedScreen(), road = input.protectedRoads.roads[0];
  road.baseline.push([15, 1.344, 15], [15, 1.344, -15]);
  road.current = structuredClone(road.baseline);
  road.baselineSha256 = geometrySha256(road.baseline);
  input.topology.attachments[0].junctionRadiusM = 14;
  let report = screenDesignedTunnel(input);
  assert.ok(report.geometryViolations.some(v => v.code === "protected-road-conflict" && v.roadSegment === 2));
  input.topology.attachments[0].junctionRadiusM = 40;
  report = screenDesignedTunnel(input);
  assert.equal(report.status, "needs-review");
  assert.ok(codes(report, "geometryViolations").includes("invalid-attachment"));
  assert.ok(report.geometryViolations.some(v => v.code === "protected-road-conflict" && v.roadSegment === 2));
});

test("adjacent portal exceptions cannot establish cover for an entire zero-cover bore", () => {
  const input = suppliedScreen();
  input.design.portalIndices = [1, 2];
  input.design.portalTransitionLengthM = 2;
  for (const i of [1, 2]) {
    input.terrain.samples[i].worldY = input.route.samples[i][1] + 6.4;
    input.terrain.samples[i].sourceElevationM = input.terrain.samples[i].worldY / .28;
  }
  const report = screenDesignedTunnel(input);
  assert.equal(report.status, "needs-review");
  assert.ok(codes(report, "evidenceGaps").includes("tunnel-interior-sample-missing"));
  assert.ok(codes(report, "geometryViolations").includes("insufficient-interpolated-cover"));
  input.design.portalTransitionLengthM = 6;
  assert.ok(codes(screenDesignedTunnel(input), "geometryViolations").includes("portal-transitions-consume-bore"));
});

test("thin cover between a portal and an adequate interior sample is checked at the transition boundary", () => {
  const input = suppliedScreen();
  input.design.portalTransitionLengthM = 2;
  const report = screenDesignedTunnel(input);
  assert.ok(report.measurements.cover.filter(c => !c.portal).every(c => c.worldCoverM >= c.requiredM));
  assert.ok(codes(report, "geometryViolations").includes("insufficient-interpolated-cover"));
});

test("unknown terrain, missing topology, narrow samples, sparse survey and mismatched datums fail closed", () => {
  const cases = [
    input => { input.terrain.samples[1] = null; },
    input => { delete input.topology; },
    input => { input.terrain.samples[1].sampledHalfWidthM = 2; },
    input => { input.design.maxTerrainSampleSpacingM = 5; },
    input => { input.terrain.sourceVerticalDatum = "unconverted-other-datum"; },
    input => { delete input.frame.worldVerticalDatum; },
    input => { input.obstacles.complete = false; },
  ];
  for (const change of cases) {
    const input = suppliedScreen();
    change(input);
    const report = screenDesignedTunnel(input);
    assert.equal(report.status, "needs-review");
    assert.ok(report.evidenceGaps.length);
  }
});

test("inconsistent source elevations and malformed route/obstacle geometry never pass", () => {
  const input = suppliedScreen();
  input.route.sourceElevationsM[1] += 1;
  assert.ok(codes(screenDesignedTunnel(input), "geometryViolations").includes("route-elevation-transform-mismatch"));
  input.route.samples[1][0] = NaN;
  assert.ok(codes(screenDesignedTunnel(input), "geometryViolations").includes("invalid-profile"));
  const bad = suppliedScreen();
  bad.exclusions.features = [{ id: "self-crossing", allHeights: true, polygon: [[1, 1], [3, 3], [1, 3], [3, 1]] }];
  assert.ok(codes(screenDesignedTunnel(bad), "geometryViolations").includes("invalid-exclusion-or-obstacle"));
  const emptyRoad = suppliedScreen();
  emptyRoad.protectedRoads.roads[0].baseline[1] = [...emptyRoad.protectedRoads.roads[0].baseline[0]];
  assert.ok(codes(screenDesignedTunnel(emptyRoad), "geometryViolations").includes("invalid-protected-road"));
});

test("CLI emits a concept report and a strict gate rejects unscreened input", () => {
  const script = fileURLToPath(new URL("../screen-designed-tunnel.mjs", import.meta.url));
  const run = (...args) => spawnSync(process.execPath, [script, fileURLToPath(conceptPath), ...args], { encoding: "utf8" });
  const basic = run();
  assert.equal(basic.status, 0, basic.stderr);
  assert.equal(JSON.parse(basic.stdout).status, "concept");
  const strict = run("--require-screened");
  assert.equal(strict.status, 2);
  assert.equal(JSON.parse(strict.stdout).runtimeReady, false);
  const overwrite = run("--output", fileURLToPath(conceptPath));
  assert.equal(overwrite.status, 1);
  assert.match(overwrite.stderr, /must not overwrite/);
  const missingOutput = run("--output", "--require-screened");
  assert.equal(missingOutput.status, 1);
  assert.match(missingOutput.stderr, /Use input.json/);
});

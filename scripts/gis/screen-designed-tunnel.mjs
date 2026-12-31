#!/usr/bin/env node
/**
 * Offline geometric screen for a fictional game connector. No network, map edits,
 * terrain carving, asset fitting, or real-world engineering approval occurs here.
 *
 * All route / road coordinates are [x,y,z] in one named world-metre frame.
 * Polygon coordinates are [x,z]. Dataset provenance is {kind,source,date};
 * kind is verified, illustrative, or unknown. "Verified" is supplied evidence,
 * not a claim that this program has authenticated a survey.
 *
 * terrain.samples align one-for-one with route.samples. Each holds {at:[x,z],
 * worldY, sourceElevationM, sampledHalfWidthM}. worldY is the MINIMUM earth
 * surface over that cross-section; bridges/roads/buildings must be independent
 * obstacles, never terrain samples. Between samples this screen assumes linear
 * profiles, and refuses screened status when the declared spacing budget fails.
 *
 * protectedRoads.roads hold independent baseline/current polylines, widthM,
 * baselineSha256 and optionally thicknessM. topology.attachments bind both
 * route endpoints to baseline segmentIndex/fraction, directions:["in","out"],
 * and an explicitly reviewed junctionRadiusM. Only that short endpoint reach
 * against the referenced baseline segment is exempt; other segments remain
 * obstacles. Each exemption must be shorter than half the entire route.
 * design.portalTransitionLengthM explicitly bounds where thin portal cover is
 * allowed; the intervening bore requires continuous minimum-cover evidence.
 *
 * obstacles.features and exclusions.features are independent polygon prisms.
 * An exclusion may use allHeights:true. Inventories require complete:true before
 * the result can be screened. Empty verified inventories mean a source review
 * found none, rather than the program assuming an empty area.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const EPS = 1e-7;
const finite = value => typeof value === "number" && Number.isFinite(value);
const point = (value, length) => Array.isArray(value) && value.length === length && value.every(finite);
const positive = value => finite(value) && value > 0;
const near = (a, b) => Math.abs(a - b) <= EPS;
const distanceXZ = (a, b) => Math.hypot(b[0] - a[0], b[2] - a[2]);
const interpolate = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const rounded = value => Number(value.toFixed(10));
const xz = p => [p[0], p[2]];

function validFrame(frame) {
  return frame && typeof frame.id === "string" && frame.id.length > 0
    && frame.units === "m" && frame.upAxis === "y"
    && positive(frame.horizontalScale) && positive(frame.verticalScale)
    && finite(frame.sourceElevationOffsetM) && finite(frame.worldElevationOffsetM);
}
function validLine(samples) {
  return Array.isArray(samples) && samples.length >= 2 && samples.every(p => point(p, 3));
}

/** Hash the independently pinned baseline; this does not authenticate its source. */
export function geometrySha256(samples) {
  if (!validLine(samples)) throw new TypeError("A road needs at least two finite [x,y,z] samples.");
  return createHash("sha256").update(JSON.stringify(samples)).digest("hex");
}

/** Source lengths use the unscaled local plane, not a geodesic-distance claim. */
export function measureProfile(samples, frame) {
  if (!validFrame(frame)) throw new TypeError("An explicit metric frame and positive scales are required.");
  if (!validLine(samples)) throw new TypeError("A route needs at least two finite [x,y,z] samples.");
  let station = 0;
  const segments = samples.slice(1).map((b, index) => {
    const a = samples[index], run = distanceXZ(a, b), rise = b[1] - a[1];
    if (run <= EPS) throw new TypeError("Route samples must have distinct horizontal positions.");
    const worldGrade = rise / run;
    const sourceGrade = (rise / frame.verticalScale) / (run / frame.horizontalScale);
    const result = {
      index, startStationM: rounded(station), worldRunM: rounded(run),
      sourceRunM: rounded(run / frame.horizontalScale),
      worldRiseM: rounded(rise), sourceRiseM: rounded(rise / frame.verticalScale),
      worldGrade: rounded(worldGrade), sourceGrade: rounded(sourceGrade),
      worldGradePercent: rounded(worldGrade * 100), sourceGradePercent: rounded(sourceGrade * 100),
    };
    station += run;
    return result;
  });
  return {
    sourceHorizontalBasis: "unscaled-local-plane",
    gradeMultiplier: rounded(frame.verticalScale / frame.horizontalScale),
    worldLengthM: rounded(station), sourceLengthM: rounded(station / frame.horizontalScale),
    maxAbsWorldGrade: Math.max(...segments.map(s => Math.abs(s.worldGrade))),
    maxAbsSourceGrade: Math.max(...segments.map(s => Math.abs(s.sourceGrade))),
    segments,
  };
}

function distancePointSegment(p, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1], length2 = dx * dx + dz * dz;
  const t = length2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / length2)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz);
}
const cross = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
function segmentsTouch(a, b, c, d) {
  const abC = cross(a, b, c), abD = cross(a, b, d);
  const cdA = cross(c, d, a), cdB = cross(c, d, b);
  if (abC * abD < 0 && cdA * cdB < 0) return true;
  return distancePointSegment(a, c, d) <= EPS || distancePointSegment(b, c, d) <= EPS
    || distancePointSegment(c, a, b) <= EPS || distancePointSegment(d, a, b) <= EPS;
}
function segmentDistance(a, b, c, d) {
  return segmentsTouch(a, b, c, d) ? 0 : Math.min(
    distancePointSegment(a, c, d), distancePointSegment(b, c, d),
    distancePointSegment(c, a, b), distancePointSegment(d, a, b),
  );
}
function validPolygon(polygon) {
  if (!Array.isArray(polygon) || polygon.length < 3 || !polygon.every(p => point(p, 2))) return false;
  const p = polygon.length > 3 && polygon[0].every((v, i) => near(v, polygon.at(-1)[i])) ? polygon.slice(0, -1) : polygon;
  if (p.length < 3) return false;
  const area = p.reduce((sum, a, i) => sum + a[0] * p[(i + 1) % p.length][1] - a[1] * p[(i + 1) % p.length][0], 0);
  if (Math.abs(area) <= EPS) return false;
  for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) {
    if (j === i + 1 || i === 0 && j === p.length - 1) continue;
    if (segmentsTouch(p[i], p[(i + 1) % p.length], p[j], p[(j + 1) % p.length])) return false;
  }
  return true;
}
function inside(p, polygon) {
  let result = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[j], b = polygon[i];
    if (distancePointSegment(p, a, b) <= EPS) return true;
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) result = !result;
  }
  return result;
}
function touchesPolygon(a, b, halfWidth, polygon) {
  if (inside(xz(a), polygon) || inside(xz(b), polygon)) return true;
  return polygon.some((p, i) => segmentDistance(xz(a), xz(b), p, polygon[(i + 1) % polygon.length]) <= halfWidth + EPS);
}
function verticalOverlap(a, b, low, high, roofRise) {
  return Math.min(a[1], b[1]) <= high + EPS && Math.max(a[1], b[1]) + roofRise >= low - EPS;
}

/**
 * A screened result means only that the supplied profile and inventories passed
 * this bounded screen. It never implies located real portals, fitted collision,
 * structural design, parcel permission, installation, or a runtime-ready map.
 */
export function screenDesignedTunnel(input) {
  const report = {
    schemaVersion: 1, id: input?.id ?? null, status: "needs-review",
    scope: "offline-supplied-profile-and-inventory-screen",
    fictional: input?.fictional === true, constructionReady: false, runtimeReady: false,
    protectedGeometryUnchanged: null,
    measurements: { profile: null, cover: [], encounters: [] },
    evidenceGaps: [], geometryViolations: [],
    assumptions: [
      "Terrain profiles are piecewise linear between supplied cross-sections.",
      "Obstacle intersections use conservative swept horizontal and vertical envelopes.",
      "Supplied verified provenance is recorded, not independently authenticated.",
      "No real portal location is inferred from illustrative metric samples.",
    ],
  };
  const gap = (code, path, detail) => report.evidenceGaps.push({ code, path, detail });
  const violation = (code, path, detail, values = {}) => report.geometryViolations.push({ code, path, detail, ...values });
  let illustrative = false;
  const proof = (data, path, inventory = false) => {
    if (data?.kind === "illustrative") illustrative = true;
    const date = data?.date;
    const dated = typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date)
      && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;
    if (data?.kind !== "verified" || typeof data?.source !== "string" || !data.source.trim() || !dated)
      gap("unverified-evidence", path, "Supply verified source identity and an explicit YYYY-MM-DD snapshot/review date.");
    if (inventory && data?.complete !== true) gap("incomplete-inventory", path, "Coverage must be explicitly complete for the screened route envelope.");
  };
  const finish = () => {
    report.status = report.geometryViolations.length ? "needs-review"
      : report.evidenceGaps.length ? illustrative ? "concept" : "needs-review" : "screened";
    return report;
  };
  if (!input || typeof input !== "object" || input.schemaVersion !== 1 || input.fictional !== true) {
    violation("invalid-input", "", "Use schemaVersion:1 and fictional:true for a designed game connector.");
    return finish();
  }
  const frame = input.frame, route = input.route, design = input.design;
  proof(frame, "frame"); proof(route, "route");
  if (!validFrame(frame)) {
    violation("invalid-frame", "frame", "Supply a named Y-up metre frame, positive scales and explicit source/world elevation offsets.");
    return finish();
  }
  for (const name of ["sourceVerticalDatum", "worldVerticalDatum"])
    if (typeof frame[name] !== "string" || !frame[name].trim()) gap("unknown-vertical-datum", "frame." + name, "An explicit datum is required; do not mix ellipsoidal and orthometric elevations.");
  const samples = route?.samples;
  try { report.measurements.profile = measureProfile(samples, frame); }
  catch (error) { violation("invalid-profile", "route.samples", error.message); return finish(); }
  const profile = report.measurements.profile;
  if (!design || design.twoWay !== true || design.lanes !== 2
    || !["widthM", "clearanceM", "minimumHeadroomM", "roofThicknessM", "minimumCoverM", "maxWorldGrade", "maxTerrainSampleSpacingM"].every(key => positive(design[key]))) {
    violation("invalid-design", "design", "Supply a two-way two-lane design and positive metric width, clearance, cover, roof, grade and sampling limits.");
    return finish();
  }
  const half = design.widthM / 2 + design.roofThicknessM, roofRise = design.clearanceM + design.roofThicknessM;
  const portals = design.portalIndices;
  const validPortals = Array.isArray(portals) && portals.length === 2 && portals.every(Number.isInteger)
    && portals[0] >= 0 && portals[1] < samples.length && portals[0] < portals[1];
  if (!validPortals) violation("invalid-portals", "design.portalIndices", "Supply two ordered route-sample indices for the designed tunnel mouths.");
  const stations = [...profile.segments.map(s => s.startStationM), profile.worldLengthM];
  const transition = design.portalTransitionLengthM;
  let coveredInterval;
  if (validPortals) {
    if (portals[1] - portals[0] < 2)
      gap("tunnel-interior-sample-missing", "design.portalIndices", "The bore needs at least one independent interior earth cross-section; two portal exceptions cannot establish cover.");
    const tunnelLength = stations[portals[1]] - stations[portals[0]];
    if (!finite(transition) || transition < 0)
      gap("portal-transition-unspecified", "design.portalTransitionLengthM", "Specify the finite portal-transition reach where reduced earth cover is intentional.");
    else if (2 * transition >= tunnelLength - EPS)
      violation("portal-transitions-consume-bore", "design.portalTransitionLengthM", "Portal transition allowances must leave an interior bore with full earth cover.");
    else coveredInterval = [stations[portals[0]] + transition, stations[portals[1]] - transition];
  }
  if (design.clearanceM + EPS < design.minimumHeadroomM)
    violation("insufficient-headroom", "design.clearanceM", "The designed bore is lower than its required vehicle envelope.", { availableM: design.clearanceM, requiredM: design.minimumHeadroomM });
  if (!Array.isArray(design.portalClearancesM) || design.portalClearancesM.length !== 2 || !design.portalClearancesM.every(positive))
    gap("unknown-portal-headroom", "design.portalClearancesM", "Both designed portal openings need explicit headroom.");
  else design.portalClearancesM.forEach((value, i) => {
    if (value + EPS < design.minimumHeadroomM) violation("insufficient-portal-headroom", "design.portalClearancesM." + i, "A portal opening is lower than the required vehicle envelope.", { availableM: value, requiredM: design.minimumHeadroomM });
  });
  for (const segment of profile.segments) {
    if (Math.abs(segment.worldGrade) > design.maxWorldGrade + EPS)
      violation("world-grade-exceeded", "route.samples." + segment.index, "The compressed world profile exceeds the chosen game grade limit.", { actual: segment.worldGrade, limit: design.maxWorldGrade });
    if (design.maxSourceGrade !== undefined && (!positive(design.maxSourceGrade) || Math.abs(segment.sourceGrade) > design.maxSourceGrade + EPS))
      violation("source-grade-exceeded", "route.samples." + segment.index, "The unscaled local-plane grade exceeds the declared source-profile limit.", { actual: segment.sourceGrade, limit: design.maxSourceGrade });
    if (segment.worldRunM > design.maxTerrainSampleSpacingM + EPS)
      gap("terrain-sampling-too-sparse", "route.samples." + segment.index, "Add terrain cross-sections before treating the interpolated profile as screened.");
  }
  const fromSource = value => (value - frame.sourceElevationOffsetM) * frame.verticalScale + frame.worldElevationOffsetM;
  const elevations = route.sourceElevationsM;
  if (!Array.isArray(elevations) || elevations.length !== samples.length || !elevations.every(finite))
    gap("unknown-source-elevations", "route.sourceElevationsM", "Source elevations are needed to cross-check the world profile and vertical transform.");
  else elevations.forEach((value, i) => {
    if (!near(fromSource(value), samples[i][1])) violation("route-elevation-transform-mismatch", "route.sourceElevationsM." + i, "Source and world elevations disagree under the declared offsets/scales.");
  });
  const aligned = (data, path) => {
    if (data?.frameId !== frame.id) gap("frame-mismatch", path + ".frameId", "This dataset must identify the same metric frame as the route.");
    if (data?.worldVerticalDatum !== frame.worldVerticalDatum || typeof data?.worldVerticalDatum !== "string")
      gap("datum-mismatch", path + ".worldVerticalDatum", "Supply a matching explicit world vertical datum.");
  };
  const terrain = input.terrain;
  proof(terrain, "terrain", true); aligned(terrain, "terrain");
  if (terrain?.surfaceKind !== "earth-minimum-cross-section")
    gap("terrain-surface-unknown", "terrain.surfaceKind", "Use minimum earth-surface heights across the bore; road decks and buildings belong in obstacles.");
  if (terrain?.sourceVerticalDatum !== frame.sourceVerticalDatum || typeof terrain?.sourceVerticalDatum !== "string")
    gap("datum-mismatch", "terrain.sourceVerticalDatum", "Source terrain elevations need the frame's explicit source datum or a reviewed conversion.");
  if (!Array.isArray(terrain?.samples) || terrain.samples.length !== samples.length)
    gap("terrain-profile-incomplete", "terrain.samples", "Provide one independent earth cross-section per route sample.");
  samples.forEach((p, i) => {
    const t = terrain?.samples?.[i];
    if (!t || !finite(t.worldY) || !point(t.at, 2) || !near(t.at[0], p[0]) || !near(t.at[1], p[2])) {
      gap("terrain-sample-unknown", "terrain.samples." + i, "A finite earth sample must match this route position exactly.");
      return;
    }
    if (!finite(t.sampledHalfWidthM) || t.sampledHalfWidthM + EPS < half)
      gap("terrain-cross-section-too-narrow", "terrain.samples." + i, "Earth coverage must span the full outer tunnel width.");
    if (!finite(t.sourceElevationM)) gap("terrain-source-elevation-unknown", "terrain.samples." + i, "An independent source elevation is required.");
    else if (!near(fromSource(t.sourceElevationM), t.worldY))
      violation("terrain-elevation-transform-mismatch", "terrain.samples." + i, "Terrain source and world elevations disagree under the declared transform.");
    if (!validPortals || i < portals[0] || i > portals[1]) return;
    const cover = t.worldY - p[1] - roofRise, portal = portals.includes(i);
    const inTransition = coveredInterval && (stations[i] < coveredInterval[0] || stations[i] > coveredInterval[1]);
    const minimum = portal || inTransition ? 0 : design.minimumCoverM;
    report.measurements.cover.push({ index: i, worldCoverM: rounded(cover), requiredM: minimum, portal });
    if (cover + EPS < minimum) violation("insufficient-cover", "terrain.samples." + i, "The earth surface does not cover the outside roof to the declared minimum.", { availableM: rounded(cover), requiredM: minimum });
  });
  // Under the declared piecewise-linear model, the minimum on a clipped
  // segment occurs at an end. This also checks the full-cover boundary between
  // a thin portal sample and the next measured interior cross-section.
  if (coveredInterval) for (const segment of profile.segments) {
    const start = Math.max(segment.startStationM, coveredInterval[0]);
    const end = Math.min(segment.startStationM + segment.worldRunM, coveredInterval[1]);
    if (end < start - EPS) continue;
    const i = segment.index, ta = terrain?.samples?.[i], tb = terrain?.samples?.[i + 1];
    if (!finite(ta?.worldY) || !finite(tb?.worldY)) continue;
    const cover = station => {
      const t = (station - segment.startStationM) / segment.worldRunM;
      return ta.worldY + (tb.worldY - ta.worldY) * t - (samples[i][1] + (samples[i + 1][1] - samples[i][1]) * t) - roofRise;
    };
    const available = Math.min(cover(start), cover(end));
    if (available + EPS < design.minimumCoverM)
      violation("insufficient-interpolated-cover", "terrain.samples." + i, "The bore lacks continuous minimum cover outside the explicitly bounded portal transitions.", { availableM: rounded(available), requiredM: design.minimumCoverM, intervalM: [rounded(start), rounded(end)] });
  }

  const protectedRoads = input.protectedRoads, topology = input.topology;
  proof(protectedRoads, "protectedRoads", true); aligned(protectedRoads, "protectedRoads");
  proof(topology, "topology", true);
  const roads = Array.isArray(protectedRoads?.roads) ? protectedRoads.roads : [];
  const roadMap = new Map(), usableRoads = [];
  if (!roads.length) gap("protected-road-baselines-missing", "protectedRoads.roads", "Independent protected road baselines are required for exact endpoint attachments.");
  let unchanged = roads.length ? true : null;
  for (const [index, road] of roads.entries()) {
    const path = "protectedRoads.roads." + index;
    if (!road || typeof road.id !== "string" || !road.id || roadMap.has(road.id)
      || !validLine(road.baseline) || !validLine(road.current)
      || road.baseline.slice(1).some((p, i) => distanceXZ(road.baseline[i], p) <= EPS)
      || !positive(road.widthM)
      || road.thicknessM !== undefined && !positive(road.thicknessM)) {
      violation("invalid-protected-road", path, "Use unique IDs, independent finite baseline/current polylines and positive dimensions.");
      unchanged = false; continue;
    }
    roadMap.set(road.id, road); usableRoads.push(road);
    if (typeof road.baselineSha256 !== "string" || !/^[a-f0-9]{64}$/.test(road.baselineSha256))
      gap("road-baseline-hash-missing", path + ".baselineSha256", "Pin the independently reviewed baseline digest.");
    else if (geometrySha256(road.baseline) !== road.baselineSha256) {
      violation("protected-baseline-changed", path, "The supplied protected baseline no longer matches its pinned digest.");
      unchanged = false;
    }
    if (JSON.stringify(road.baseline) !== JSON.stringify(road.current)) {
      violation("protected-road-moved", path, "The current mainline differs from its protected baseline. Move the connector, never the mainline.");
      unchanged = false;
    }
  }
  report.protectedGeometryUnchanged = unchanged;
  const attachments = Array.isArray(topology?.attachments) ? topology.attachments : [], allowed = [];
  for (const endpoint of [0, samples.length - 1]) {
    const list = attachments.filter(a => a?.routeIndex === endpoint);
    if (list.length !== 1) {
      gap("endpoint-attachment-missing", "topology.attachments", "Exactly one explicit protected-road attachment is required at route index " + endpoint + ".");
      continue;
    }
    const a = list[0], road = roadMap.get(a.roadId), path = "topology.attachments." + endpoint;
    if (!road || !Number.isInteger(a.segmentIndex) || a.segmentIndex < 0 || a.segmentIndex >= road.baseline.length - 1
      || !finite(a.fraction) || a.fraction < 0 || a.fraction > 1 || !positive(a.junctionRadiusM)
      || a.junctionRadiusM > 40 || a.junctionRadiusM >= profile.worldLengthM / 2 - EPS) {
      violation("invalid-attachment", path, "Identify a baseline segment and fraction, plus a reviewed junction radius of at most 40 m and strictly less than half the route length.");
      continue;
    }
    const expected = interpolate(road.baseline[a.segmentIndex], road.baseline[a.segmentIndex + 1], a.fraction);
    if (!expected.every((v, i) => near(v, samples[endpoint][i]))) {
      violation("attachment-mismatch", path, "The connector endpoint must equal the referenced baseline position, including elevation.", { expected, actual: samples[endpoint] });
      continue;
    }
    if (a.allowedConnection !== true || !Array.isArray(a.directions) || !["in", "out"].every(d => a.directions.includes(d))) {
      gap("topology-unverified", path, "Both legal directions need explicit reviewed connectivity at this level.");
      continue;
    }
    allowed.push(a);
  }
  if (attachments.some(a => !a || ![0, samples.length - 1].includes(a.routeIndex)))
    violation("unexpected-attachment", "topology.attachments", "This bounded screen only admits two endpoint junctions.");

  // Remove only the reviewed endpoint junction reach from this road's collision
  // check. Trimming a temporary query segment does not move any source geometry.
  for (const road of usableRoads) for (const segment of profile.segments) {
    for (let j = 1; j < road.baseline.length; j++) {
      let lo = 0, hi = 1;
      for (const a of allowed.filter(a => a.roadId === road.id && a.segmentIndex === j - 1)) {
        if (a.routeIndex === 0) lo = Math.max(lo, (a.junctionRadiusM - segment.startStationM) / segment.worldRunM);
        else hi = Math.min(hi, (profile.worldLengthM - a.junctionRadiusM - segment.startStationM) / segment.worldRunM);
      }
      lo = Math.max(0, lo); hi = Math.min(1, hi);
      if (hi <= lo) continue;
      const a = interpolate(samples[segment.index], samples[segment.index + 1], lo);
      const b = interpolate(samples[segment.index], samples[segment.index + 1], hi);
      const c = road.baseline[j - 1], d = road.baseline[j];
      if (segmentDistance(xz(a), xz(b), xz(c), xz(d)) > half + road.widthM / 2 + EPS) continue;
      if (!verticalOverlap(a, b, Math.min(c[1], d[1]) - (road.thicknessM ?? .5), Math.max(c[1], d[1]), roofRise)) continue;
      violation("protected-road-conflict", "route.samples." + segment.index, "The connector envelope intersects a fixed road outside its reviewed endpoint junction.", { roadId: road.id, roadSegment: j - 1, conservativeEnvelope: true });
    }
  }

  for (const key of ["obstacles", "exclusions"]) {
    const data = input[key];
    proof(data, key, true); aligned(data, key);
    if (!Array.isArray(data?.features)) {
      gap("inventory-features-missing", key + ".features", "Supply the independent polygon inventory, including an explicit empty list when reviewed.");
      continue;
    }
    const ids = new Set();
    data.features.forEach((feature, index) => {
      const path = key + ".features." + index;
      if (!feature || typeof feature.id !== "string" || !feature.id || ids.has(feature.id) || !validPolygon(feature.polygon)) {
        violation("invalid-exclusion-or-obstacle", path, "Supply a unique ID and a finite, simple nonzero-area [x,z] polygon.");
        return;
      }
      ids.add(feature.id);
      const allHeights = key === "exclusions" && feature.allHeights === true;
      if (!allHeights && (!finite(feature.minY) || !finite(feature.maxY) || feature.minY > feature.maxY)) {
        gap("obstacle-height-unknown", path, "A physical obstacle needs a known vertical range; exclusions may explicitly cover all heights.");
        return;
      }
      if (key === "obstacles" && !["road", "rail", "building", "utility", "water", "earth"].includes(feature.kind)) {
        gap("obstacle-kind-unknown", path, "Classify the structure independently; do not infer earth from its height.");
        return;
      }
      for (const segment of profile.segments) {
        const a = samples[segment.index], b = samples[segment.index + 1];
        if (!touchesPolygon(a, b, half, feature.polygon)) continue;
        if (!allHeights && !verticalOverlap(a, b, feature.minY, feature.maxY, roofRise)) continue;
        const classification = key === "exclusions" ? "exclusion" : feature.kind === "earth" ? "earth-design-cut" : "structural-or-water-obstacle";
        report.measurements.encounters.push({ id: feature.id, segment: segment.index, classification, conservativeEnvelope: true });
        if (classification === "earth-design-cut") continue; // Does not supply terrain evidence.
        violation(key === "exclusions" ? "exclusion-intersection" : feature.kind === "road" ? "protected-road-obstacle" : "obstacle-intersection", path, "The route envelope intersects an independent " + (key === "exclusions" ? "exclusion" : feature.kind) + "; terrain carving cannot remove this conflict.", { segment: segment.index, conservativeEnvelope: true });
      }
    });
  }
  return finish();
}

function main(args) {
  if (!args.length || args.includes("--help")) {
    process.stdout.write("Usage: node screen-designed-tunnel.mjs input.json [--output report.json] [--require-screened]\n");
    return;
  }
  const inputPath = args[0];
  let outputPath, requireScreened = false;
  if (inputPath.startsWith("--")) throw new TypeError("Place the input JSON path first.");
  for (let i = 1; i < args.length; i++) {
    if (args[i] === "--output" && outputPath === undefined && args[i + 1] && !args[i + 1].startsWith("--"))
      outputPath = args[++i];
    else if (args[i] === "--require-screened" && !requireScreened) requireScreened = true;
    else throw new TypeError("Use input.json [--output report.json] [--require-screened].");
  }
  if (outputPath && resolve(inputPath) === resolve(outputPath))
    throw new TypeError("The report must not overwrite its source input.");
  const report = screenDesignedTunnel(JSON.parse(readFileSync(inputPath, "utf8")));
  const json = JSON.stringify(report, null, 2) + "\n";
  if (outputPath) writeFileSync(outputPath, json); else process.stdout.write(json);
  if (requireScreened && report.status !== "screened") process.exitCode = 2;
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { main(process.argv.slice(2)); }
  catch (error) { process.stderr.write(String(error.message) + "\n"); process.exitCode = 1; }
}

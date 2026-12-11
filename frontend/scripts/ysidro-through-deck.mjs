// Source-only trial for the through movement at Chaparral. The side exit is a separate movement.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { terrainPatch, validateTerrain } from "../src/worldBuilder/document/terrainGrid.ts";
import { railEdge } from "../src/worldBuilder/generation/linkCurves.ts";
import { sampleExitTrace } from "./ysidro-port-movement.mjs";
import { landSurvey } from "../src/worldBuilder/generation/landSurvey.ts";

const mapPath = "avenlab-server/src/assets/blocks/binational_practice_colliders.json";
const ids = ["bi-internacional-deck-1", "bi-aeropuerto-deck-0"];
const mix = (a, b, t) => a.map((value, i) => value + t * (b[i] - value));
const midpoint = row => mix(...row, 0.5);
const width = ([a,b]) => Math.hypot(b[0]-a[0], b[2]-a[2]);

// These generated ribbons are axis-aligned objects with normalized world-oriented rows.
function worldRows(object) {
  assert.ok(object?.solid && object.piece === "terrain-grid" && object.yaw === 0
    && object.terrain.columns === 2 && object.terrain.surface === "firm", "expected an unrotated pavement ribbon");
  validateTerrain(object.terrain);
  const points = object.terrain.points.map(p => p.map((n,i) => object.position[i] + n*object.size[i]));
  return points.filter((_,i) => i%2 === 0).map((a,i) => [a,points[2*i+1]]);
}

export function fitThroughDeck(incoming, outgoing) {
  const rows = [worldRows(incoming),worldRows(outgoing)];
  const ends = [rows[0].at(-1),rows[1][0]];
  const [a,b] = ends.map(midpoint);
  assert.ok(Math.hypot(...a.map((n,i) => n-b[i])) < 0.002, "distinct deck pins");
  assert.ok(Math.abs(width(ends[0])-width(ends[1])) < 0.002, "width transition requires a taper");
  const pin = mix(a,b,0.5);
  const centerline = [midpoint(rows[0].at(-2)),pin,midpoint(rows[1][1])];
  const flat = [rows[0].at(-2), ...ends, rows[1][1]].flat().every(p => Math.abs(p[1]-pin[1]) < 0.002);
  assert.ok(flat, "expected a level landing");
  const span = width(ends[0]);
  const seam = [-1,1].map(side => railEdge(centerline,1,side,span));
  for (const row of ends) {
    const across = [row[0][0]-row[1][0],row[0][2]-row[1][2]];
    assert.ok(across[0]*(seam[0][0]-seam[1][0]) + across[1]*(seam[0][2]-seam[1][2]) > 0,
      "reversed edge order");
    // Refuse a sharp turn that would extend the miter past its adjacent row.
    assert.ok(seam.every((p,i) => Math.hypot(p[0]-row[i][0],p[2]-row[i][2]) <
      Math.min(...[centerline[0],centerline[2]].map(q => Math.hypot(q[0]-pin[0],q[2]-pin[2])))),
    "incompatible deck row or tangent");
  }
  rows[0][rows[0].length-1] = seam;
  rows[1][0] = seam;
  const pavement = [incoming,outgoing].map((original,i) => {
    const object = terrainPatch(original.id,original.name,rows[i],original.color,"terrain-grid","firm");
    object.terrain.traffic = original.terrain.traffic;
    validateTerrain(object.terrain);
    return {...original, position:object.position, size:object.size, terrain:object.terrain};
  });
  return {seam, pavement};
}

// Probe each side of the proposed joint separately. The two sample lines exclude
// the shared edge itself, where two touching triangles legitimately meet.
export function screenThroughDeck(pavement, seam) {
  const surveys = pavement.map(o => landSurvey([o]));
  const [[x,,z],[u,,w]] = seam;
  const length = width(seam), dx = (z-w)/length, dz = (u-x)/length;
  const result = {samples:0, missing:0, doubleSupport:0, wrongHeight:0};
  for (let i=1; i<100; i++) {
    const p = mix(...seam,i/100);
    for (const distance of [-0.02,0.02]) {
      const hits = surveys.map(at => at(p[0]+dx*distance,p[2]+dz*distance)).filter(Number.isFinite);
      result.samples++;
      if (!hits.length) result.missing++;
      if (hits.length === 2) result.doubleSupport++;
      if (hits.some(y => Math.abs(y-p[1]) > 0.005)) result.wrongHeight++;
    }
  }
  return result;
}

if (import.meta.main) {
  assert.ok(process.argv[2], "supply the World Core checkout");
  const root = resolve(process.argv[2]);
  const git = (...args) => execFileSync("git",["-C",root,...args],{encoding:"utf8",maxBuffer:8*1024*1024}).trim();
  const revision = git("rev-parse","HEAD");
  const mapBlob = git("rev-parse",revision+":"+mapPath);
  const {objects} = JSON.parse(git("cat-file","blob",mapBlob)).authored_layout;
  const before = ids.map(id => objects.find(o => o.id === id));
  const {seam,pavement} = fitThroughDeck(...before);
  assert.equal(git("status","--porcelain","--untracked-files=no","--","frontend/src","packages"),"",
    "modified target GPS sources");
  const load = file => import(pathToFileURL(resolve(root,"frontend/src/navigation/lanes",file)).href);
  const {buildDrivingMap} = await load("drivingLanes.ts");
  const map = buildDrivingMap(objects);
  const replacements = new Map(pavement.map(o => [o.id,o]));
  const trial = buildDrivingMap(objects.map(o => replacements.get(o.id) ?? o));
  // Lane indices are consumed by the existing replay. Check every directed
  // transition, including those of surface approaches sharing this pin.
  const topology = m => m.lanes.map(l => [l.mode,l.road,l.from,l.to,l.next,l.yieldTo]);
  assert.deepEqual(topology(trial),topology(map),"the trial changed installed GPS connectivity");
  const {routePoints} = await load("laneRoute.ts");
  const pair = [184,188];
  assert.deepEqual(pair.map(id => map.lanes[id].road),ids);
  assert.ok(map.lanes[pair[0]].next.includes(pair[1]));
  const trace = (m,lanes) => routePoints(m,lanes,m.lanes[lanes[0]].start,m.lanes[lanes[1]].end);
  const originalTrace = trace(map,pair), trialTrace = trace(trial,pair);
  const at = landSurvey(pavement);
  const centerline = points => {
    const {samples,unsupported,maxHeightErrorM} = sampleExitTrace(points,at,() => undefined);
    return {waypoints:points.length,samples,unsupported,maxHeightErrorM};
  };
  const portId = "bi-ysidro-port-0", parapetId = "bi-internacional-deck-parapet--1-20";
  const directPair = [pair[0],3486];
  assert.ok(trial.lanes[directPair[0]].next.includes(directPair[1]) && trial.lanes[directPair[1]].road === portId);
  const port = objects.find(o => o.id === portId);
  const rail = landSurvey([objects.find(o => o.id === parapetId)]);
  const direct = sampleExitTrace(trace(trial,directPair),landSurvey([pavement[0],port]),rail);
  const directExitControl = {pair:directPair,parapetId,overlaps:direct.parapetOverlaps,witness:direct.firstOverlap};
  const report = {fixture:"internacional-aeropuerto-through-miter",basis:"in-memory authored deck trial",
    revision,mapBlob,roads:ids,seam,pair,directExitControl,originalGpsOnTrial:centerline(originalTrace),rebuiltGpsOnTrial:centerline(trialTrace),checkedLanes:map.lanes.length,before:screenThroughDeck(before,seam),after:screenThroughDeck(pavement,seam)};
  if (process.argv.includes("--export-pavement")) report.pavement = pavement;
  console.log(JSON.stringify(report,null,2));
  assert.deepEqual(report.after,{samples:198,missing:0,doubleSupport:0,wrongHeight:0},
    "trial joint failed single-deck support");
  for (const gps of [report.originalGpsOnTrial,report.rebuiltGpsOnTrial]) {
    assert.ok(gps.unsupported === 0 && gps.maxHeightErrorM <= 0.005,"GPS trace lost deck support");
  }
  assert.ok(directExitControl.overlaps > 0,"recheck the direct-exit parapet witness");
}

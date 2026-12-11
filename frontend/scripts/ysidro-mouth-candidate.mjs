// Source-only alternative to cutting the parapet at the GPS chord.
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { CubicBezierCurve, CurvePath, Vector2 } from "three";
import { terrainPatch, validateTerrain } from "../src/worldBuilder/document/terrainGrid.ts";
import { landSurvey } from "../src/worldBuilder/generation/landSurvey.ts";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";

const planar = p => new Vector2(p.x, p.z);
const direction = (a, b) => planar(b).sub(planar(a)).normalize();
const width = 3.6; // Single illustrative game lane.
export async function mouthCandidate(root, routeFile) {
  const {revision, mapBlob, waypoints} = JSON.parse(readFileSync(routeFile));
  const git = (...args) => execFileSync("git", ["-C",root,...args], {encoding:"utf8",maxBuffer:8*1024*1024});
  assert.equal(revision, git("rev-parse","HEAD").trim());
  assert.equal(mapBlob, git("rev-parse","HEAD:avenlab-server/src/assets/blocks/binational_practice_colliders.json").trim());
  assert.equal(createHash("sha256").update(JSON.stringify(waypoints)).digest("hex"),
    "15ff1f8d875e0ae5709c8b74a668de0fe245e4d5bc2fc6602447e2cc1018dd98", "re-identify the exit on the changed route");
  const {objects} = JSON.parse(git("cat-file","blob",mapBlob)).authored_layout;
  const points = waypoints.map(([x,y,z]) => ({x,y,z}));
  return {revision, mapBlob, ...buildCandidate(points,objects)};
}

export function buildCandidate(points, objects) {
  const byId = id => objects.find(o => o.id === id);
  const deck = landSurvey([byId("bi-internacional-deck-1")]);
  const port = landSurvey([byId("bi-ysidro-port-0")]);
  const forward = direction(points[12], points[13]);
  const incoming = planar(points[14]);
  // Follow the deck tangent to its terminal mouth, preserving the existing side rails.
  let low = 0, high = 20;
  const deckAt = d => {
    const p = incoming.clone().addScaledVector(forward, d);
    return deck(p.x, p.y);
  };
  assert.ok(Number.isFinite(deckAt(low)) && deckAt(high) === undefined);
  while (high - low > 0.0001) {
    const mid = (low + high) / 2;
    if (deckAt(mid) === undefined) high = mid;
    else low = mid;
  }
  // Start 10 cm inside the flat deck to avoid a rounding gap.
  const start = incoming.addScaledVector(forward, low - 0.1);
  const end = planar(points[47]);
  const exit = direction(points[47], points[48]);
  const turn = new Vector2(forward.y, -forward.x);
  const radius = 20, handle = radius * 4 * (Math.SQRT2 - 1) / 3;
  const corner = start.clone().addScaledVector(forward,radius).addScaledVector(turn,radius);
  const curve = new CurvePath();
  curve.add(new CubicBezierCurve(start,start.clone().addScaledVector(forward,handle),
    corner.clone().addScaledVector(turn,-handle),corner));
  curve.add(new CubicBezierCurve(corner,corner.clone().addScaledVector(turn,20),
    end.clone().addScaledVector(exit,-18),end));
  const count = Math.ceil(curve.getLength() / 0.25);
  // CurvePath.getPoint takes a fraction of cumulative path length.
  const stations = Array.from({length:count+1}, (_,i) => curve.getPoint(i/count));
  const rows = [];
  const startHeight = deck(start.x, start.y);
  const conflicts = new Map();
  const bounds = stations;
  const near = o => {
    const reach = Math.hypot(o.size[0],o.size[2]) + width;
    return bounds.some(p => Math.hypot(p.x-o.position[0],p.y-o.position[2]) <= reach);
  };
  const other = objects.filter(o => o.solid && o.terrain && o.piece === "terrain-grid" &&
    near(o) && (o.terrain.traffic || o.id.includes("parapet")) &&
    !/^bi-(internacional-deck-\d+|ysidro-port-0)$/.test(o.id))
    .map(o => ({ id: o.id, height: landSurvey([o]) }));
  let peakGrade = 0;
  for (const [i, p] of stations.entries()) {
    const t = i / (stations.length - 1);
    const tangent = curve.getTangent(t);
    const row = [];
    for (const offset of [-width / 2, 0, width / 2]) {
      const x = p.x - tangent.y * offset, z = p.y + tangent.x * offset;
      const endY = port(end.x - exit.y * offset, end.y + exit.x * offset);
      assert.ok(Number.isFinite(endY) && Number.isFinite(startHeight), "missing tie pavement");
      // A 10% run-in gradually picks up grade, then holds it to the toe.
      const descent = t < 0.1 ? t*t/0.2 : t - 0.05;
      const y = startHeight + (endY - startHeight) * descent / 0.95;
      if (i === 0) assert.ok(Math.abs(deck(x,z) - y) < 0.005, "open deck mouth");
      for (const {id,height} of other) {
        const h = height(x,z);
        const separationM = Math.abs(h-y);
        if (!Number.isFinite(h) || separationM > 4.5) continue;
        const stationM = t * curve.getLength();
        const witness = {separationM, stationM, x, z, roadY:y, objectY:h};
        const previous = conflicts.get(id);
        conflicts.set(id, {id, firstM:previous?.firstM ?? stationM, lastM:stationM,
          interior: previous?.interior ?? (h-y >= 0.3 && h-y <= 1.5 ? witness : null),
          nearest: previous && previous.nearest.separationM <= separationM ? previous.nearest : witness});
      }
      row.push([x,y,z]);
      if (i) {
        const prev = rows[i-1][row.length-1];
        peakGrade = Math.max(peakGrade, Math.abs(y-prev[1])/Math.hypot(x-prev[0],z-prev[2]));
      }
    }
    rows.push(row);
  }
  const mesh = terrainPatch("candidate-internacional-mouth-to-port-47", "Port descent study",
    rows.map(r => [r[2],r[0]]), "#474c4d", "terrain-grid", "firm");
  mesh.terrain.traffic = "one-way";
  validateTerrain(mesh.terrain);
  return { runM:curve.getLength(), peakGrade, width, conflicts:[...conflicts.values()], mesh };
}
if (import.meta.main) {
  assert.ok(process.argv[2] && process.argv[3], "supply the World Core checkout and its route export");
  const {mesh,...report} = await mouthCandidate(resolve(process.argv[2]),process.argv[3]);
  console.log(JSON.stringify(process.argv.includes("--mesh") ? mesh : {...report, fixture:mesh.id},null,2));
}

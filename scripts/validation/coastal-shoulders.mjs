/** Compare physical coastal pavement edges to the adjacent solid terrain.
 * Node 24, no renderer, no network, no installed or private model files.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { landSurvey, terrainFaces } from "../../frontend/src/worldBuilder/generation/landSurvey.ts";

const sections = ["harbor-grade", "bluffs", "hillside-grade"].map(id => "u4-coastal-road-" + id);
export const fixture = new URL("../../frontend/tests/fixtures/regional-coastal-route.json", import.meta.url);
const spacingM = .25;

export function measureShoulders(objects) {
  // The underlying embankments, pull-offs and neighboring terrain can all give
  // support. Never let the asphalt itself hide a drop at the shoulder.
  const support = landSurvey(objects.filter(o => !sections.includes(o.id)));
  const edges = [];
  for (const id of sections) {
    const matches = objects.filter(o => o.id === id);
    const road = matches[0];
    if (matches.length !== 1 || !road.solid || road.piece !== "terrain-grid" ||
        road.terrain?.columns !== 2 || road.terrain.surface !== "firm" ||
        road.terrain.points.length < 4 || road.terrain.points.length % 2)
      throw Error("Expected one solid two-column road ribbon: " + id);
    const triangles = [...terrainFaces([road])];
    for (const side of [0, 1]) {
      let samples = 0, lengthM = 0, worst = null;
      for (let i = 0; i < triangles.length; i += 2) {
        // The grid triangles are [a,c,b] and [b,c,d]. The two outside
        // edges are a-c and b-d. Read transformed collision vertices.
        const face = triangles[i + side], a = face[0], b = face[1 + side];
        const span = Math.hypot(b[0]-a[0], b[2]-a[2]);
        if (!Number.isFinite(span) || span < .001) throw Error("Invalid edge span: " + id);
        const steps = Math.ceil(span / spacingM);
        for (let j = i === 0 ? 0 : 1; j <= steps; j++) {
          const t = j / steps, [x, y, z] = a.map((n, k) => n + t * (b[k] - n));
          const supportY = support(x,z);
          if (!Number.isFinite(supportY) || !Number.isFinite(y))
            throw Error(`Missing shoulder support at ${id} side ${side}, x=${x}, z=${z}`);
          const stepM = y - supportY;
          if (!worst || Math.abs(stepM) > Math.abs(worst.stepM))
            worst = { stepM, stationM: lengthM + span*t, x, y, z, supportY };
          samples++;
        }
        lengthM += span;
      }
      edges.push({id, side, samples, lengthM, worst});
    }
  }
  return {spacingM, edges, samples: edges.reduce((n,e) => n + e.samples, 0),
    maxAbsStepM: Math.max(...edges.map(e => Math.abs(e.worst.stepM)))};
}

// The two rest-stop openings are deliberate. Within the three protected runs,
// compare 3D beam centre endpoints, including each box's normalized rise.
// Decorative posts do not provide a collision surface.
export function measureGuardrails(objects) {
  const rails = objects.filter(o => o.id.startsWith("u4-coastal-rail-")).map(o => {
    const id = /^u4-coastal-rail-([1-9]\d*)-([1-9]\d*)$/.exec(o.id);
    const beams = o.parts.filter(p => p.solid !== false);
    if (!id || !o.solid || beams.length !== 1 || beams[0].shape !== "box")
      throw Error("Missing or ambiguous solid beam: " + o.id);
    const [beam] = beams, yaw = o.yaw * Math.PI/180;
    const cos = Math.cos(yaw), sin = Math.sin(yaw);
    function end(t) {
      const x = (beam.position[0] + t * beam.size[0]) * o.size[0];
      const y = (beam.position[1] + t * (beam.rise ?? 0)) * o.size[1];
      const z = beam.position[2] * o.size[2];
      const point = [o.position[0] + cos*x + sin*z, o.position[1] + y, o.position[2] - sin*x + cos*z];
      if (!point.every(Number.isFinite)) throw Error("Non-finite beam endpoint: " + o.id);
      return point;
    }
    return { id: o.id, span: Number(id[1]), part: Number(id[2]), start: end(-.5), end: end(.5) };
  }).sort((a,b) => a.span-b.span || a.part-b.part);
  const protectedRuns = [[1,2], [13,37], [48,56]];
  let checked = 0, joins = 0, worst = null;
  for (const [first,last] of protectedRuns) {
    let prev;
    for (let span = first; span <= last; span++) {
      const pieces = rails.filter(r => r.span === span);
      if (!pieces.length) throw Error("Missing protected rail span " + span);
      for (const [index, piece] of pieces.entries()) {
        if (piece.part !== index + 1) throw Error("Missing or duplicate rail part at " + piece.id);
        if (prev) {
          const gapM = Math.hypot(...piece.start.map((x,k) => x - prev.end[k]));
          if (!worst || gapM > worst.gapM) worst = { from: prev.id, to: piece.id, gapM };
          joins++;
        }
        prev = piece;
        checked++;
      }
    }
  }
  if (checked !== rails.length) throw Error("Unexpected rail outside protected runs");
  return {beams: checked, joins, worst};
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const bytes = readFileSync(fixture);
  const {objects} = JSON.parse(bytes).authored_layout;
  const report = { ...measureShoulders(objects), rails: measureGuardrails(objects) };
  console.log(JSON.stringify({fixtureSHA256: createHash("sha256").update(bytes).digest("hex"), ...report}, null, 2));
  if (process.argv.length > 2) {
    const limit = Number(process.argv[2]);
    if (!Number.isFinite(limit) || limit <= 0 || process.argv.length !== 3)
      throw Error("Supply one positive maximum step in metres");
    if (report.maxAbsStepM > limit) process.exitCode = 1;
  }
}

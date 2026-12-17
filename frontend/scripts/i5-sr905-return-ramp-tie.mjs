// Disposable surface study of the directed ramp 4291 -> I-5 lane 3608.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {returnGradeFit} from './i5-sr905-return-refit.mjs';
import {area, intersection} from './i5-sr905-support-footprint.mjs';
import {barycentric, faces, height, supportSampler} from './i5-sr905-receiver-fit.mjs';

// Translate whole cross-sections of the turn. The straight approach and
// receiver wing keep their original vertices and elevation constraints.
export function quarterLaneFootprint(parent, side) {
  assert.ok(side === 1 || side === -1);
  assert.equal(parent.geometrySha256, '4340827a751004655f47cbb0dfa91b5655cceb11ae99e4b6ef086597f7a682b1');
  const shifted = new Map();
  const endRow = parent.wingStartRow + 1;
  for (let row = 2; row < endRow; row++) {
    // Each upward-facing strip pair starts with its two entry corners.
    const [a, b] = parent.triangles[2 * row];
    const t = (row - 1) / (endRow - 1);
    const fraction = side * 0.25 * Math.sin(Math.PI * t) ** 2;
    for (const [x,y,z] of [a,b]) {
      shifted.set(JSON.stringify([x,y,z]), [x + fraction * (b[0] - a[0]), y,
        z + fraction * (b[2] - a[2])]);
    }
  }
  const triangles = parent.triangles.map(face => face.map(point =>
    shifted.get(JSON.stringify(point)) ?? point));
  const geometrySha256 = createHash('sha256').update(JSON.stringify(triangles)).digest('hex');
  return {worldRevision: parent.worldRevision, worldId: parent.worldId,
    collisionSha256: parent.collisionSha256, navigationSha256: parent.navigationSha256,
    sourceAdjacency: parent.sourceAdjacency, gradeLimitPct: parent.gradeLimitPct,
    geometrySha256, triangles};
}

// Along the outer strip edge, a 3% surface can descend by at most 3 cm
// per plan metre. This necessary run applies even if faces are subdivided.
function outerEdgeWitness(triangles, stripFaceCount, ramp, limitPct) {
  const edge = [];
  for (let i = 0; i < stripFaceCount; i += 2) edge.push(triangles[i][1]);
  const exit = triangles[stripFaceCount - 1][1];
  edge.push(exit);
  const sourceHeight = supportSampler(ramp);
  let runM = 0, witness = null;
  for (let row = edge.length - 2; row >= 0; row--) {
    const [x,,z] = edge[row], next = edge[row + 1];
    runM += Math.hypot(x - next[0], z - next[2]);
    const sourceY = sourceHeight([x,z]);
    if (sourceY === undefined) continue;
    const requiredRunM = (sourceY - exit[1]) / (limitPct / 100);
    const shortfallM = requiredRunM - runM;
    if (shortfallM > 0 && (!witness || shortfallM > witness.shortfallM)) {
      witness = {row, plan: [x,z], sourceY, exit, runM, requiredRunM, shortfallM};
    }
  }
  return witness;
}

export function solveRampTie(parent, witnessStripFaces = 0) {
  const bytes = execFileSync('git', ['show', parent.worldRevision +
    ':avenlab-server/src/assets/blocks/binational_practice_colliders.json'], {maxBuffer: 64e6});
  assert.equal(createHash('sha256').update(bytes).digest('hex'), parent.collisionSha256);
  const ramp = JSON.parse(bytes).authored_layout.objects[214];
  assert.equal(ramp.id, 'bi-i5-905-ramp-0');
  const rampFaces = faces(ramp);
  const constraints = [];
  // Surface separation is affine on each intersection polygon. Its extrema
  // occur at vertices, including crossings inside either triangle's edges.
  for (const [index, corners] of parent.triangles.entries()) {
    const fit = {plan: corners.map(([x,,z]) => [x,z])};
    for (const face of rampFaces) {
      const polygon = intersection(face.plan, fit.plan);
      if (area(polygon) <= 1e-10) continue;
      for (const point of polygon) {
        constraints.push([index, barycentric(fit, point), height(face, point)]);
      }
    }
  }
  assert.ok(constraints.length);
  const solver = fileURLToPath(new URL('./i5-sr905-return-elevation-fit.py', import.meta.url));
  const fit = JSON.parse(execFileSync('python3', [solver, '--ramp-tie'], {
    input: JSON.stringify({parent, constraints}),
  }));
  if (witnessStripFaces) {
    fit.outerEdgeWitness = outerEdgeWitness(parent.triangles, witnessStripFaces, ramp, parent.gradeLimitPct);
  }
  return fit;
}

export function returnRampTie(side = 0) {
  const original = returnGradeFit();
  const parent = side === 0 ? original : quarterLaneFootprint(original, side);
  return solveRampTie(parent, side ? parent.triangles.length - original.wingTriangleCount : 0);
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  assert.ok(!args.length || (args.length === 1 && ['--toward-inner', '--toward-outer'].includes(args[0])));
  console.log(JSON.stringify(returnRampTie(args.length ? (args[0] === '--toward-outer' ? 1 : -1) : 0)));
}

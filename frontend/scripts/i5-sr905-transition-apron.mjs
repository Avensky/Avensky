// Emit an inactive geometry fixture against the hash-checked installed road release.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { terrainIndices, terrainPatch, validateTerrain } from '../src/worldBuilder/document/terrainGrid.ts';
import { firstPavementEntry, overlapHeights, supportedChord } from './i5-sr905-receiver-fit.mjs';
import { transitionEnvelope } from './i5-sr905-transition-envelope.mjs';

const fixtureId = 'south-bay-i5-sr905-transition-apron-v1';
const interpolate = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const point = ([x, y, z]) => ({x, y, z});
const vertices = obj => obj.terrain.points.map(p => p.map((v, i) => obj.position[i] + v * obj.size[i]));

function endSeamError(object, [a, b]) {
  const chord = supportedChord(object, {start:point(a), end:point(b)});
  const length = Math.hypot(b[0] - a[0], b[2] - a[2]);
  return Math.max(...chord.map(p => {
    const t = Math.hypot(p.x - a[0], p.z - a[2]) / length;
    return Math.abs(p.y - interpolate(a, b, t)[1]);
  }));
}

function faceGrades(patch, direction) {
  const xyz = vertices(patch), indices = terrainIndices(patch.terrain), result = [];
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = indices.slice(i, i + 3).map(index => xyz[index]);
    const [dx, dy, dz] = b.map((v, k) => v - a[k]);
    const [ex, ey, ez] = c.map((v, k) => v - a[k]);
    const det = dx * ez - ex * dz;
    assert.ok(det < 0, 'apron face must face up');
    const gx = (dy * ez - ey * dz) / det, gz = (dx * ey - ex * dy) / det;
    result.push({areaM2:-det / 2, gradePct:100 * (gx * direction[0] + gz * direction[1]),
      crossSlopePct:100 * (-gx * direction[1] + gz * direction[0])});
  }
  return result;
}

function laneResidual(apron, freeway, lane, laneIndex, freewayDirection) {
  const enter = firstPavementEntry(apron, lane);
  if (!enter) return [];
  const leave = firstPavementEntry(apron, {start:lane.end, end:lane.start});
  const chord = {
    start:{x:enter.plan[0], z:enter.plan[1]}, end:{x:leave.plan[0], z:leave.plan[1]},
  };
  const length = Math.hypot(lane.end.x - lane.start.x, lane.end.z - lane.start.z);
  const residual = p => {
    const t = Math.hypot(p.x - lane.start.x, p.z - lane.start.z) / length;
    return p.y - (lane.start.y + t * (lane.end.y - lane.start.y));
  };
  const freewayProfile = supportedChord(freeway, chord);
  const apronProfile = supportedChord(apron, chord);
  const baseline = freewayProfile.map(residual), candidate = apronProfile.map(residual);
  const downstream = (lane.end.x - lane.start.x) * freewayDirection[0]
    + (lane.end.z - lane.start.z) * freewayDirection[1] > 0 ? -1 : 0;
  const tie = apronProfile.at(downstream);
  return [{laneIndex, freewayMaxAbsGpsDifferenceM:Math.max(...baseline.map(Math.abs)),
    apronMaxAbsGpsDifferenceM:Math.max(...candidate.map(Math.abs)),
    receiverTie:{...tie, aboveFreewayM:tie.y - freewayProfile.at(downstream).y}}];
}

export function transitionApron(revision) {
  const envelope = transitionEnvelope(revision);
  const read = path => JSON.parse(execFileSync('git', ['show', revision + ':avenlab-server/src/assets/' + path],
    {maxBuffer:32 * 1024 * 1024}));
  const objects = read('blocks/binational_practice_colliders.json').authored_layout.objects;
  const lanes = read('navigation/binational_practice.json').lanes;
  const lane = lanes[envelope.movement[0]];
  const freeway = objects.find(o => o.id === lane.road);
  const west = objects.find(o => o.id === 'bi-sr905-west-0');
  assert.equal(freeway.terrain.columns, 2);
  assert.equal(freeway.yaw, 0);
  const length = Math.hypot(lane.end.x - lane.start.x, lane.end.z - lane.start.z);
  const direction = [(lane.end.x - lane.start.x) / length, (lane.end.z - lane.start.z) / length];
  const station = p => (lane.end.x - p[0]) * direction[0] + (lane.end.z - p[2]) * direction[1];
  const startStation = envelope.startBeforeLaneEndM;
  // The installed ribbon ends after the diagonal receiver mouth. Intersect each
  // authored side independently so an oblique end does not truncate either edge.
  const corners = vertices(freeway).slice(-4);
  const start = [], end = [];
  for (let side = 0; side < 2; side++) {
    const a = corners[side], b = corners[side + 2];
    assert.ok(station(a) > startStation && startStation > station(b));
    const p = interpolate(a, b, (station(a) - startStation) / (station(a) - station(b)));
    const entry = firstPavementEntry(west, {start:point(p), end:point(b)});
    assert.ok(entry && entry.fraction > 0, 'receiver must cut both freeway edges downstream');
    start.push(p);
    end.push([entry.plan[0], entry.surfaceY, entry.plan[1]]);
  }
  const apron = terrainPatch(fixtureId, 'I-5 exit transition study', [start, end], freeway.color, 'terrain-grid', 'firm');
  // Keep source seam coordinates through the local-box transform.
  apron.terrain.points = [...start, ...end].map(p => p.map((v, i) => (v - apron.position[i]) / apron.size[i]));
  validateTerrain(apron.terrain);
  const faces = faceGrades(apron, direction);
  const areaM2 = faces.reduce((sum, f) => sum + f.areaM2, 0);
  const overFreeway = overlapHeights(apron, freeway), overReceiver = overlapHeights(apron, west);
  const gps = lanes.flatMap((l, i) => l.road === freeway.id ? laneResidual(apron, freeway, l, i, direction) : []);
  return {fixtureId, revision, connectionId:envelope.connectionId, movement:envelope.movement,
    collisionOverlaySha256:envelope.collisionOverlaySha256, navigationOverlaySha256:envelope.navigationOverlaySha256,
    startBeforeLaneEndM:startStation, sourceSupports:[freeway.id, west.id], apron,
    apronSha256:createHash('sha256').update(JSON.stringify(apron)).digest('hex'),
    faces, areaM2, freewayOverlapM2:overFreeway.overlapM2, westInteriorOverlapM2:overReceiver.overlapM2,
    entrySeamErrorM:endSeamError(freeway, start), exitSeamErrorM:endSeamError(west, end),
    apronMinusFreewayM:{min:overFreeway.lowest.deltaM, max:overFreeway.highest.deltaM}, gps,
    verification:'offline-disposable-geometry'};
}

if (import.meta.main) console.log(JSON.stringify(transitionApron(process.argv[2]), null, 2));

// Offline GPS/support check for the disposable fitted SR-905 receiver mouth.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { terrainIndices } from '../src/worldBuilder/document/terrainGrid.ts';
import { receiverFit } from './i5-sr905-receiver-fit.mjs';

const release = JSON.parse(readFileSync(
  new URL('../tests/fixtures/i5-sr905-road-release.json', import.meta.url)));
const roadIds = new Set(['bi-i5-905-ramp-0', 'bi-sr905-west-0', 'bi-sr905-0']);
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

function faces(object) {
  assert.equal(object.yaw, 0, `review rotated GPS support: ${object.id}`);
  const points = object.terrain.points.map(point => point.map((value, axis) =>
    object.position[axis] + value * object.size[axis]));
  const indices = terrainIndices(object.terrain);
  const result = [];
  for (let index = 0; index < indices.length; index += 3)
    result.push(indices.slice(index, index + 3).map(vertex => points[vertex]));
  return result;
}

function heightAt(triangle, x, z) {
  const [a, b, c] = triangle;
  const determinant = (b[0] - a[0]) * (c[2] - a[2])
    - (c[0] - a[0]) * (b[2] - a[2]);
  assert.ok(Math.abs(determinant) > 1e-9, 'degenerate receiver triangle');
  const u = ((x - a[0]) * (c[2] - a[2]) - (z - a[2]) * (c[0] - a[0]))
    / determinant;
  const v = ((b[0] - a[0]) * (z - a[2]) - (b[2] - a[2]) * (x - a[0]))
    / determinant;
  const weights = [1 - u - v, u, v];
  if (!weights.every(weight => weight >= -1e-8 && weight <= 1 + 1e-8)) return null;
  return weights.reduce((height, weight, index) =>
    height + weight * triangle[index][1], 0);
}

function supportHeight(objectFaces, x, z) {
  const heights = objectFaces.map(face => heightAt(face, x, z))
    .filter(height => height !== null);
  assert.ok(heights.length, `GPS sample is outside fitted support at ${x},${z}`);
  return Math.max(...heights);
}

export function mouthAlignment(revision) {
  assert.match(revision, /^[0-9a-f]{40}$/);
  const navBytes = execFileSync('git', ['show',
    `${revision}:avenlab-server/src/assets/navigation/binational_practice.json`],
  { maxBuffer: 32 * 1024 * 1024 });
  assert.equal(hash(navBytes), release.navigationSha256);
  const navigation = JSON.parse(navBytes);
  const candidate = receiverFit(revision);
  const fittedNavigation = new Map(candidate.navigationReplacements.map(
    replacement => [replacement.laneIndex, replacement.lane]));
  const mapBytes = execFileSync('git', ['show',
    `${revision}:avenlab-server/src/assets/blocks/binational_practice_colliders.json`],
  { maxBuffer: 32 * 1024 * 1024 });
  const source = JSON.parse(mapBytes).authored_layout.objects;
  const replacements = new Map(candidate.replacements.map(object => [object.id, object]));
  const buildSupport = replacements => new Map([...roadIds].map(id => {
    const object = replacements.get(id) ?? source.find(candidate => candidate.id === id);
    assert.ok(object, `missing fitted GPS support: ${id}`);
    return [id, { object, faces: faces(object) }];
  }));
  const controlSupport = buildSupport(new Map());
  const support = buildSupport(replacements);
  const lanes = navigation.lanes.map((lane, laneIndex) => ({ lane, laneIndex }))
    .filter(({ lane }) => roadIds.has(lane.road)
      && (lane.from === 1258 || lane.to === 1258));
  assert.equal(lanes.length, 10, 'review receiver-mouth GPS lane cardinality');
  const fittedLanes = lanes.map(({lane,laneIndex}) =>
    ({lane:fittedNavigation.get(laneIndex) ?? lane,laneIndex}));

  const measureLanes = (measuredLanes, measuredSupport) => measuredLanes.map(({ lane, laneIndex }) => {
    const dx = lane.end.x - lane.start.x, dz = lane.end.z - lane.start.z;
    const horizontalM = Math.hypot(dx, dz);
    const samples = Math.max(2, Math.ceil(horizontalM / 2) + 1);
    let maxVerticalResidualM = 0;
    for (let index = 0; index < samples; index += 1) {
      const fraction = index / (samples - 1);
      const x = lane.start.x + fraction * dx;
      const y = lane.start.y + fraction * (lane.end.y - lane.start.y);
      const z = lane.start.z + fraction * dz;
      maxVerticalResidualM = Math.max(maxVerticalResidualM,
        Math.abs(y - supportHeight(measuredSupport.get(lane.road).faces, x, z)));
    }
    return { laneIndex, roadId: lane.road, fromNode: lane.from, toNode: lane.to,
      horizontalM, samples, maxVerticalResidualM };
  });
  const controlLaneResults = measureLanes(lanes,controlSupport);
  const laneResults = measureLanes(fittedLanes,support).map((lane, index) => ({...lane,
    controlMaxVerticalResidualM: controlLaneResults[index].maxVerticalResidualM,
    residualChangeM: lane.maxVerticalResidualM
      - controlLaneResults[index].maxVerticalResidualM,
    maxEndpointAdjustmentM:Math.max(
      Math.abs(fittedLanes[index].lane.start.y-lanes[index].lane.start.y),
      Math.abs(fittedLanes[index].lane.end.y-lanes[index].lane.end.y)) }));
  const sourceMetadata = id => {
    const object = source.find(candidate => candidate.id === id);
    return { color: object.color, solid: object.solid, surface: object.terrain.surface,
      traffic: object.terrain.traffic ?? null, trail: object.terrain.trail ?? null };
  };
  const candidateMetadata = id => {
    const object = support.get(id).object;
    return { color: object.color, solid: object.solid, surface: object.terrain.surface,
      traffic: object.terrain.traffic ?? null, trail: object.terrain.trail ?? null };
  };
  const metadataPreserved = [...roadIds].every(id =>
    JSON.stringify(sourceMetadata(id)) === JSON.stringify(candidateMetadata(id)));
  assert.ok(metadataPreserved, 'fitted mouth changed road paint/traffic metadata');
  const controlMaxVerticalResidualM = Math.max(...controlLaneResults.map(
    lane => lane.maxVerticalResidualM));
  const maxVerticalResidualM = Math.max(...laneResults.map(lane => lane.maxVerticalResidualM));
  const candidateWithinControlEnvelope = maxVerticalResidualM
    <= controlMaxVerticalResidualM + 1e-8;
  return { candidateId: candidate.candidateId, candidateSha256: candidate.candidateSha256,
    revision, navigationSha256: hash(navBytes), metadataPreserved,
    navigationCandidateSha256:candidate.navigationCandidateSha256,
    maxEndpointAdjustmentM:Math.max(...laneResults.map(lane=>lane.maxEndpointAdjustmentM)),
    controlMaxVerticalResidualM, maxVerticalResidualM, candidateWithinControlEnvelope,
    status:candidateWithinControlEnvelope?'offline-alignment-pass':'blocked-gps-height-residual',
    maxResidualIncreaseM: Math.max(...laneResults.map(lane => lane.residualChangeM)),
    laneResults };
}

if (import.meta.main)
  console.log(JSON.stringify(mouthAlignment(process.argv[2]), null, 2));

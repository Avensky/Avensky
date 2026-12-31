import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import test from 'node:test';

const revision = '8936913b77ce71f693213561c2d261402719a2d1';
const heightToleranceM = 0.03;
const hashes = {
  collision: 'ec81d17908accd9ccf56df6a720e99a3bac859c644fee07b1b5e6701b4ef03a8',
  navigation: '50ec75570777a55dc2c741e97ef5d7fb1c8eaf2021fc26f313ef36e433b0fd32',
  vehicles: '45d798e63afdcf84b5f0519e1e0136dbc7355f78130a8694fa39cc6fc373aedd',
};

function source(path, expected) {
  const bytes = execFileSync('git', ['show', `${revision}:${path}`], {maxBuffer: 64 * 1024 * 1024});
  assert.equal(createHash('sha256').update(bytes).digest('hex'), expected);
  return bytes;
}

function asset(path, expected) {
  return JSON.parse(source(`avenlab-server/src/assets/${path}`, expected));
}

const cross = (a, b, p) => (b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x);

function faces(object) {
  assert.equal(object.solid, true);
  assert.equal(object.yaw, 0);
  assert.equal(object.terrain.surface, 'firm');
  assert.equal(object.terrain.columns, 2);
  const points = object.terrain.points.map(point => {
    const [x, y, z] = point.map((value, index) => object.position[index] + value * object.size[index]);
    return {x, y, z};
  });
  const triangles = [];
  for (let index = 0; index + 3 < points.length; index += 2) {
    const [a, b, c, d] = points.slice(index, index + 4);
    triangles.push({owner: object.id, points: [a, c, b]}, {owner: object.id, points: [b, c, d]});
  }
  return triangles;
}

// Barycentric weights are linear along a segment. Their nonnegative intervals
// provide exact plan coverage rather than a result tied to a sampling step.
function clip(face, start, end) {
  const [a, b, c] = face.points;
  const area = cross(a, b, c);
  assert.ok(Math.abs(area) > 1e-12);
  const weights = point => [
    cross(b, c, point) / area,
    cross(c, a, point) / area,
    cross(a, b, point) / area,
  ];
  const from = weights(start), to = weights(end);
  let lo = 0, hi = 1;
  for (let index = 0; index < 3; index++) {
    if (from[index] < 0 && to[index] < 0) return null;
    const slope = to[index] - from[index];
    if (from[index] < 0) lo = Math.max(lo, -from[index] / slope);
    if (to[index] < 0) hi = Math.min(hi, -from[index] / slope);
  }
  if (hi <= lo) return null;
  const y = t => face.points.reduce((sum, point, index) =>
    sum + point.y * (from[index] + t * (to[index] - from[index])), 0);
  return {lo, hi, y, owner: face.owner};
}

function trace(triangles, start, end) {
  const spans = triangles.map(face => clip(face, start, end)).filter(Boolean);
  const breaks = new Set([0, 1, ...spans.flatMap(span => [span.lo, span.hi])]);
  for (const [index, a] of spans.entries()) for (const b of spans.slice(index + 1)) {
    const lo = Math.max(a.lo, b.lo), hi = Math.min(a.hi, b.hi);
    if (hi <= lo) continue;
    const from = a.y(lo) - b.y(lo), to = a.y(hi) - b.y(hi);
    if (from * to < 0) breaks.add(lo + (hi - lo) * from / (from - to));
  }
  const cuts = [...breaks].sort((a, b) => a - b);
  const lengthM = Math.hypot(end.x - start.x, end.z - start.z);
  const ownerLengthM = {};
  let gapM = 0, maxHeightErrorM = 0;
  for (let index = 1; index < cuts.length; index++) {
    const lo = cuts[index - 1], hi = cuts[index], mid = (lo + hi) / 2;
    const active = spans.filter(span => span.lo <= mid && mid <= span.hi);
    if (!active.length) {
      gapM += (hi - lo) * lengthM;
      continue;
    }
    const top = active.reduce((best, candidate) => best.y(mid) >= candidate.y(mid) ? best : candidate);
    ownerLengthM[top.owner] = (ownerLengthM[top.owner] ?? 0) + (hi - lo) * lengthM;
    for (const t of [lo, hi]) {
      const supportY = Math.max(...active.map(span => span.y(t)));
      const expectedY = start.y + t * (end.y - start.y);
      maxHeightErrorM = Math.max(maxHeightErrorM, Math.abs(expectedY - supportY));
    }
  }
  return {lengthM, gapM, maxHeightErrorM, ownerLengthM};
}

function offsetSegment(start, end, lateralM) {
  const dx = end.x - start.x, dz = end.z - start.z;
  const lengthM = Math.hypot(dx, dz), nx = -dz / lengthM, nz = dx / lengthM;
  const offset = point => ({x: point.x + nx * lateralM, y: point.y, z: point.z + nz * lateralM});
  return [offset(start), offset(end)];
}

test('narrow synthetic junction rejects wheel-width support despite a supported center', () => {
  const road = {
    id: 'narrow-control', solid: true, yaw: 0, position: [0, 0, 1], size: [0.5, 1, 2],
    terrain: {surface: 'firm', columns: 2,
      points: [[-0.5, 0, -0.5], [0.5, 0, -0.5], [-0.5, 0, 0.5], [0.5, 0, 0.5]]},
  };
  const triangles = faces(road), start = {x: 0, y: 0, z: 0}, end = {x: 0, y: 0, z: 2};
  assert.equal(trace(triangles, start, end).gapM, 0);
  for (const lateralM of [-0.89, 0.89]) {
    const [from, to] = offsetSegment(start, end, lateralM);
    assert.equal(trace(triangles, from, to).gapM, 2);
  }
});

test('both Cays causeway directions retain directed BRZ-width pavement support', t => {
  const world = asset('blocks/binational_practice_colliders.json', hashes.collision);
  const navigation = asset('navigation/binational_practice.json', hashes.navigation);
  assert.equal(world.map_id, 'binational_practice');
  assert.equal(navigation.map_id, world.map_id);

  const vehicleSource = source('avenlab-server/src/vehicle_setup.rs', hashes.vehicles).toString();
  const brz = vehicleSource.match(/pub const BRZ: VehicleConfig = VehicleConfig \{([\s\S]*?)\n\};/)?.[1];
  assert.ok(brz, 'missing authoritative BRZ config');
  const number = field => Number(brz.match(new RegExp(`${field}: (-?[0-9.]+)`))?.[1]);
  const halfTracksM = [number('front_track_width') / 2, number('rear_track_width') / 2];
  assert.deepEqual(halfTracksM, [0.84, 0.89]);

  const ids = ['bay-strand-2', 'south-bay-coast-cays-causeway'];
  const triangles = ids.flatMap(id => faces(world.authored_layout.objects.find(object => object.id === id)));
  const transitions = [
    [4508, 11640],
    [4511, 11640],
    [11641, 4509],
    [11641, 4510],
  ];
  const results = {};
  for (const laneId of [11640, 11641]) {
    const lane = navigation.lanes[laneId];
    assert.equal(lane.road, 'south-bay-coast-cays-causeway');
    const traces = {center: trace(triangles, lane.start, lane.end)};
    for (const halfTrackM of halfTracksM) for (const side of [-1, 1]) {
      const [start, end] = offsetSegment(lane.start, lane.end, halfTrackM * side);
      traces[`${halfTrackM}:${side}`] = trace(triangles, start, end);
    }
    results[`lane:${laneId}`] = traces;
    for (const [rail, result] of Object.entries(traces)) {
      assert.ok(result.gapM < 1e-7, `uncovered lane ${laneId} ${rail}`);
      assert.ok(result.maxHeightErrorM < heightToleranceM,
        `GPS/support height mismatch lane ${laneId} ${rail}`);
    }
  }
  for (const [incomingId, outgoingId] of transitions) {
    const incoming = navigation.lanes[incomingId], outgoing = navigation.lanes[outgoingId];
    assert.ok(incoming.next.includes(outgoingId), `missing directed successor ${incomingId} -> ${outgoingId}`);
    assert.equal(incoming.to, outgoing.from, `node mismatch ${incomingId} -> ${outgoingId}`);
    assert.equal(incoming.to, 1400);
    const traces = {center: trace(triangles, incoming.end, outgoing.start)};
    for (const halfTrackM of halfTracksM) for (const side of [-1, 1]) {
      const [start, end] = offsetSegment(incoming.end, outgoing.start, halfTrackM * side);
      traces[`${halfTrackM}:${side}`] = trace(triangles, start, end);
    }
    results[`${incomingId}->${outgoingId}`] = traces;
    for (const [rail, result] of Object.entries(traces)) {
      assert.ok(result.lengthM > 3, `short ${incomingId} -> ${outgoingId} ${rail}`);
      assert.ok(result.gapM < 1e-7, `uncovered ${incomingId} -> ${outgoingId} ${rail}`);
      assert.ok(result.maxHeightErrorM < heightToleranceM,
        `GPS/support height mismatch ${incomingId} -> ${outgoingId} ${rail}`);
    }
  }
  const traces = Object.values(results).flatMap(group => Object.values(group));
  const receipt = {
    revision,
    node: 1400,
    supportIds: ids,
    halfTracksM,
    measuredTraces: traces.length,
    maxGapM: Math.max(...traces.map(result => result.gapM)),
    maxHeightErrorM: Math.max(...traces.map(result => result.maxHeightErrorM)),
    minTraceLengthM: Math.min(...traces.map(result => result.lengthM)),
    maxTraceLengthM: Math.max(...traces.map(result => result.lengthM)),
    ownerLengthM: Object.fromEntries(ids.map(id => [id, traces.reduce((sum, result) =>
      sum + (result.ownerLengthM[id] ?? 0), 0)])),
  };
  const receiptSha256 = createHash('sha256').update(JSON.stringify(receipt)).digest('hex');
  t.diagnostic(JSON.stringify({...receipt, receiptSha256}));
});

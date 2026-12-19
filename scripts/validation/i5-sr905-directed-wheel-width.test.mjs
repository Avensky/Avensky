import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import test from 'node:test';

const revision = '93e5bda927f1e04d0d73fee5bd85e3efe7351b00';
const hashes = {
  collision: '85c116c9c36bd3fc8b3b9401371293f91f422c91d676f0bf7496bc35eb20f54f',
  navigation: '83dc942a43b4d19bdf03f100238d9d0bf5dbda7679bfb69616a2fb72a1edeb5f',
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
// give exact plan coverage without choosing a sampling step.
function clip(face, start, end) {
  const [a, b, c] = face.points;
  const area = cross(a, b, c);
  assert.ok(Math.abs(area) > 1e-12);
  const weights = point => [cross(b, c, point) / area, cross(c, a, point) / area, cross(a, b, point) / area];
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
  let gapM = 0, maxErrorM = 0;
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
      maxErrorM = Math.max(maxErrorM, Math.abs(expectedY - supportY));
    }
  }
  return {lengthM, gapM, maxErrorM, ownerLengthM};
}

function offsetPath(start, end, forwardM, lateralM) {
  const dx = end.x - start.x, dz = end.z - start.z;
  const lengthM = Math.hypot(dx, dz), fx = dx / lengthM, fz = dz / lengthM;
  const nx = -fz, nz = fx, risePerM = (end.y - start.y) / lengthM;
  const point = anchor => ({
    x: anchor.x + fx * forwardM + nx * lateralM,
    y: anchor.y + risePerM * forwardM,
    z: anchor.z + fz * forwardM + nz * lateralM,
  });
  return [point(start), point(end)];
}

test('transverse control distinguishes center support from wheel-width support', () => {
  const object = {
    id: 'narrow-control', solid: true, yaw: 0, position: [0, 0, 1], size: [0.5, 1, 2],
    terrain: {columns: 2, points: [[-0.5, 0, -0.5], [0.5, 0, -0.5], [-0.5, 0, 0.5], [0.5, 0, 0.5]]},
  };
  const triangles = faces(object), start = {x: 0, y: 0, z: 0}, end = {x: 0, y: 0, z: 2};
  assert.equal(trace(triangles, start, end).gapM, 0);
  for (const lateralM of [-0.8, 0.8]) {
    const [from, to] = offsetPath(start, end, 0, lateralM);
    assert.equal(trace(triangles, from, to).gapM, 2);
  }
});

test('stock BRZ wheel-center rails are supported across directed lane 3602 to 4290', t => {
  const world = asset('blocks/binational_practice_colliders.json', hashes.collision);
  const navigation = asset('navigation/binational_practice.json', hashes.navigation);
  assert.equal(world.map_id, 'binational_practice');
  assert.equal(navigation.map_id, world.map_id);

  const vehicleSource = source('avenlab-server/src/vehicle_setup.rs', hashes.vehicles).toString();
  const brz = vehicleSource.match(/pub const BRZ: VehicleConfig = VehicleConfig \{([\s\S]*?)\n\};/)?.[1];
  assert.ok(brz, 'missing authoritative BRZ config');
  const number = field => Number(brz.match(new RegExp(`${field}: (-?[0-9.]+)`))?.[1]);
  const config = {
    frontAxleM: number('front_axle_z'), rearAxleM: number('rear_axle_z'),
    frontTrackM: number('front_track_width'), rearTrackM: number('rear_track_width'),
  };
  assert.deepEqual(config, {frontAxleM: 1.38, rearAxleM: -1.22, frontTrackM: 1.68, rearTrackM: 1.78});

  const lane = navigation.lanes[3602], ramp = navigation.lanes[4290];
  assert.equal(lane.road, 'bi-i5-0-1');
  assert.equal(ramp.road, 'bi-i5-905-ramp-0');
  assert.equal(lane.to, ramp.from);
  assert.ok(lane.next.includes(4290));
  const ids = ['bi-i5-0-1', 'bi-i5-1-0', 'bi-sr905-west-0', 'bi-sr905-0', 'bi-i5-905-ramp-0'];
  const triangles = ids.flatMap(id => faces(world.authored_layout.objects.find(object => object.id === id)));
  const wheels = [
    ['front-left', config.frontAxleM, -config.frontTrackM / 2],
    ['front-right', config.frontAxleM, config.frontTrackM / 2],
    ['rear-left', config.rearAxleM, -config.rearTrackM / 2],
    ['rear-right', config.rearAxleM, config.rearTrackM / 2],
  ];
  const results = Object.fromEntries(wheels.map(([id, axleM, lateralM]) => {
    const [start, end] = offsetPath(lane.end, ramp.start, axleM, lateralM);
    return [id, trace(triangles, start, end)];
  }));
  t.diagnostic(JSON.stringify({revision, lane: 3602, ramp: 4290, config, results}));
  for (const [id, result] of Object.entries(results)) {
    assert.ok(result.lengthM > 5, `short ${id} trace`);
    assert.ok(result.gapM < 1e-7, `uncovered ${id} trace`);
    assert.ok(result.maxErrorM < 0.001, `GPS/support height mismatch on ${id}`);
  }
  assert.deepEqual(Object.keys(results['front-left'].ownerLengthM), ['bi-i5-905-ramp-0']);
  assert.deepEqual(Object.keys(results['front-right'].ownerLengthM),
    ['bi-sr905-west-0', 'bi-i5-0-1', 'bi-i5-905-ramp-0']);
  assert.deepEqual(Object.keys(results['rear-left'].ownerLengthM), ['bi-i5-905-ramp-0']);
  assert.deepEqual(Object.keys(results['rear-right'].ownerLengthM), ['bi-sr905-west-0', 'bi-i5-0-1']);
});

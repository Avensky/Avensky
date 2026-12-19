import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import test from 'node:test';

import {coastalRouteCourse} from '../../frontend/src/worldBuilder/generation/regionalCoastalRouteDocument.ts';

const targetRevision = 'b72e6b8708e50a7c9393523f65fcd36acc0ae1af';
const workflow = {run: 49701528253, job: 153099788953};
const observation = {
  phase: 'Physical turnarounds and warm return',
  position: {x: 250.93913, y: 7.89989, z: 37.959663},
  speedMps: 12.09,
  groundedWheels: 3,
};
const expectedHashes = {
  fixture: '4806dcd4207d0e5310c17530ed5ffacff110b1539693d05ffc4b29d668c3e137',
  geometry: '3c8715b989706ca03db8a2fa871af330479aa493bc82857f93094d72b775feb5',
  vehicle: '45d798e63afdcf84b5f0519e1e0136dbc7355f78130a8694fa39cc6fc373aedd',
  replay: '0c1e4c0f478d9290827c8481419c941b20863c5ae99c3a1e1b86b1831fee71eb',
};

const root = new URL('../../', import.meta.url);
const inputs = {
  fixture: new URL('frontend/tests/fixtures/regional-coastal-route.json', root),
  geometry: new URL('frontend/src/worldBuilder/generation/regionalCoastalRouteGeometry.ts', root),
  vehicle: new URL('avenlab-server/src/vehicle_setup.rs', root),
  replay: new URL('deploy/staging-access/regional-coastal.test.mjs', root),
};

async function pinnedBytes(name) {
  const bytes = await readFile(inputs[name]);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), expectedHashes[name],
    `${name} changed after the ${targetRevision} replay; pin a new observation before updating this check`);
  return bytes;
}

function numberField(source, name) {
  const match = source.match(new RegExp(`^\\s*${name}: (-?[0-9.]+),`, 'm'));
  assert.ok(match, `missing BRZ ${name}`);
  return Number(match[1]);
}

function nearestSegment(points, position) {
  let nearest;
  for (let index = 1; index < points.length; index++) {
    const a = points[index - 1], b = points[index];
    const dx = b.x - a.x, dz = b.z - a.z, length = Math.hypot(dx, dz);
    const t = Math.max(0, Math.min(1,
      ((position.x - a.x) * dx + (position.z - a.z) * dz) / (length * length)));
    const point = {x: a.x + t * dx, y: a.y + t * (b.y - a.y), z: a.z + t * dz};
    const distance = Math.hypot(position.x - point.x, position.z - point.z);
    if (!nearest || distance < nearest.distance) nearest = {
      index, a, b, point, distance, tangent: {x: dx / length, z: dz / length},
    };
  }
  return nearest;
}

function wheelPoints(center, tangent, axles) {
  const normal = {x: -tangent.z, z: tangent.x};
  return axles.flatMap(axle => [-1, 1].map(side => ({
    wheel: `${axle.name}:${side < 0 ? 'left' : 'right'}`,
    side,
    x: center.x + tangent.x * axle.forward + normal.x * side * axle.halfTrack,
    y: center.y,
    z: center.z + tangent.z * axle.forward + normal.z * side * axle.halfTrack,
  })));
}

function edgeClearance(supportAt, wheel, tangent) {
  const normal = {x: -tangent.z * wheel.side, z: tangent.x * wheel.side};
  let supported = 0, unsupported = 0.05;
  while (unsupported < 12 && supportAt(wheel.x + normal.x * unsupported, wheel.z + normal.z * unsupported)) {
    supported = unsupported;
    unsupported *= 2;
  }
  assert.ok(unsupported < 12, `could not find pavement edge outside ${wheel.wheel}`);
  for (let iteration = 0; iteration < 24; iteration++) {
    const mid = (supported + unsupported) / 2;
    if (supportAt(wheel.x + normal.x * mid, wheel.z + normal.z * mid)) supported = mid;
    else unsupported = mid;
  }
  return supported;
}

test('the exact warm-return witness has complete static BRZ wheel-footprint support', async t => {
  const fixtureBytes = await pinnedBytes('fixture');
  await Promise.all(['geometry', 'vehicle', 'replay'].map(pinnedBytes));
  const document = JSON.parse(fixtureBytes);
  const route = coastalRouteCourse(document);
  const vehicleSource = (await readFile(inputs.vehicle, 'utf8'));
  const brz = vehicleSource.match(/pub const BRZ: VehicleConfig = VehicleConfig \{([\s\S]*?)\n\};/)?.[1];
  assert.ok(brz, 'missing authoritative BRZ configuration');
  const axles = [
    {name: 'front', forward: numberField(brz, 'front_axle_z'), halfTrack: numberField(brz, 'front_track_width') / 2},
    {name: 'rear', forward: numberField(brz, 'rear_axle_z'), halfTrack: numberField(brz, 'rear_track_width') / 2},
  ];
  assert.deepEqual(axles, [
    {name: 'front', forward: 1.38, halfTrack: 0.84},
    {name: 'rear', forward: -1.22, halfTrack: 0.89},
  ]);

  const nearest = nearestSegment(route.reverse, observation.position);
  assert.ok(nearest.distance < 0.001, `replay witness is ${nearest.distance} m off the reverse guide`);
  assert.ok(nearest.tangent.x < -0.999 && Math.abs(nearest.tangent.z) < 0.001,
    'the recorded witness should be on the straight westbound hillside approach');
  const centerSupport = route.supportAt(observation.position.x, observation.position.z);
  assert.deepEqual(centerSupport, {
    y: 7,
    objectId: 'u4-coastal-road-hillside',
    surfaceId: 'u4-coastal-road-hillside',
  });

  const wheels = wheelPoints(observation.position, nearest.tangent, axles).map(wheel => {
    const support = route.supportAt(wheel.x, wheel.z);
    assert.ok(support, `${wheel.wheel} has no authored pavement at the replay witness`);
    assert.equal(support.surfaceId, 'u4-coastal-road-hillside');
    return {...wheel, supportY: support.y,
      edgeClearanceM: edgeClearance(route.supportAt, wheel, nearest.tangent)};
  });
  assert.equal(wheels.length, 4);
  assert.ok(wheels.every(wheel => Math.abs(wheel.supportY - 7) < 1e-9));
  assert.ok(Math.min(...wheels.map(wheel => wheel.edgeClearanceM)) > 1.31,
    'the outer rear wheel should retain more than 1.31 m of static pavement margin');

  t.diagnostic(JSON.stringify({targetRevision, workflow, observation,
    guideOffsetM: nearest.distance,
    minStaticEdgeClearanceM: Math.min(...wheels.map(wheel => wheel.edgeClearanceM)),
    wheels,
  }));
});

test('a 1.5 m outward displacement makes the same rear wheel miss pavement', async () => {
  const fixtureBytes = await pinnedBytes('fixture');
  const route = coastalRouteCourse(JSON.parse(fixtureBytes));
  const nearest = nearestSegment(route.reverse, observation.position);
  const axles = [
    {name: 'front', forward: 1.38, halfTrack: 0.84},
    {name: 'rear', forward: -1.22, halfTrack: 0.89},
  ];
  const rearOuter = wheelPoints(observation.position, nearest.tangent, axles)
    .find(wheel => wheel.wheel === 'rear:right');
  assert.ok(rearOuter);
  const outward = {x: -nearest.tangent.z * rearOuter.side, z: nearest.tangent.x * rearOuter.side};
  assert.ok(route.supportAt(rearOuter.x, rearOuter.z));
  assert.equal(route.supportAt(rearOuter.x + outward.x * 1.5, rearOuter.z + outward.z * 1.5), null,
    'negative control must leave the authored pavement');
});

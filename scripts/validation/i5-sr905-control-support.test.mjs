import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const roadRevision = '2cdb09d18e4574f0aa9a34d3c7664c9f0415db1f';
const currentMain = 'f786ff72879b2acc134aae3755ae703cfd0e4f34';
const receiptSource = '734b08ea2425db616b4d0e41e6132f7e1406d1a0';
const navigationSha256 = '361d9424ddedd0cefd751174e4da857a7dc44049a6857aa694e585ee6a32c99f';
const collisionSha256 = 'afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9';
const roadCheckout = resolve(process.env.ROAD_RELEASE_CHECKOUT ?? '../Avensky-road-gps');
const root = resolve('.');
const git = (cwd, ...args) => execFileSync('git', ['-C', cwd, ...args], {
  encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
}).trim();
const bytes = (cwd, revision, path) => execFileSync('git', ['-C', cwd, 'show', `${revision}:${path}`], {
  maxBuffer: 64 * 1024 * 1024,
});
const json = (cwd, revision, path) => JSON.parse(bytes(cwd, revision, path));
const hash = value => createHash('sha256').update(value).digest('hex');

function tireSamples(movement, spacingM = 0.025) {
  const [ax, ay, az] = movement.start;
  const [bx, by, bz] = movement.end;
  const lengthM = Math.hypot(bx - ax, bz - az);
  const dx = (bx - ax) / lengthM, dz = (bz - az) / lengthM;
  const grade = (by - ay) / lengthM;
  const steps = Math.ceil(lengthM / spacingM);
  const samples = [];
  for (const [wheel, along, width, side] of [
    ['FL', 1.38, 1.68, -1], ['FR', 1.38, 1.68, 1],
    ['RL', -1.22, 1.78, -1], ['RR', -1.22, 1.78, 1],
  ]) {
    for (let index = 0; index <= steps; index += 1) {
      const stationM = lengthM * index / steps;
      const across = side * width / 2;
      samples.push({ wheel, stationM,
        x: ax + dx * (stationM + along) + dz * across,
        y: ay + grade * (stationM + along),
        z: az + dz * (stationM + along) - dx * across });
    }
  }
  return { lengthM, samples };
}

function traceMovement(RAPIER, movement, worlds, allowedIds) {
  const { lengthM, samples } = tireSamples(movement);
  const counts = {}, over20mm = {}, over50mm = {};
  let missing = 0, maximumM = 0, totalM = 0, worst = null;
  for (const sample of samples) {
    const ray = new RAPIER.Ray({ x:sample.x, y:sample.y + 3, z:sample.z }, { x:0, y:-1, z:0 });
    const combined = worlds.combined.castRay(ray, 6, true);
    const ramp = worlds.ramp.castRay(ray, 6, true);
    const sr905 = worlds.sr905.castRay(ray, 6, true);
    if (!combined || !ramp || !sr905) { missing += 1; continue; }
    const id = combined.collider.parent().userData.id;
    assert.ok(allowedIds.has(id), `undeclared support owner ${id}`);
    counts[id] = (counts[id] ?? 0) + 1;
    const differenceM = Math.abs(ramp.toi - sr905.toi);
    totalM += differenceM;
    if (differenceM > 0.02) over20mm[sample.wheel] = (over20mm[sample.wheel] ?? 0) + 1;
    if (differenceM > 0.05) over50mm[sample.wheel] = (over50mm[sample.wheel] ?? 0) + 1;
    if (differenceM > maximumM) {
      maximumM = differenceM;
      worst = { ...sample, differenceM };
    }
  }
  return { direction:movement.direction, lengthM, samples:samples.length, missing,
    combinedOwners:counts, maximumM, meanM:totalM / (samples.length - missing),
    over20mm:Object.values(over20mm).reduce((sum, value) => sum + value, 0),
    over50mm:Object.values(over50mm).reduce((sum, value) => sum + value, 0),
    over20mmByWheel:over20mm, over50mmByWheel:over50mm, worst };
}

test('current-main I-5/SR-905 control retains four tire rays in both directions and exposes the overlapping-height witness', async t => {
  assert.equal(git(roadCheckout, 'rev-parse', 'HEAD'), roadRevision);
  assert.equal(git(roadCheckout, 'status', '--porcelain', '--',
    'frontend/scripts/i5-sr905-road-release.mjs',
    'frontend/tests/fixtures/i5-sr905-road-release.json'), '');
  const fixture = json(roadCheckout, roadRevision,
    'frontend/tests/fixtures/i5-sr905-road-release.json');
  assert.equal(fixture.releaseId, 'south-bay-i5-sr905-control-v1');
  assert.equal(fixture.sourceRevision, receiptSource);

  const navBytes = bytes(root, currentMain,
    'avenlab-server/src/assets/navigation/binational_practice.json');
  const mapBytes = bytes(root, currentMain,
    'avenlab-server/src/assets/blocks/binational_practice_colliders.json');
  assert.equal(hash(navBytes), navigationSha256);
  assert.equal(hash(mapBytes), collisionSha256);
  assert.equal(fixture.navigationSha256, navigationSha256);
  assert.equal(fixture.collisionSha256, collisionSha256);
  const nav = JSON.parse(navBytes), map = JSON.parse(mapBytes);
  assert.equal(nav.map_id, fixture.mapId);
  assert.equal(map.map_id, fixture.mapId);

  for (const movement of fixture.movements) {
    const lane = nav.lanes[movement.laneIndex];
    assert.ok(lane, `missing directed connector lane ${movement.laneIndex}`);
    assert.equal(lane.road, 'bi-i5-905-ramp-0');
    assert.equal(lane.from, movement.fromNode);
    assert.equal(lane.to, movement.toNode);
    assert.deepEqual([lane.start.x, lane.start.y, lane.start.z], movement.start);
    assert.deepEqual([lane.end.x, lane.end.y, lane.end.z], movement.end);
    assert.ok(Math.abs(movement.authoredGameGradePct) <= 6,
      `${movement.direction} grade exceeds the recorded road gate`);
    const outgoing = new Set(lane.next.map(index => nav.lanes[index]?.road));
    assert.ok([...outgoing].every(road => movement.outgoingRoadIds.includes(road)),
      `${movement.direction} reaches an unrecorded road level`);
    assert.ok(movement.outgoingRoadIds.every(road => outgoing.has(road)),
      `${movement.direction} lost a recorded outgoing road level`);
  }

  const supportIds = new Set(fixture.supports.map(record => record.id));
  assert.equal(supportIds.size, fixture.supports.length);
  const support = map.authored_layout.objects.filter(object => supportIds.has(object.id));
  assert.equal(support.length, supportIds.size);
  for (const object of support) {
    assert.ok(object.solid && object.terrain?.surface === 'firm', `invalid support ${object.id}`);
  }
  const ramp = support.find(object => object.id === 'bi-i5-905-ramp-0');
  const sr905 = support.find(object => object.id === 'bi-sr905-west-0');
  assert.ok(ramp && sr905);

  const require = createRequire(resolve(root, 'frontend/package.json'));
  const RAPIER = require('@dimforge/rapier3d-compat');
  await RAPIER.init();
  const { makeWorld } = await import(pathToFileURL(resolve(root,
    'frontend/tests/fixtures/threeCityCollisionWorld.mjs')));
  const worlds = { combined:makeWorld({ objects:support }), ramp:makeWorld({ objects:[ramp] }),
    sr905:makeWorld({ objects:[sr905] }) };
  try {
    const results = fixture.movements.map(movement =>
      traceMovement(RAPIER, movement, worlds, supportIds));
    t.diagnostic(JSON.stringify({ roadRevision, currentMain, navigationSha256,
      collisionSha256, results }));
    assert.deepEqual(results.map(result => result.direction), ['i5-to-sr905', 'sr905-to-i5']);
    assert.ok(results.every(result => Math.abs(result.lengthM - 50.544369844406056) < 1e-9));
    assert.ok(results.every(result => result.samples === 8092 && result.missing === 0));
    assert.deepEqual(results.map(result => result.combinedOwners), [
      { 'bi-sr905-west-0':8092 }, { 'bi-sr905-west-0':8092 },
    ]);
    // This is a reproduced source defect, not a native contact failure. Keep the
    // witness bounded so a geometry change requires a fresh independent result.
    assert.ok(results[0].maximumM >= 0.105 && results[0].maximumM <= 0.107);
    assert.ok(results[1].maximumM >= 0.084 && results[1].maximumM <= 0.086);
    assert.equal(results[0].over20mm, 6755);
    assert.equal(results[0].over50mm, 3444);
    assert.equal(results[1].over20mm, 6555);
    assert.equal(results[1].over50mm, 2719);
  } finally {
    for (const world of Object.values(worlds)) world.free();
  }
});

test('synthetic identical pavement owners produce no vertical disagreement', async () => {
  const fixture = json(roadCheckout, roadRevision,
    'frontend/tests/fixtures/i5-sr905-road-release.json');
  const map = json(root, currentMain,
    'avenlab-server/src/assets/blocks/binational_practice_colliders.json');
  const sr905 = map.authored_layout.objects.find(object => object.id === 'bi-sr905-west-0');
  assert.ok(sr905);
  const twin = structuredClone(sr905);
  twin.id = 'bi-i5-905-ramp-0';
  const require = createRequire(resolve(root, 'frontend/package.json'));
  const RAPIER = require('@dimforge/rapier3d-compat');
  await RAPIER.init();
  const { makeWorld } = await import(pathToFileURL(resolve(root,
    'frontend/tests/fixtures/threeCityCollisionWorld.mjs')));
  const worlds = { combined:makeWorld({ objects:[sr905, twin] }),
    ramp:makeWorld({ objects:[twin] }), sr905:makeWorld({ objects:[sr905] }) };
  try {
    const result = traceMovement(RAPIER, fixture.movements[0], worlds,
      new Set([sr905.id, twin.id]));
    assert.equal(result.missing, 0);
    assert.equal(result.maximumM, 0);
    assert.equal(result.over20mm, 0);
    assert.equal(result.over50mm, 0);
  } finally {
    for (const world of Object.values(worlds)) world.free();
  }
});

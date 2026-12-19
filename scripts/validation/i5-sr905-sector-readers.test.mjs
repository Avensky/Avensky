import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = fileURLToPath(new URL('../../', import.meta.url));
const main = 'f786ff72879b2acc134aae3755ae703cfd0e4f34';
const road = 'f311e2ca52ea68859198413a12b00d5a5b322749';
const collisionSha256 = 'afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9';
const navigationSha256 = '361d9424ddedd0cefd751174e4da857a7dc44049a6857aa694e585ee6a32c99f';
const candidateSha256 = '09c56630774320a0aaeaee809fdc0ecb1e0ecf05619e0a7b4fc32d20e071c7aa';
const cellM = 512;
const mapPath = 'avenlab-server/src/assets/blocks/binational_practice_colliders.json';
const navigationPath = 'avenlab-server/src/assets/navigation/binational_practice.json';
const movementLanes = [4290, 4291];
const successorLanes = [4156, 4157, 4158, 4159, 3603, 3604, 3605, 3606, 3607, 3608];
const supportIds = ['bi-i5-0-1', 'bi-i5-1-0', 'bi-i5-905-ramp-0',
  'bi-sr905-west-0', 'bi-sr905-0'];
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const git = (...args) => execFileSync('git', args, {cwd:root, maxBuffer:64*1024*1024});
const key = (x, z) => `s_${x}_${z}`;
const pointCell = ({x, z}) => key(Math.floor(x / cellM), Math.floor(z / cellM));

function materializeCandidate(t) {
  for (const revision of [main, road])
    assert.equal(git('cat-file', '-t', revision).toString().trim(), 'commit');
  const scratch = mkdtempSync(join(tmpdir(), 'avensky-i5-sr905-sector-'));
  const roadRoot = join(scratch, 'road');
  mkdirSync(roadRoot);
  t.after(() => rmSync(scratch, {recursive:true, force:true}));
  const archive = git('archive', road, '--',
    'frontend/scripts/i5-sr905-receiver-fit.mjs',
    'frontend/scripts/i5-sr905-support-footprint.mjs',
    'frontend/src/worldBuilder/document',
    'frontend/tests/fixtures/i5-sr905-road-release.json');
  execFileSync('tar', ['-xf', '-', '-C', roadRoot], {input:archive});
  return JSON.parse(execFileSync(process.execPath,
    [join(roadRoot, 'frontend/scripts/i5-sr905-receiver-fit.mjs'), main],
    {cwd:root, maxBuffer:32*1024*1024}));
}

function worldPoints(object) {
  assert.ok(object.solid && object.terrain?.surface === 'firm');
  const yaw = object.yaw * Math.PI / 180;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return object.terrain.points.map(([x, y, z]) => {
    const sx = x * object.size[0], sz = z * object.size[2];
    return {x:object.position[0] + sx*c + sz*s,
      y:object.position[1] + y*object.size[1],
      z:object.position[2] - sx*s + sz*c};
  });
}

// The U4 source inventory assigns a placement to every cell touched by its
// transformed collision bounds. Keep this separate from its one stable owner.
function coverage(object) {
  const points = worldPoints(object);
  const minX = Math.min(...points.map(point => point.x));
  const maxX = Math.max(...points.map(point => point.x));
  const minZ = Math.min(...points.map(point => point.z));
  const maxZ = Math.max(...points.map(point => point.z));
  const cells = [];
  for (let x = Math.floor(minX / cellM); x <= Math.floor(maxX / cellM); x += 1)
    for (let z = Math.floor(minZ / cellM); z <= Math.floor(maxZ / cellM); z += 1)
      cells.push(key(x, z));
  return {owner:pointCell({x:object.position[0], z:object.position[2]}), cells:cells.sort()};
}

function laneCells(lane) {
  const lengthM = Math.hypot(lane.end.x-lane.start.x, lane.end.z-lane.start.z);
  assert.ok(lengthM > 0);
  const steps = Math.ceil(lengthM / .25), cells = new Set();
  for (let i=0; i<=steps; i += 1) {
    const t = i/steps;
    cells.add(pointCell({x:lane.start.x+t*(lane.end.x-lane.start.x),
      z:lane.start.z+t*(lane.end.z-lane.start.z)}));
  }
  return [...cells].sort();
}

function audit(objects, navigation) {
  const byId = new Map(objects.map(object => [object.id, object]));
  assert.equal(byId.size, objects.length);
  const placements = Object.fromEntries(objects.map(object => [object.id, coverage(object)]));
  const laneReaders = {};
  for (const index of [...movementLanes, ...successorLanes]) {
    const lane = navigation.lanes[index];
    assert.ok(lane && byId.has(lane.road), `missing road owner for lane ${index}`);
    const cells = laneCells(lane), available = new Set(placements[lane.road].cells);
    const missing = cells.filter(cell => !available.has(cell));
    assert.deepEqual(missing, [], `lane ${index} leaves ${lane.road}'s collision readers`);
    laneReaders[index] = {road:lane.road, cells};
  }
  const references = Object.values(placements).reduce((sum, placement) => sum+placement.cells.length, 0);
  const homeOnlyOmissions = Object.entries(placements).flatMap(([id, placement]) =>
    placement.cells.filter(cell => cell !== placement.owner).map(cell => ({id, cell})));
  return {uniquePlacements:objects.length, readerReferences:references,
    placements, laneReaders, homeOnlyOmissions};
}

test('I-5/SR-905 road release keeps every crossed-sector collider reader after the receiver fit', t => {
  const mapBytes = git('show', `${main}:${mapPath}`);
  const navigationBytes = git('show', `${main}:${navigationPath}`);
  assert.equal(digest(mapBytes), collisionSha256);
  assert.equal(digest(navigationBytes), navigationSha256);
  const map = JSON.parse(mapBytes), navigation = JSON.parse(navigationBytes);
  const source = supportIds.map(id => {
    const matches = map.authored_layout.objects.filter(object => object.id === id);
    assert.equal(matches.length, 1, `ambiguous support ${id}`);
    return matches[0];
  });
  const candidate = materializeCandidate(t);
  assert.equal(candidate.candidateId, 'south-bay-i5-sr905-receiver-fit-v1');
  assert.equal(candidate.candidateSha256, candidateSha256);
  const replacements = new Map(candidate.replacements.map(object => [object.id, object]));
  const fitted = source.map(object => replacements.get(object.id) ?? object);
  const control = audit(source, navigation), result = audit(fitted, navigation);

  assert.equal(result.uniquePlacements, 5);
  assert.equal(result.readerReferences, 12);
  assert.deepEqual(result.placements, control.placements,
    'the fit must not silently change sector ownership or collision-reader coverage');
  assert.deepEqual(result.homeOnlyOmissions, [
    {id:'bi-i5-1-0',cell:'s_1_4'}, {id:'bi-i5-1-0',cell:'s_2_3'},
    {id:'bi-i5-1-0',cell:'s_2_4'}, {id:'bi-sr905-west-0',cell:'s_1_3'},
    {id:'bi-sr905-west-0',cell:'s_1_4'}, {id:'bi-sr905-west-0',cell:'s_2_3'},
    {id:'bi-sr905-0',cell:'s_2_3'},
  ], 'home-sector-only residency must reproduce the seven missing readers');
  assert.deepEqual(result.laneReaders[3606].cells, ['s_1_3','s_2_3','s_2_4']);
  assert.deepEqual(result.laneReaders[3607].cells, ['s_1_3','s_2_3','s_2_4']);
  assert.deepEqual(result.laneReaders[3608].cells, ['s_1_3','s_2_3','s_2_4']);

  const broken = structuredClone(result.placements);
  broken['bi-i5-1-0'].cells = broken['bi-i5-1-0'].cells.filter(cell => cell !== 's_2_3');
  assert.ok(result.laneReaders[3606].cells.some(cell => !broken['bi-i5-1-0'].cells.includes(cell)),
    'control must expose a missing crossed-sector reader');
  t.diagnostic(JSON.stringify({main, road, collisionSha256, navigationSha256,
    candidate:candidate.candidateId, candidateSha256, cellM, control, result}));
});

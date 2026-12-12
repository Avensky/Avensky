// Resolve the installed inputs for the short BRZ replay before launching physics.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const [revision, profile = 'control', ...extra] = process.argv.slice(2);
assert.ok(extra.length === 0 && ['control', 'candidate'].includes(profile),
  'usage: coronado-village-replay-input.mjs <commit> [control|candidate]');
assert.match(revision ?? '', /^[0-9a-f]{40}$/, 'supply the full target commit SHA');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
function installed(path, expected) {
  const blob = git('rev-parse', revision + ':avenlab-server/src/assets/' + path).trim();
  assert.equal(blob, expected, 'different installed replay input: ' + path);
  return JSON.parse(git('cat-file', 'blob', blob));
}
const navigationBlob = '3d761d2086b138e45590b1c80a8f42c83f7b1dd0';
const colliderBlob = profile === 'candidate'
  ? '0971d06a474bbdd1637dfcbd9231a6f936e66b6b'
  : '9760b926c3f86e3dd16340026657f28af3b140f1';
const navigation = installed('navigation/binational_practice.json', navigationBlob);
const scene = installed('blocks/binational_practice_colliders.json', colliderBlob);
const lanes = [4600, 4602];
const [bridge, village] = lanes.map(id => navigation.lanes[id]);
assert.equal(navigation.map_id, 'binational_practice');
assert.equal(scene.map_id, navigation.map_id);
assert.equal(bridge.road, 'bay-bridge-1');
assert.equal(village.road, 'bay-village-0');
assert.ok(bridge.next.includes(lanes[1]) && bridge.to === village.from);
for (const id of [bridge.road, village.road, 'bay-park-0', 'binational-land-12-30']) {
  assert.ok(scene.authored_layout.objects.some(object => object.id === id && object.solid), id);
}
console.log(JSON.stringify({ revision, profile, map: scene.map_id, navigationBlob, colliderBlob, lanes,
  approachStart: bridge.start, bridgeEnd: bridge.end, villageStart: village.start, departureEnd: village.end,
  validationStation: { x: -129.53775, y: 2.95356, z: 353.23859 } }, null, 2));

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import test from 'node:test';

const targetRevision = '74bc6a666d237c1f12f793c1c63298189252d680';
const sourceHashes = new Map([
  ['avenlab-server/src/world/block_colliders.rs',
    '44b448ab56a2733116bfc8513f1f9e5af04137dc4d63797e91ec85eb3844d083'],
  ['avenlab-server/src/world_sessions/regional.rs',
    'c0daa766896ef5570aa3f9642b7c6b8399a5b62236c501788732de81491792ad'],
  ['frontend/src/net/regionalStreamClient.ts',
    '6ac443e09e6c26347a4b61c06656a6b958490928d3208524da093c4efd3c5e38'],
  ['frontend/src/store/world/regionalStreamStore.ts',
    '1eb191ac2310b8d86743edb7f52618e3c8fb952b7cb0be8b8d2d56a549ebc48d'],
  ['frontend/src/world/RegionalWorldStream.tsx',
    'e31539752289673bf4299d256e6a3da36548b7ed9bf356a5d7e789b5e9e483ee'],
  ['avenlab-server/src/assets/blocks/binational_practice_colliders.json',
    'afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9'],
]);

function readPinned(path) {
  const bytes = execFileSync('git', ['show', `${targetRevision}:${path}`], {
    maxBuffer: 128 * 1024 * 1024,
  });
  assert.equal(createHash('sha256').update(bytes).digest('hex'), sourceHashes.get(path), path);
  return bytes;
}

function digest(value) {
  return createHash('sha256').update(JSON.stringify(value)).digest();
}

function collisionTuple(object) {
  return [object.piece, object.position, object.size, object.yaw, object.color,
    object.solid, object.parts, object.terrain ?? null, object.road ?? null,
    object.model ?? null];
}

function releaseDigest(objects) {
  const entries = [];
  for (const [objectIndex, object] of objects.entries()) {
    if (object.solid && object.vehicle == null) {
      entries.push([objectIndex, object.id, [...digest(collisionTuple(object))]]);
    }
  }
  return digest(entries).toString('hex');
}

function syntheticObjects() {
  return [
    {id:'road-a', name:'Road A', piece:'terrain-grid', position:[0,1,2], size:[10,1,5],
      yaw:0, color:'#474c4d', locked:false, solid:true, parts:[],
      terrain:{surface:'firm', columns:2, points:[[0,0,0],[1,0,0],[0,0,1],[1,0,1]]}},
    {id:'water', name:'Water', piece:'coastal-water-visual', position:[0,0,0], size:[1,1,1],
      yaw:0, color:'#000000', locked:false, solid:false, parts:[]},
    {id:'bridge-b', name:'Bridge B', piece:'bridge-deck', position:[12,4,2], size:[8,1,5],
      yaw:0, color:'#555555', locked:false, solid:true,
      parts:[{shape:'box', position:[0,0,0], size:[1,1,1], solid:true}]},
    {id:'vehicle', name:'Vehicle', piece:'car', position:[0,0,0], size:[1,1,1],
      yaw:0, color:'#ffffff', locked:false, solid:true, parts:[], vehicle:{kind:'car'}},
  ];
}

test('pin the exact IW1 release-identity implementation and South Bay collision source', t => {
  const colliders = JSON.parse(readPinned(
    'avenlab-server/src/assets/blocks/binational_practice_colliders.json'));
  const objects = colliders.authored_layout.objects;
  const controls = new Map([
    ['bi-i5-0-1', 192],
    ['bi-i5-1-0', 193],
    ['bi-sr905-west-0', 208],
    ['bi-sr905-0', 209],
    ['bi-i5-905-ramp-0', 214],
  ]);

  assert.equal(colliders.map_id, 'binational_practice');
  assert.equal(objects.length, 2468);
  assert.equal(objects.filter(object => object.solid && object.vehicle == null).length, 2037);
  for (const [id, index] of controls) {
    assert.equal(objects[index].id, id);
    assert.equal(objects[index].solid, true);
    assert.equal(objects[index].vehicle, undefined);
  }
  t.diagnostic(JSON.stringify({targetRevision, collisionRevision:sourceHashes.get(
    'avenlab-server/src/assets/blocks/binational_practice_colliders.json'),
  controls:Object.fromEntries(controls), authoredObjects:objects.length, nativeCollisionEntries:2037}));
});

test('independently reproduce the release digest contract and its mutation boundaries', () => {
  const objects = syntheticObjects();
  const baseline = releaseDigest(objects);
  assert.equal(baseline, 'f38089b3a7e359153c3f20a191e63b9baf7156ed566b04019edb2d4bb312e430');

  const renamed = structuredClone(objects);
  renamed[0].name = 'Visual label only';
  renamed[0].locked = true;
  assert.equal(releaseDigest(renamed), baseline, 'editor-only fields do not change collision identity');

  const moved = structuredClone(objects);
  moved[0].position[1] += 1;
  assert.notEqual(releaseDigest(moved), baseline, 'collision geometry changes release identity');

  const recolored = structuredClone(objects);
  recolored[2].color = '#555556';
  assert.notEqual(releaseDigest(recolored), baseline, 'release-bound authored input changes identity');

  const renamedId = structuredClone(objects);
  renamedId[2].id = 'bridge-c';
  assert.notEqual(releaseDigest(renamedId), baseline, 'durable object IDs are release identity');

  const reordered = structuredClone(objects);
  [reordered[0], reordered[2]] = [reordered[2], reordered[0]];
  assert.notEqual(releaseDigest(reordered), baseline, 'original authored slots are release identity');

  const visualChange = structuredClone(objects);
  visualChange[1].position[0] += 100;
  assert.equal(releaseDigest(visualChange), baseline, 'non-solid visuals do not enter native identity');

  const vehicleChange = structuredClone(objects);
  vehicleChange[3].position[0] += 100;
  assert.equal(releaseDigest(vehicleChange), baseline, 'vehicle entries remain outside static collision identity');
});

test('bind server admission and client readiness to the same collision release identity', () => {
  const block = readPinned('avenlab-server/src/world/block_colliders.rs').toString();
  const server = readPinned('avenlab-server/src/world_sessions/regional.rs').toString();
  const client = readPinned('frontend/src/net/regionalStreamClient.ts').toString();
  const store = readPinned('frontend/src/store/world/regionalStreamStore.ts').toString();
  const stream = readPinned('frontend/src/world/RegionalWorldStream.tsx').toString();

  assert.match(block, /object\.piece\.as_str\(\),[\s\S]*object\.model,/);
  assert.match(block, /if object\.solid && object\.vehicle\.is_none\(\)/);
  assert.match(server, /snapshot\.collision_index_digest == index\.release_digest\(\)/);
  assert.ok(server.indexOf('snapshot.collision_index_digest == index.release_digest()') <
    server.indexOf('for reader in &snapshot.readers'),
  'release identity must be rejected before requested object resolution');

  assert.match(server, /"collision_index_digest":scope\.collision_index_digest/);
  assert.match(server, /request\.collision_index_digest != scope\.collision_index_digest/);
  assert.ok(client.includes('!/^[a-f0-9]{64}$/.test(item.collision_index_digest)'));
  assert.match(store, /a\.collision_index_digest === b\.collision_index_digest/);
  assert.match(stream, /server\.source_hash, server\.collision_index_digest, server\.epoch/);
});

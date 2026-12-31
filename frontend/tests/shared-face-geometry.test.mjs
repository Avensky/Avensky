import assert from 'node:assert/strict';
import test from 'node:test';
import {
  Bone, BufferGeometry, Float32BufferAttribute, Group, InterleavedBuffer,
  InterleavedBufferAttribute, MeshStandardMaterial, Skeleton, SkinnedMesh,
} from 'three';
import { createServer } from 'vite';

let vite, addVillagerFaceShapes, prepareVillagerFaceLook, acquireSharedFaceGeometry;
test.before(async () => {
  vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
  ({ addVillagerFaceShapes, prepareVillagerFaceLook } = await vite.ssrLoadModule('/src/game/characters/villagerFace.ts'));
  ({ acquireSharedFaceGeometry } = await vite.ssrLoadModule('/src/game/characters/sharedFaceGeometry.ts'));
});
test.after(async () => { await vite?.close(); });

function sourceGeometry() {
  return new BufferGeometry()
    .setAttribute('position', new Float32BufferAttribute([.03, 1.55, .09, -.03, 1.55, .09, .04, 1.50, .09], 3))
    .setAttribute('normal', new Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3))
    .setAttribute('skinIndex', new Float32BufferAttribute(new Float32Array(12), 4))
    .setAttribute('skinWeight', new Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4))
    .setIndex([0, 1, 2]);
}

function actor(source, { female = true, animate = true, material = 'MAT_SkinFace' } = {}) {
  const root = new Group(), face = new Group(), bone = new Bone();
  face.name = female ? 'HEAD_FACE4' : 'HEAD_WARRIOR';
  bone.name = 'head';
  root.add(face, bone);
  const mesh = new SkinnedMesh(source, new MeshStandardMaterial({ name: material }));
  mesh.bind(new Skeleton([bone]));
  face.add(mesh);
  const release = addVillagerFaceShapes(root, female, animate);
  return { root, mesh, bone, release };
}

test('live actors share derived face geometry while pose, dye and expressions remain independent', () => {
  const source = sourceGeometry(), first = actor(source), second = actor(source);
  try {
    assert.equal(first.mesh.geometry, second.mesh.geometry);
    assert.notEqual(first.mesh.geometry, source);
    assert.notEqual(first.mesh.skeleton, second.mesh.skeleton);
    assert.notEqual(first.mesh.material, second.mesh.material);
    assert.notEqual(first.mesh.morphTargetInfluences, second.mesh.morphTargetInfluences);
    first.bone.rotation.x = .7;
    first.mesh.material.color.set('#ff0000');
    first.mesh.morphTargetInfluences[first.mesh.morphTargetDictionary.smile] = .8;
    prepareVillagerFaceLook(first.root)('vesper-soft-contour');
    assert.equal(second.bone.rotation.x, 0);
    assert.equal(second.mesh.material.color.getHex(), 0xffffff);
    assert.ok(second.mesh.morphTargetInfluences.every(value => value === 0));
    assert.deepEqual(source.morphAttributes, {});
  } finally { first.release(); second.release(); }
});

test('rig, animation and material role variants never share incompatible morphs', () => {
  const source = sourceGeometry();
  const actors = [actor(source), actor(source, { female: false }), actor(source, { animate: false }),
    actor(source, { material: 'MAT_LashBrow' }), actor(source.clone())];
  try {
    assert.equal(new Set(actors.map(({ mesh }) => mesh.geometry)).size, actors.length);
    assert.deepEqual(Object.keys(actors[2].mesh.morphTargetDictionary), ['vesper-soft-contour', 'vesper-defined-contour']);
    assert.deepEqual(Object.keys(actors[1].mesh.morphTargetDictionary), ['smile', 'brow', 'blink', 'blinkLeft', 'blinkRight']);
    assert.notDeepEqual([...actors[0].mesh.geometry.morphAttributes.position[0].array],
      [...actors[3].mesh.geometry.morphAttributes.position[0].array]);
  } finally { actors.forEach(({ release }) => release()); }
});

test('source revisions admit a new immutable result without invalidating current actors', () => {
  const source = sourceGeometry(), previous = actor(source);
  const original = [...previous.mesh.geometry.attributes.position.array];
  source.attributes.position.setX(0, .075);
  source.attributes.position.needsUpdate = true;
  const current = actor(source);
  try {
    assert.notEqual(previous.mesh.geometry, current.mesh.geometry);
    assert.deepEqual([...previous.mesh.geometry.attributes.position.array], original);
    assert.equal(current.mesh.geometry.attributes.position.getX(0), source.attributes.position.getX(0));
    previous.release();
    const next = actor(source);
    try { assert.equal(next.mesh.geometry, current.mesh.geometry); } finally { next.release(); }
  } finally { previous.release(); current.release(); }
});

test('attribute replacements, topology and draw selection are included in the reuse key', () => {
  const source = sourceGeometry(), leases = [];
  const acquire = () => { const lease = acquireSharedFaceGeometry(source, 'test', () => source.clone()); leases.push(lease); return lease.geometry; };
  try {
    const first = acquire();
    source.setAttribute('normal', source.attributes.normal.clone());
    const replaced = acquire();
    source.setIndex([2, 1, 0]);
    const indexed = acquire();
    source.setDrawRange(1, 2);
    const drawn = acquire();
    source.addGroup(1, 2, 0);
    const grouped = acquire();
    assert.equal(new Set([first, replaced, indexed, drawn, grouped]).size, 5);
    assert.equal(acquire(), grouped);
  } finally { leases.forEach(lease => lease.release()); }
});

test('interleaved attribute updates use the backing buffer revision', () => {
  const source = sourceGeometry(), storage = new InterleavedBuffer(new Float32Array([.03, 1.55, .09, 0, -.03, 1.55, .09, 0, .04, 1.50, .09, 0]), 4);
  source.setAttribute('position', new InterleavedBufferAttribute(storage, 3, 0));
  const first = actor(source), second = actor(source);
  storage.array[0] = .07;
  storage.needsUpdate = true;
  const revised = actor(source);
  try {
    assert.equal(first.mesh.geometry, second.mesh.geometry);
    assert.notEqual(first.mesh.geometry, revised.mesh.geometry);
  } finally { first.release(); second.release(); revised.release(); }
});

test('only the last live owner disposes a derived geometry and reacquisition rebuilds it', () => {
  const source = sourceGeometry(), first = actor(source), second = actor(source);
  let sourceDisposals = 0, derivedDisposals = 0;
  source.addEventListener('dispose', () => sourceDisposals++);
  first.mesh.geometry.addEventListener('dispose', () => derivedDisposals++);
  first.release(); first.release();
  assert.equal(derivedDisposals, 0);
  second.release(); second.release();
  assert.equal(derivedDisposals, 1);
  assert.equal(sourceDisposals, 0);
  const reacquired = actor(source);
  try { assert.notEqual(reacquired.mesh.geometry, first.mesh.geometry); } finally { reacquired.release(); }
});

test('a superseded actor cannot remove a newer cache generation when it leaves last', () => {
  const source = sourceGeometry(), original = actor(source);
  source.attributes.position.needsUpdate = true;
  const revision = actor(source);
  revision.release();
  const recreated = actor(source);
  original.release();
  const peer = actor(source);
  try { assert.equal(peer.mesh.geometry, recreated.mesh.geometry); } finally { recreated.release(); peer.release(); }
});

test('authored morphs and unanimated Rook geometry remain source owned', () => {
  const source = sourceGeometry(), stock = actor(source, { female: false, animate: false });
  source.morphAttributes.position = [new Float32BufferAttribute(new Float32Array(9), 3)];
  const authored = actor(source);
  let disposals = 0;
  source.addEventListener('dispose', () => disposals++);
  assert.equal(stock.mesh.geometry, source);
  assert.equal(authored.mesh.geometry, source);
  stock.release(); authored.release();
  assert.equal(disposals, 0);
});

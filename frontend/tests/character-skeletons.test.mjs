import test from 'node:test';
import assert from 'node:assert/strict';
import { Bone, BoxGeometry, DetachedBindMode, Float32BufferAttribute, Group, Matrix4, MeshStandardMaterial, Skeleton, SkinnedMesh, Uint16BufferAttribute, Vector3 } from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { WebGLObjects } from 'three/src/renderers/webgl/WebGLObjects.js';
import { shareCharacterSkeletons } from '../src/game/characters/characterSkeletons.ts';

function fixture() {
  const root = new Group(), hip = new Bone(), head = new Bone();
  hip.name = 'hip'; head.name = 'head'; head.position.y = 1; hip.add(head); root.add(hip);
  root.updateMatrixWorld(true);
  const skeleton = new Skeleton([hip, head]);
  const geometry = new BoxGeometry(.2, 1, .2), count = geometry.attributes.position.count;
  geometry.setAttribute('skinIndex', new Uint16BufferAttribute(Array.from({ length: count * 4 }, (_, i) => i % 4 === 1 ? 1 : 0), 4));
  geometry.setAttribute('skinWeight', new Float32BufferAttribute(Array.from({ length: count * 4 }, (_, i) => i % 4 < 2 ? .5 : 0), 4));
  const material = new MeshStandardMaterial();
  for (let i = 0; i < 3; i++) {
    const mesh = new SkinnedMesh(geometry, material); mesh.name = `part-${i}`;
    root.add(mesh); mesh.bind(skeleton, new Matrix4().makeTranslation(i * .05, 0, 0));
  }
  return { root, skeleton, dispose() { skeleton.dispose(); geometry.dispose(); material.dispose(); } };
}
function parts(root) { const result = []; root.traverse(mesh => { if (mesh.isSkinnedMesh) result.push(mesh); }); return result; }
function owned(root) { return new Set(parts(root).map(mesh => mesh.skeleton)); }
function posedVertices(root) {
  root.updateMatrixWorld(true);
  return parts(root).map(mesh => Array.from({ length: mesh.geometry.attributes.position.count }, (_, index) =>
    mesh.applyBoneTransform(index, new Vector3().fromBufferAttribute(mesh.geometry.attributes.position, index)).toArray()));
}

test('one actor shares an exact bone palette while preserving each mesh bind and posed vertices', () => {
  const source = fixture(), actor = clone(source.root), ownership = owned(actor), meshes = parts(actor);
  const preferred = meshes[1].skeleton;
  meshes[2].bindMode = DetachedBindMode;
  actor.getObjectByName('head').rotation.z = .47; actor.getObjectByName('hip').position.x = .2;
  const before = posedVertices(actor);
  const binds = meshes.map(mesh => [mesh.bindMatrix.clone(), mesh.bindMatrixInverse.clone(), mesh.bindMode]);
  assert.equal(ownership.size, 3, 'SkeletonUtils creates one palette per mesh');
  shareCharacterSkeletons([actor], ownership, preferred);
  assert.equal(ownership.size, 1); assert.equal([...ownership][0], preferred);
  for (const [index, mesh] of meshes.entries()) {
    assert.equal(mesh.skeleton, preferred);
    assert(mesh.bindMatrix.equals(binds[index][0]));
    assert(mesh.bindMatrixInverse.equals(binds[index][1]));
    assert.equal(mesh.bindMode, binds[index][2]);
  }
  assert.deepEqual(posedVertices(actor), before, 'sharing changes no skinned vertex');
  assert(parts(source.root).every(mesh => mesh.skeleton === source.skeleton));
  assert.notEqual(preferred, source.skeleton); assert.notEqual(preferred.bones[0], source.skeleton.bones[0]);
  ownership.forEach(skeleton => skeleton.dispose()); source.dispose();
});

test('different bone orders and even a small inverse bind change keep separate palettes', () => {
  const source = fixture(), actor = clone(source.root), meshes = parts(actor), ownership = owned(actor);
  const order = meshes[1].skeleton;
  order.bones.reverse(); order.boneInverses = [...order.boneInverses].reverse();
  const changed = meshes[2].skeleton;
  changed.boneInverses = changed.boneInverses.map(matrix => matrix.clone());
  changed.boneInverses[0].elements[12] += 1e-8;
  shareCharacterSkeletons([actor], ownership);
  assert.equal(ownership.size, 3, 'compatibility is exact, never a tolerance or bone-name match');
  assert.equal(meshes[1].skeleton, order); assert.equal(meshes[2].skeleton, changed);
  ownership.forEach(skeleton => skeleton.dispose()); source.dispose();
});

test('two players keep independent bones, poses, palettes and renderer updates', () => {
  const source = fixture(), a = clone(source.root), b = clone(source.root), ownershipA = owned(a), ownershipB = owned(b);
  shareCharacterSkeletons([a], ownershipA); shareCharacterSkeletons([b], ownershipB);
  const skeletonA = [...ownershipA][0], skeletonB = [...ownershipB][0];
  assert.notEqual(skeletonA, skeletonB); assert.notEqual(skeletonA.bones[0], skeletonB.bones[0]);
  const otherBefore = posedVertices(b);
  a.getObjectByName('head').rotation.x = .7;
  assert.deepEqual(posedVertices(b), otherBefore); assert.notDeepEqual(posedVertices(a), otherBefore);
  let updates = 0;
  for (const skeleton of [skeletonA, skeletonB]) {
    const update = skeleton.update;
    skeleton.update = function () { updates++; update.call(this); };
  }
  const info = { render: { frame: 1 } };
  const objects = WebGLObjects({}, { get: (_, geometry) => geometry, update() {} }, {}, info);
  for (let pass = 0; pass < 2; pass++) for (const mesh of [...parts(a), ...parts(b)]) objects.update(mesh);
  assert.equal(updates, 2, 'Three updates once per actor, across all parts/passes in a frame');
  info.render.frame++;
  for (const mesh of [...parts(a), ...parts(b)]) objects.update(mesh);
  assert.equal(updates, 4, 'both actors continue updating in the next frame');
  objects.dispose(); ownershipA.forEach(skeleton => skeleton.dispose()); ownershipB.forEach(skeleton => skeleton.dispose()); source.dispose();
});

test('appended hair and detached pieces join the actor palette and every owned texture is disposed once', () => {
  const source = fixture(), actor = clone(source.root), ownership = owned(actor), meshes = parts(actor);
  const preferred = meshes[1].skeleton, detached = new Group();
  const extra = new SkinnedMesh(meshes[0].geometry, meshes[0].material);
  extra.bind(preferred.clone(), meshes[0].bindMatrix); detached.add(extra);
  const original = [...ownership, extra.skeleton], disposals = new Map();
  for (const skeleton of original) {
    skeleton.computeBoneTexture();
    skeleton.boneTexture.addEventListener('dispose', () => disposals.set(skeleton, (disposals.get(skeleton) ?? 0) + 1));
  }
  // Include an old part retained by the owner but removed by wardrobe assembly.
  meshes[2].removeFromParent();
  shareCharacterSkeletons([actor, detached, detached], ownership, preferred);
  assert.equal(extra.skeleton, preferred); assert.equal(ownership.size, 1);
  assert.equal(disposals.size, 3, 'only redundant owned palettes are released during preparation');
  assert.equal(disposals.get(preferred), undefined);
  shareCharacterSkeletons([actor, detached], ownership, preferred);
  assert.equal(disposals.size, 3, 'a repeated preparation step never disposes a palette twice');
  ownership.forEach(skeleton => skeleton.dispose());
  assert.deepEqual([...disposals.values()], [1, 1, 1, 1]);
  assert.equal(source.skeleton.boneTexture, null, 'cached GLTF skeleton is never allocated or disposed');
  source.dispose();
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { Bone, Group, Mesh, MeshStandardMaterial, BoxGeometry } from 'three';
import { createPreparedHeroLeasePool, preparedHeroKey } from '../src/game/characters/preparedHeroLease.ts';
import { prepareGaragePointLights } from '../src/game/preview/garagePointLights.ts';

test('appearance keys are canonical JSON and independent of insertion order', () => {
  const a = { appearance: { hair: 'natural', color: '#123456' }, id: 'mara-vega', skipped: undefined };
  const b = { id: 'mara-vega', appearance: { color: '#123456', hair: 'natural' } };
  assert.equal(preparedHeroKey(a), preparedHeroKey(b));
  assert.deepEqual(JSON.parse(preparedHeroKey(a)), b);
  assert.notEqual(preparedHeroKey(a), preparedHeroKey({ ...a, id: 'jules-okafor' }));
});

test('one prepared hero moves garage → drive → walk → drive without duplicate allocation or scene theft', () => {
  const pool = createPreparedHeroLeasePool(), garage = new Group(), world = new Group();
  const bone = new Bone(), mesh = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
  bone.name = 'head';
  let prepared = 0, disposed = 0;
  const create = () => { prepared++; const root = new Group(); root.add(bone, mesh); return { root, dispose() { disposed++; } }; };
  const preview = { look: 'selected', sourceTier: 'garage' };
  const owner = Symbol('garage'), driving = Symbol('drive'), walking = Symbol('walk');
  const a = pool.acquire('selected', preview, owner, create, 'real-rig');
  garage.add(a.model.root); bone.rotation.x = 1.2; mesh.visible = false; a.model.root.position.set(3, 4, 5);
  const originalRaycast = mesh.raycast; mesh.raycast = () => {};
  assert.equal(pool.acquire('selected', preview, driving, create, 'real-rig'), null);
  assert.equal(a.model.root.parent, garage, 'overlap never steals the old scene parent');
  assert.equal(prepared, 1);
  a.release();
  assert.equal(a.model.root.parent, null); assert.equal(Math.abs(bone.rotation.x), 0); assert(mesh.visible);
  assert.equal(mesh.raycast, originalRaycast); assert.deepEqual(a.model.root.position.toArray(), [0, 0, 0]);
  const b = pool.acquire('selected', pool.preview('selected'), driving, create, 'real-rig'); world.add(b.model.root);
  a.release(); assert.equal(b.model.root.parent, world, 'stale release cannot detach new owner');
  b.release();
  const c = pool.acquire('selected', preview, walking, create, 'real-rig'); c.release();
  const d = pool.acquire('selected', preview, driving, create, 'real-rig');
  assert.equal(a.model, b.model); assert.equal(b.model, c.model); assert.equal(c.model, d.model);
  assert.equal(prepared, 1); assert.equal(disposed, 0); assert.deepEqual(pool.inspect(), { prepared: 1, active: 1 });
  d.release(); pool.clear();
  assert.equal(disposed, 1); assert.deepEqual(pool.inspect(), { prepared: 0, active: 0 });
  mesh.geometry.dispose(); mesh.material.dispose();
});

test('effect replay, canceled handoff, changed rig and account clear preserve explicit ownership', () => {
  const pool = createPreparedHeroLeasePool(), owner = Symbol('owner');
  let prepared = 0, disposed = 0;
  const create = () => ({ root: (prepared++, new Group()), dispose() { disposed++; } });
  const first = pool.acquire('look', {}, owner, create, 'rig-a');
  const replay = pool.acquire('look', {}, owner, create, 'rig-a');
  first.release(); assert.equal(pool.inspect().active, 1, 'StrictMode stale ticket cannot release replay');
  replay.release();
  const canceled = pool.acquire('look', {}, owner, create, 'rig-a');
  assert.equal(prepared, 1, 'a canceled admission reclaims its original model'); canceled.release();
  const replacement = pool.acquire('look', {}, owner, create, 'rig-b');
  assert.equal(prepared, 2); assert.equal(disposed, 1, 'new fitted attachments replace the old idle rig');
  pool.clear(); assert.equal(disposed, 1, 'logout retires an attached model without disposing it underneath a renderer');
  assert.equal(pool.preview('look'), undefined);
  replacement.release(); replacement.release();
  assert.equal(disposed, 2); assert.deepEqual(pool.inspect(), { prepared: 0, active: 0 });
});

test('idle retention is bounded while look and slot changes preserve separate active owners', () => {
  const pool = createPreparedHeroLeasePool(); let disposed = 0;
  const create = () => ({ root: new Group(), dispose() { disposed++; } });
  const a = pool.acquire('female-slot', {}, Symbol(), create);
  const b = pool.acquire('male-slot', {}, Symbol(), create);
  a.release(); b.release();
  assert.deepEqual(pool.inspect(), { prepared: 1, active: 0 }); assert.equal(disposed, 1);
  pool.clear(); assert.equal(disposed, 2);
});

test('garage bounce and materialization decorators restore before the same materials enter the world', () => {
  const root = new Group(), material = new MeshStandardMaterial(), mesh = new Mesh(new BoxGeometry(), material);
  root.add(mesh);
  const originalCompile = material.onBeforeCompile, originalKey = material.customProgramCacheKey;
  const release = prepareGaragePointLights(root, 'subject', { value: .2 });
  assert.notEqual(material.onBeforeCompile, originalCompile);
  const shader = { uniforms: {}, fragmentShader: '#include <lights_fragment_begin>\n#include <lights_fragment_maps>\n#include <alphatest_fragment>' };
  material.onBeforeCompile(shader, {});
  assert.match(shader.fragmentShader, /iblIrradiance \*= 184/); assert.equal(shader.uniforms.rigCoverage.value, .2);
  release(); release();
  assert.equal(material.onBeforeCompile, originalCompile); assert.equal(material.customProgramCacheKey, originalKey);
  const again = prepareGaragePointLights(root, 'subject');
  assert.notEqual(material.onBeforeCompile, originalCompile, 'returning garage can install its scene decoration again');
  again(); mesh.geometry.dispose(); material.dispose();
});

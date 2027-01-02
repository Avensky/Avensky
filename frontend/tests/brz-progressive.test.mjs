import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { brzProgressive, restoreBrz, splitBrz } from '../scripts/brz-progressive.mjs';

// Synthetic triangles. No source vehicle or renderer needed.
function fixture() {
  const names = ['HOOD', 'WHEEL_FL', 'ENGINE', 'Mesh128_black1_0'];
  const doc = {
    asset: {
      version: '2.0'
    },
    scene: 0,
    scenes: [{
      nodes: [4]
    }],
    nodes: [...names.map((name, mesh) => ({
      name,
      mesh
    })), {
      name: 'root',
      children: [0, 1, 2, 3]
    }],
    meshes: names.map((_, i) => ({
      primitives: [{
        attributes: {
          POSITION: i
        },
        material: 0
      }]
    })),
    materials: [{
      name: 'body'
    }],
    buffers: [{
      byteLength: 160
    }],
    bufferViews: names.map((_, i) => ({
      buffer: 0,
      byteOffset: 40 * i,
      byteLength: 36
    })),
    accessors: names.map((_, i) => ({
      bufferView: i,
      type: 'VEC3',
      componentType: 5126,
      count: 3,
      min: [i, 0, 0],
      max: [i + 1, 1, 0]
    }))
  };
  const text = JSON.stringify(doc),
    size = Math.ceil(text.length / 4) * 4;
  const data = Buffer.alloc(28 + size + 160, 0x45);
  [0x46546c67, 2, data.length, size, 0x4e4f534a].forEach((n, i) => data.writeUInt32LE(n, i * 4));
  data.write(text.padEnd(size), 20);
  data.writeUInt32LE(160, 20 + size);
  data.writeUInt32LE(0x004e4942, 24 + size);
  names.forEach((_, i) => {
    new Float32Array(data.buffer, data.byteOffset + 28 + size + i * 40, 9).set([i, 0, 0, i + 1, 0, 0, i, 1, 0]);
  });
  return data;
}
test('BRZ pack preserves every byte, even alignment padding', () => {
  const original = fixture(),
    parts = splitBrz(original);
  assert.deepEqual(parts.map(p => p.length), [original.length - 80, 40, 40]);
  assert(original.equals(restoreBrz(parts)));
  assert.throws(() => restoreBrz(parts.slice(0, 2)), /length/);
  assert.throws(() => splitBrz(original.subarray(0, original.length - 1)), /incomplete/);
});
test('BRZ promotion coalesces reads and retains the actual painted exterior', async () => {
  const parts = splitBrz(fixture()),
    requests = [],
    stages = [];
  const preview = brzProgressive({
    loader: new GLTFLoader(),
    read: async i => {
      requests.push(i);
      return parts[i];
    },
    commit: (_, i) => stages.push(i)
  });
  const root = await preview.promote(0);
  const hood = root.getObjectByName('HOOD'),
    position = hood.geometry.attributes.position;
  hood.material.color.set('#ca2e40');
  assert.equal(root.getObjectByName('ENGINE'), undefined);
  assert.deepEqual(requests, [0]);
  await Promise.all([preview.promote(1), preview.promote(1)]);
  assert.equal(root.getObjectByName('ENGINE').geometry.attributes.position.getX(0), 2);
  assert.equal(root.getObjectByName('Mesh128_black1_0'), undefined);
  assert.deepEqual(requests, [0, 1]);
  assert.equal(await preview.promote(2), root);
  assert.equal(await preview.promote(0), root);
  assert.equal(root.getObjectByName('HOOD').geometry.attributes.position, position);
  assert.equal(root.getObjectByName('HOOD').material.color.getHexString(), 'ca2e40');
  assert.equal(root.getObjectByName('Mesh128_black1_0').material, hood.material);
  assert.deepEqual(requests, [0, 1, 2]);
  assert.deepEqual(stages, requests);
});
test('BRZ retry fetches only missing bytes and cancellation cannot publish late nodes', async () => {
  const parts = splitBrz(fixture()),
    gate = Promise.withResolvers(),
    requests = [],
    stages = [];
  const preview = brzProgressive({
    loader: new GLTFLoader(),
    read: async i => {
      requests.push(i);
      if (requests.length === 2) throw Error('offline');
      return i === 2 ? gate.promise : parts[i];
    },
    commit: (_, i) => stages.push(i)
  });
  const root = await preview.promote(0);
  await assert.rejects(preview.promote(1), /offline/);
  assert.equal(preview.level, 0);
  assert.equal(await preview.promote(1), root);
  const pending = preview.promote(2);
  preview.cancel();
  gate.resolve(parts[2]);
  await assert.rejects(pending, {
    name: 'AbortError'
  });
  assert.equal(root.getObjectByName('Mesh128_black1_0'), undefined);
  assert.deepEqual(requests, [0, 1, 1, 2]);
  assert.deepEqual(stages, [0, 1]);
});

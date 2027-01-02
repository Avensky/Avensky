import assert from 'node:assert/strict';
import test from 'node:test';
import { Document, NodeIO, VertexLayout } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRDracoMeshCompression } from '@gltf-transform/extensions';
import draco from 'draco3dgltf';
import { MeshoptEncoder } from 'meshoptimizer';
import { BufferAttribute } from 'three';
import { loadVehicleGeometry } from '../scripts/load-vehicle-geometry.mjs';

async function fixture(layout, codec) {
  const doc = new Document(), buffer = doc.createBuffer();
  const positions = doc.createAccessor().setType('VEC3').setBuffer(buffer)
    .setArray(new Float32Array([0,0,0, 1,0,0, 0,1,0]));
  const normals = doc.createAccessor().setType('VEC3').setBuffer(buffer)
    .setArray(new Float32Array([0,0,1, 0,0,1, 0,0,1]));
  const indices = doc.createAccessor().setType('SCALAR').setBuffer(buffer).setArray(new Uint16Array([0,1,2]));
  const primitive = doc.createPrimitive().setAttribute('POSITION', positions)
    .setAttribute('NORMAL', normals).setIndices(indices);
  doc.createScene().addChild(doc.createNode('suspension').setMesh(doc.createMesh().addPrimitive(primitive)));
  const io = new NodeIO().setVertexLayout(layout);
  if (codec) {
    await MeshoptEncoder.ready;
    io.registerExtensions([codec]).registerDependencies({
      'draco3d.encoder': await draco.createEncoderModule(), 'meshopt.encoder': MeshoptEncoder,
    });
    doc.createExtension(codec).setRequired(true);
  }
  const bytes = await io.writeBinary(doc);
  if (codec) assert.ok((await io.binaryToJSON(bytes)).json.extensionsRequired.includes(codec.EXTENSION_NAME));
  // Exercise a subarray just as the loader receives from a pooled file read.
  const padded = new Uint8Array(bytes.length + 16);
  padded.set(bytes, 8);
  const { scene } = await loadVehicleGeometry(padded.subarray(8, -8));
  return scene.getObjectByName('suspension').geometry;
}

test('pickup inspections preserve separate suspension buffers and authored interleaving', async () => {
  const { position, normal } = (await fixture(VertexLayout.SEPARATE)).attributes;
  assert.ok(position instanceof BufferAttribute && normal instanceof BufferAttribute);
  assert.notEqual(position.array.buffer, normal.array.buffer);
  const mixed = (await fixture(VertexLayout.INTERLEAVED)).attributes;
  assert.ok(mixed.position.isInterleavedBufferAttribute);
  assert.equal(mixed.position.data, mixed.normal.data);
  assert.equal(mixed.position.getX(1), 1);
  assert.equal(mixed.normal.getZ(1), 1);
});

for (const codec of [EXTMeshoptCompression, KHRDracoMeshCompression]) {
  test('pickup inspections still decode ' + codec.EXTENSION_NAME, async () => {
    const geometry = await fixture(VertexLayout.SEPARATE, codec);
    assert.equal(geometry.index.count, 3);
    assert.equal(geometry.attributes.normal.count, 3);
    geometry.computeBoundingBox();
    assert.deepEqual(geometry.boundingBox.max.toArray(), [1,1,0]);
  });
}

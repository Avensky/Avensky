#!/usr/bin/env node
/** Wardrobe texture budgets without changing native rig, topology, UV or skin bytes.
 * Usage: node optimize_outfit.mjs SOURCE.glb OUTPUT.glb FRONTEND/package.json [1024|512]
 * Keep SOURCE private; use a distinct output. The existing wardrobe budgets are
 * 1024 for Garage and 512 for Mobile. PNG keeps normal/roughness data lossless
 * after resizing and introduces no new image decoder requirement.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const [source, destination, packagePath, limit = '1024'] = process.argv.slice(2);
assert(source && destination && packagePath, 'SOURCE.glb OUTPUT.glb FRONTEND/package.json [1024|512]');
assert.notEqual(resolve(source), resolve(destination), 'Preserve the private authoring export.');
const size = Number(limit);
assert([1024, 512].includes(size), 'Use an established wardrobe texture budget.');
const sharp = createRequire(resolve(packagePath))('sharp');
sharp.concurrency(2);
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const bytes = await readFile(source);
assert.equal(bytes.toString('ascii', 0, 4), 'glTF');
assert.equal(bytes.readUInt32LE(4), 2);
assert.equal(bytes.readUInt32LE(8), bytes.length);
assert.equal(bytes.readUInt32LE(16), 0x4e4f534a);
const jsonLength = bytes.readUInt32LE(12), binOffset = 20 + jsonLength + 8;
assert.equal(bytes.readUInt32LE(20 + jsonLength + 4), 0x004e4942);
const json = JSON.parse(bytes.toString('utf8', 20, 20 + jsonLength));
assert.equal(json.buffers.length, 1);
assert(!json.buffers[0].uri, 'Embedded data only.');
const original = structuredClone(json);
const bin = bytes.subarray(binOffset);
const imageViews = new Map((json.images ?? []).map(image => [image.bufferView, image]));
assert.equal(imageViews.size, json.images.length, 'Distinct embedded image views required.');
assert(json.images.every(image => Number.isInteger(image.bufferView) && !image.uri && image.mimeType === 'image/png'));
const chunks = [], images = [], unchanged = [];
let offset = 0;
for (const [index, view] of json.bufferViews.entries()) {
  assert.equal(view.buffer ?? 0, 0);
  let data = bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
  const image = imageViews.get(index);
  if (image) {
    const meta = await sharp(data).metadata();
    const inputSize = data.length;
    if (Math.max(meta.width, meta.height) > size) {
      data = await sharp(data).resize({ width: size, height: size, fit: 'inside', withoutEnlargement: true })
        .png({ compressionLevel: 9, palette: false }).toBuffer();
    }
    const result = await sharp(data).metadata();
    assert(result.width <= size && result.height <= size);
    assert.equal(Boolean(meta.hasAlpha), Boolean(result.hasAlpha), 'Preserve the image alpha channel.');
    images.push({ name: image.name, source: [meta.width, meta.height], output: [result.width, result.height],
      sourceBytes: inputSize, outputBytes: data.length });
  } else unchanged.push({ bufferView: index, sha256: sha(data) });
  const pad = (4 - offset % 4) % 4;
  if (pad) { chunks.push(Buffer.alloc(pad)); offset += pad; }
  view.byteOffset = offset; view.byteLength = data.length;
  chunks.push(data); offset += data.length;
}
json.buffers[0].byteLength = offset;
const packedBin = Buffer.concat(chunks);
for (const row of unchanged) {
  const view = json.bufferViews[row.bufferView];
  assert.equal(sha(packedBin.subarray(view.byteOffset, view.byteOffset + view.byteLength)), row.sha256,
    'Geometry, skin weights and bind matrices must remain byte-identical.');
}
const comparable = structuredClone(json);
comparable.buffers = original.buffers;
comparable.bufferViews = original.bufferViews;
assert.deepEqual(comparable, original, 'Only binary image payloads and their buffer offsets may change.');
const jsonBytes = Buffer.from(JSON.stringify(json));
const jpad = (4 - jsonBytes.length % 4) % 4, bpad = (4 - packedBin.length % 4) % 4;
const output = Buffer.alloc(28 + jsonBytes.length + jpad + packedBin.length + bpad);
output.write('glTF'); output.writeUInt32LE(2, 4); output.writeUInt32LE(output.length, 8);
output.writeUInt32LE(jsonBytes.length + jpad, 12); output.writeUInt32LE(0x4e4f534a, 16);
jsonBytes.copy(output, 20); output.fill(0x20, 20 + jsonBytes.length, 20 + jsonBytes.length + jpad);
const start = 20 + jsonBytes.length + jpad;
output.writeUInt32LE(packedBin.length + bpad, start); output.writeUInt32LE(0x004e4942, start + 4);
packedBin.copy(output, start + 8);
await writeFile(destination, output);
const report = { source: { sha256: sha(bytes), size: bytes.length }, output: { sha256: sha(output), size: output.length },
  textureBudget: size, unchangedNonImageBufferViews: unchanged.length, exactRigGeometryAndMaterialMetadata: true, images };
await writeFile(destination + '.textures.json', JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2));

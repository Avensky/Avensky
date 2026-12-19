// Inactive GE02 delivery preflight. Uses the real release/path/verifier functions,
// never writes the staging catalog or uploads any commercial bytes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, lstatSync } from 'node:fs';
import { join } from 'node:path';
import { sealRelease, validateRelease } from '../scripts/staging-release.mjs';
import { resolveAssetUrl } from '../src/assets/assetPaths.ts';
import { verifyObject } from '../../deploy/staging-assets/verify-release.mjs';

const prefix = '/models/world/shopping-mall/ge02-inactive-review/';
const names = ['GE02-Static.v1.glb', 'GE02-Hinged-Leaf.v1.glb'];
const expectedModels = [
  '266d6a236cace8ba2d8e6584614b72fc521b81433248bda70d941d82da3af7b0',
  'dc5f66175399fba462ad7e364c6b67d8c88a17dc2bcc4959a958df79c5d3166d',
];
const imagePath = /^textures\/texture-([a-f0-9]{64})\.(jpg|png)$/;
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const meta = bytes => ({ sha256: hash(bytes), size: bytes.length });
const pathFor = name => prefix + name;
const origin = 'https://assets.invalid';

function glbJson(bytes) {
  assert.ok(bytes.length >= 28 && bytes.toString('ascii', 0, 4) === 'glTF');
  assert.equal(bytes.readUInt32LE(4), 2);
  assert.equal(bytes.readUInt32LE(8), bytes.length);
  const len = bytes.readUInt32LE(12);
  assert.ok(len >= 4 && len % 4 === 0 && 28 + len <= bytes.length);
  assert.equal(bytes.readUInt32LE(16), 0x4e4f534a);
  const doc = JSON.parse(bytes.toString('utf8', 20, 20 + len));
  assert.equal(bytes.readUInt32LE(24 + len), 0x004e4942);
  assert.equal(bytes.readUInt32LE(20 + len), bytes.length - 28 - len);
  return doc;
}

// These are deliberately stricter than the general release dependency contract.
// This specific alternative contains only embedded geometry and content-addressed
// sibling JPEG/PNG resources. Nothing else is admitted to the review fragment.
function dependencies(bytes) {
  const doc = glbJson(bytes);
  assert.ok(Array.isArray(doc.buffers) && doc.buffers.length === 1);
  assert.ok(!Object.hasOwn(doc.buffers[0], 'uri'));
  assert.ok(Array.isArray(doc.images) && doc.images.length > 0);
  return new Set(doc.images.map(image => {
    assert.ok(typeof image.uri === 'string' && imagePath.test(image.uri), 'noncanonical image URI');
    assert.ok(!Object.hasOwn(image, 'bufferView'), 'mixed image source');
    return image.uri;
  }));
}

function assemble(models, images) {
  assert.deepEqual([...models.keys()].sort(), [...names].sort());
  const perModel = new Map(names.map(name => [name, dependencies(models.get(name))]));
  const required = new Set([...perModel.values()].flatMap(set => [...set]));
  assert.deepEqual([...images.keys()].sort(), [...required].sort(), 'incomplete or extraneous dependency inventory');
  for (const [uri, bytes] of images) {
    assert.equal(hash(bytes), imagePath.exec(uri)[1], 'texture content/name mismatch');
  }
  const objects = new Map([...models, ...images].map(([name, bytes]) => [pathFor(name), bytes]));
  const release = validateRelease(sealRelease({ assets: Object.fromEntries([...objects].map(([path, bytes]) => [path, meta(bytes)])) }));
  return { objects, release, perModel, required };
}

function resolvedDependency(release, name, uri) {
  const runtime = { id: release.id, paths: release.assets };
  const modelUrl = new URL(resolveAssetUrl(pathFor(name), runtime), origin);
  const target = new URL(uri, modelUrl);
  const declared = new URL(resolveAssetUrl(pathFor(uri), runtime), origin);
  assert.equal(target.href, declared.href, 'relative URI does not match release route');
  return target.href;
}

// Only an in-memory response; the ETag is a fixture, NOT an AWS receipt.
const response = bytes => new Response(bytes, { headers: { etag: '"' + '1'.repeat(32) + '"' } });
async function verifyBundle(bundle) {
  const { objects, release, perModel } = bundle;
  for (const [path, bytes] of objects) await verifyObject(response(bytes), path, release.assets[path], release.assets);
  const urls = new Map();
  for (const [name, deps] of perModel) for (const uri of deps) {
    const url = resolvedDependency(release, name, uri);
    if (urls.has(uri)) assert.equal(url, urls.get(uri));
    urls.set(uri, url);
  }
  return urls;
}

function syntheticGlb(uris) {
  const json = Buffer.from(JSON.stringify({ asset: { version: '2.0' }, buffers: [{ byteLength: 4 }], images: uris.map(uri => ({ uri })) }));
  const length = (json.length + 3) & ~3;
  const bytes = Buffer.alloc(28 + length + 4);
  bytes.write('glTF'); bytes.writeUInt32LE(2, 4); bytes.writeUInt32LE(bytes.length, 8);
  bytes.writeUInt32LE(length, 12); bytes.writeUInt32LE(0x4e4f534a, 16);
  bytes.fill(0x20, 20, 20 + length); json.copy(bytes, 20);
  bytes.writeUInt32LE(4, 20 + length); bytes.writeUInt32LE(0x004e4942, 24 + length);
  return bytes;
}

function synthetic() {
  const bytes = Buffer.from('public synthetic shared image payload');
  const other = Buffer.from('public synthetic sign payload');
  const shared = 'textures/texture-' + hash(bytes) + '.jpg';
  const sign = 'textures/texture-' + hash(other) + '.png';
  return { shared, sign, images: new Map([[shared, bytes], [sign, other]]),
    models: new Map([[names[0], syntheticGlb([shared, sign])], [names[1], syntheticGlb([shared])]]) };
}

test('GE02 shared delivery: exact relative paths converge on one versioned texture URL', async () => {
  const f = synthetic();
  const bundle = assemble(f.models, f.images);
  const urls = await verifyBundle(bundle);
  assert.equal(urls.size, 2);
  assert.equal(bundle.objects.size, 4);
  assert.equal(resolvedDependency(bundle.release, names[0], f.shared), resolvedDependency(bundle.release, names[1], f.shared));
  // Release identity changes even when a shared image is unchanged: no stale alias
  // across candidate generations. This is URL identity, not a GPU cache assertion.
  const successor = sealRelease({ assets: { ...bundle.release.assets, '/models/review-sentinel.bin': meta(Buffer.from('new generation')) } });
  assert.notEqual(resolvedDependency(bundle.release, names[0], f.shared), resolvedDependency(successor, names[0], f.shared));
});

test('GE02 shared delivery: invalid or missing dependencies fail before admission', async () => {
  const f = synthetic();
  for (const uri of ['../' + f.shared, './' + f.shared, 'https://outside.invalid/a.jpg', f.shared + '?v=2', f.shared + '#x', f.shared.replace('textures/', '%74extures/'), '/'+f.shared]) {
    assert.throws(() => assemble(new Map([[names[0], syntheticGlb([uri])], [names[1], f.models.get(names[1])]]), f.images), /noncanonical/);
  }
  assert.throws(() => assemble(f.models, new Map([[f.shared, f.images.get(f.shared)]])), /inventory/);
  assert.throws(() => assemble(f.models, new Map([...f.images, ['unrelated.jpg', Buffer.from('extra')]])), /inventory/);
  const changed = Buffer.from(f.images.get(f.shared)); changed[0] ^= 1;
  assert.throws(() => assemble(f.models, new Map([...f.images, [f.shared, changed]])), /content\/name mismatch/);
  const bundle = assemble(f.models, f.images);
  const incomplete = { ...bundle.release.assets }; delete incomplete[pathFor(f.shared)];
  await assert.rejects(verifyObject(response(f.models.get(names[0])), pathFor(names[0]), bundle.release.assets[pathFor(names[0])], incomplete), /dependency is missing/);
  await assert.rejects(verifyObject(response(changed), pathFor(f.shared), bundle.release.assets[pathFor(f.shared)], bundle.release.assets), /SHA-256/);
});

const privateRoot = process.env.AVENSKY_GE02_SHARED_ROOT;
test('GE02 shared delivery: frozen private glazed bundle passes the in-memory release contract', { skip: !privateRoot && 'private asset directory not available on public CI' }, async () => {
  const read = (...parts) => {
    const file = join(privateRoot, ...parts);
    assert.ok(lstatSync(file).isFile(), 'regular private input required');
    return readFileSync(file);
  };
  assert.ok(lstatSync(privateRoot).isDirectory());
  assert.ok(lstatSync(join(privateRoot, 'textures')).isDirectory());
  const models = new Map(names.map((name, i) => {
    const bytes = read(name); assert.equal(hash(bytes), expectedModels[i]); return [name, bytes];
  }));
  const textures = readdirSync(join(privateRoot, 'textures')).sort();
  const images = new Map(textures.map(name => ['textures/' + name, read('textures', name)]));
  const bundle = assemble(models, images);
  const urls = await verifyBundle(bundle);
  assert.equal(bundle.perModel.get(names[0]).size, 14);
  assert.equal(bundle.perModel.get(names[1]).size, 12);
  assert.equal(urls.size, 14);
  assert.equal(bundle.objects.size, 16);
  assert.equal([...bundle.objects.values()].reduce((sum, bytes) => sum + bytes.length, 0), 1515088);
  console.log(JSON.stringify({ evidenceClass: 'private in-memory release/path verification only', releaseId: bundle.release.id,
    resources: bundle.objects.size, modelDependencies: [14, 12], uniqueTextureUrls: urls.size, bytes: 1515088,
    nativeAccepted: false, active: false, deployedRevision: null }));
});

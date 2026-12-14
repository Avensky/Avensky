// Private source preparation. No commercial data is embedded in this script.
import { readFile, writeFile, mkdir, readdir, realpath } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve, join, basename, dirname, sep } from 'node:path';
import { createHash } from 'node:crypto';

const args = process.argv.slice(2);
function option(name) {
  const i = args.indexOf(name);
  if (i < 0 || !args[i + 1]) throw new Error(`Required: ${name}`);
  return resolve(args[i + 1]);
}
async function realOutputPath(path) {
  const tail = [];
  let current = path;
  for (;;) {
    try { return join(await realpath(current), ...tail.reverse()); }
    catch (error) {
      if (error.code !== 'ENOENT' || dirname(current) === current) throw error;
      tail.push(basename(current)); current = dirname(current);
    }
  }
}
const prepared = await realpath(option('--prepared'));
const output = await realOutputPath(option('--output'));
if (output === prepared || output.startsWith(prepared + sep)) throw new Error('Output must be outside the immutable prepared input.');
const existing = await readdir(output).catch(error => {
  if (error.code === 'ENOENT') return [];
  throw error;
});
if (existing.length) throw new Error('Output must be a new or empty directory; no decoded candidate is overwritten.');
const require = createRequire(join(option('--node-modules-owner'), 'package.json'));
const { NodeIO } = await import(require.resolve('@gltf-transform/core'));
const { ALL_EXTENSIONS } = await import(require.resolve('@gltf-transform/extensions'));
const { MeshoptDecoder } = await import(require.resolve('meshoptimizer'));
await MeshoptDecoder.ready;
const sha = b => createHash('sha256').update(b).digest('hex');
const catalog = JSON.parse(await readFile(join(prepared, 'shopping-mall-catalog.json')));
const mall = catalog.assets.find(a => a.id === 'shopping-mall-galleria');
const chunk = mall.chunks.find(c => c.id === 'unit-ge02');
const input = join(prepared, chunk.url);
const bytes = await readFile(input);
if (sha(bytes) !== chunk.sha256 || bytes.length !== chunk.size ||
    chunk.sha256 !== 'c4eb114474d5a47c7e28e75adb3040824954fa27ec071f47291fe64bddb71437') {
  throw new Error('The exact reviewed GE02 source is required.');
}
const jsonLength = bytes.readUInt32LE(12);
const json = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString());
const offset = 20 + jsonLength;
const resources = {'@glb.bin': bytes.subarray(offset + 8, offset + 8 + bytes.readUInt32LE(offset))};
const textureReceipts = [];
for (const image of json.images ?? []) {
  const b = await readFile(join(prepared, image.uri));
  const expected = mall.textures.find(t => t.url === image.uri);
  if (!expected || b.length !== expected.size || sha(b) !== expected.sha256) throw new Error('Texture identity mismatch');
  resources[image.uri] = b;
  textureReceipts.push({file: basename(image.uri), bytes: b.length, sha256: sha(b)});
}
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder': MeshoptDecoder});
const doc = await io.readJSON({json, resources});
for (const ext of doc.getRoot().listExtensionsUsed()) if (ext.extensionName === 'EXT_meshopt_compression') ext.dispose();
for (const texture of doc.getRoot().listTextures()) texture.setURI(basename(texture.getURI()));
for (const [i, buffer] of doc.getRoot().listBuffers().entries()) buffer.setURI(`unit-ge02-${i}.bin`);
await mkdir(output, {recursive: true});
await io.write(join(output, 'unit-ge02.gltf'), doc);
const result = {format: 'avensky-ge02-exact-decode', version: 1, sourceFile: input,
  sourceSha256: sha(bytes), sourceBytes: bytes.length,
  method: 'Meshopt decode only; no geometry transform, simplification, welding, material edit or animation added.',
  decoded: [], textures: textureReceipts};
for (const name of ['unit-ge02.gltf', ...doc.getRoot().listBuffers().map(b => b.getURI())]) {
  const b = await readFile(join(output, name)); result.decoded.push({file: name, bytes: b.length, sha256: sha(b)});
}
await writeFile(join(output, 'decode-receipt.json'), JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify({sourceSha256: result.sourceSha256, decoded: result.decoded, textures: textureReceipts.length}));

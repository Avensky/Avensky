#!/usr/bin/env node
/** Decode prepared private mall geometry and exact image resources, without a renderer. */
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { parseArgs } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(path.join(repo, 'frontend/package.json'));
const { NodeIO, Logger } = require('@gltf-transform/core');
const { ALL_EXTENSIONS } = require('@gltf-transform/extensions');
const { Matrix4, Quaternion, Vector3 } = require('three');
const sharp = require('sharp');
const { MeshoptDecoder } = await import(pathToFileURL(require.resolve('meshoptimizer')));
const PREFIX = '/models/world/shopping-mall/';
const ROLES = new Set(['floor', 'walls', 'roof', 'details']);
const SHA = /^[a-f0-9]{64}$/;
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const rounded = n => Math.round(n * 1e9) / 1e9;
const bounds = () => ({ min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] });
const plainBounds = box => ({ min: box.min.map(rounded), max: box.max.map(rounded) });
const within = (file, directory) => file.startsWith(directory + path.sep);

function check(condition, message) {
  if (!condition) throw Error(message);
}

function records(value) {
  const entries = Array.isArray(value) ? value : Object.entries(value).map(([url, record]) => ({ ...record, url }));
  const result = new Map();
  for (const entry of entries) {
    check(entry && typeof entry.url === 'string' && entry.url.startsWith(PREFIX)
      && /^[a-z0-9._-]+$/.test(entry.url.slice(PREFIX.length)), 'Unexpected mall object path');
    check(SHA.test(entry.sha256) && Number.isSafeInteger(entry.size) && entry.size > 0, 'Invalid object identity');
    check(!result.has(entry.url), 'Duplicate mall object registration');
    result.set(entry.url, entry);
  }
  return result;
}

function sameObject(record, other) {
  return other && record.sha256 === other.sha256 && record.size === other.size;
}

async function registeredBytes(privateRoot, record) {
  const file = await fs.realpath(path.join(privateRoot, record.url.slice(1)));
  check(within(file, privateRoot), 'Private object escapes the export directory');
  const bytes = await fs.readFile(file);
  check(bytes.length === record.size && digest(bytes) === record.sha256, 'Object size or SHA-256 mismatch: ' + record.url);
  return bytes;
}

function glbParts(bytes) {
  check(bytes.length >= 28 && bytes.toString('ascii', 0, 4) === 'glTF'
    && bytes.readUInt32LE(4) === 2 && bytes.readUInt32LE(8) === bytes.length, 'Invalid complete GLB v2 header');
  const jsonLength = bytes.readUInt32LE(12), binHeader = 20 + jsonLength;
  check(jsonLength >= 4 && jsonLength % 4 === 0 && binHeader + 8 <= bytes.length
    && bytes.readUInt32LE(16) === 0x4e4f534a && bytes.readUInt32LE(binHeader + 4) === 0x004e4942,
  'Expected aligned JSON and binary GLB chunks');
  const binLength = bytes.readUInt32LE(binHeader);
  check(binLength % 4 === 0 && binHeader + 8 + binLength === bytes.length, 'Invalid GLB binary chunk length');
  return { definition: JSON.parse(bytes.toString('utf8', 20, binHeader)), binary: bytes.subarray(binHeader + 8) };
}

// binaryToJSON in the installed glTF-Transform version rejects external images.
// Convert the unchanged geometry with image declarations temporarily absent,
// then restore those declarations and the exact registered image bytes before
// readJSON. No geometry, compressed view, accessor or texture index is changed.
function geometryContainer(definition, binary) {
  const content = Buffer.from(JSON.stringify({ ...definition, images: [] }));
  const padded = Buffer.alloc(content.length + (4 - content.length % 4) % 4, 32);
  content.copy(padded);
  const output = Buffer.alloc(28 + padded.length + binary.length);
  output.write('glTF'); output.writeUInt32LE(2, 4); output.writeUInt32LE(output.length, 8);
  output.writeUInt32LE(padded.length, 12); output.writeUInt32LE(0x4e4f534a, 16);
  padded.copy(output, 20);
  output.writeUInt32LE(binary.length, 20 + padded.length);
  output.writeUInt32LE(0x004e4942, 24 + padded.length);
  binary.copy(output, 28 + padded.length);
  return output;
}

function validateAccessor(accessor) {
  const values = accessor.getArray();
  check(values && values.length === accessor.getCount() * accessor.getElementSize(), 'Decoded accessor has inconsistent storage');
  for (const value of values) check(Number.isFinite(value), 'Decoded accessor contains a non-finite value');
  return values.length;
}

function instanceMatrices(node, result) {
  const world = new Matrix4().fromArray(node.getWorldMatrix());
  check(world.elements.every(Number.isFinite), 'Non-finite node transform');
  const instancing = node.getExtension('EXT_mesh_gpu_instancing');
  if (!instancing) return [world];
  const attributes = instancing.listAttributes(), count = attributes[0]?.getCount();
  check(count > 0 && attributes.every(attribute => attribute.getCount() === count), 'Invalid GPU instance attribute counts');
  const translation = instancing.getAttribute('TRANSLATION');
  const rotation = instancing.getAttribute('ROTATION');
  const scale = instancing.getAttribute('SCALE');
  check((!translation || translation.getType() === 'VEC3') && (!rotation || rotation.getType() === 'VEC4')
    && (!scale || scale.getType() === 'VEC3'), 'Invalid GPU instance transform types');
  result.instancedNodes++;
  result.gpuInstances += count;
  const transforms = [];
  for (let i = 0; i < count; i++) {
    const t = translation ? translation.getElement(i, []) : [0, 0, 0];
    const r = rotation ? rotation.getElement(i, []) : [0, 0, 0, 1];
    const s = scale ? scale.getElement(i, []) : [1, 1, 1];
    check([...t, ...r, ...s].every(Number.isFinite) && s.every(n => n !== 0), 'Invalid decoded GPU instance transform');
    check(Math.abs(Math.hypot(...r) - 1) < .001, 'GPU instance rotation is not a unit quaternion');
    transforms.push(world.clone().multiply(new Matrix4().compose(new Vector3(...t), new Quaternion(...r), new Vector3(...s))));
  }
  return transforms;
}

function expandVertices(position, transforms, box, result) {
  const point = [];
  for (const transform of transforms) {
    const m = transform.elements;
    for (let i = 0; i < position.getCount(); i++) {
      position.getElement(i, point);
      const [x, y, z] = point;
      const w = m[3] * x + m[7] * y + m[11] * z + m[15];
      check(Number.isFinite(w) && Math.abs(w) > 1e-12, 'Invalid homogeneous vertex transform');
      const projected = [(m[0] * x + m[4] * y + m[8] * z + m[12]) / w,
        (m[1] * x + m[5] * y + m[9] * z + m[13]) / w,
        (m[2] * x + m[6] * y + m[10] * z + m[14]) / w];
      for (let axis = 0; axis < 3; axis++) {
        check(Number.isFinite(projected[axis]), 'Non-finite transformed vertex position');
        box.min[axis] = Math.min(box.min[axis], projected[axis]);
        box.max[axis] = Math.max(box.max[axis], projected[axis]);
      }
    }
    result.transformedVertices += position.getCount();
  }
}

async function validateChunk(io, privateRoot, chunk, prepared, images, sourceNodes) {
  const started = performance.now();
  const result = { id: chunk.id, url: chunk.url, sha256: chunk.sha256, bytes: chunk.size, verified: false,
    meshes: 0, meshNodes: 0, drawPrimitives: 0, triangles: 0, instances: 0, instancedNodes: 0, gpuInstances: 0,
    accessors: 0, accessorComponents: 0, transformedVertices: 0, roles: {}, images: 0, compressedViews: 0,
    expectedBounds: chunk.bounds };
  try {
    const bytes = await registeredBytes(privateRoot, chunk);
    const { definition, binary } = glbParts(bytes);
    check(definition.asset?.version === '2.0', 'Unexpected glTF version');
    check(definition.buffers?.length > 0 && definition.buffers.every(buffer => buffer.uri === undefined), 'External geometry buffers are not allowed');
    check(definition.buffers[0].byteLength <= binary.length && binary.length - definition.buffers[0].byteLength < 4,
      'Binary buffer framing differs from glTF buffer metadata');
    check(definition.extensionsRequired?.includes('EXT_meshopt_compression'), 'Expected the meshopt-compressed prepared export');
    for (const view of definition.bufferViews ?? []) {
      const compression = view.extensions?.EXT_meshopt_compression;
      if (!compression) continue;
      check(compression.buffer === 0 && Number.isSafeInteger(compression.byteLength) && compression.byteLength > 0
        && (compression.byteOffset ?? 0) >= 0 && (compression.byteOffset ?? 0) + compression.byteLength <= definition.buffers[0].byteLength,
      'Compressed view exceeds registered binary data');
      result.compressedViews++;
    }
    check(result.compressedViews > 0, 'No compressed geometry views found');
    const documentJSON = await io.binaryToJSON(geometryContainer(definition, binary));
    documentJSON.json.images = definition.images ?? [];
    for (const image of documentJSON.json.images) {
      check(typeof image.uri === 'string' && image.bufferView === undefined && image.mimeType === 'image/jpeg', 'Expected an external registered JPEG');
      const resource = images.get(image.uri);
      check(resource?.verified, 'Image dependency is missing or failed verification: ' + image.uri);
      documentJSON.resources[image.uri] = resource.bytes;
    }
    result.images = documentJSON.json.images.length;
    const document = await io.readJSON(documentJSON);
    const root = document.getRoot(), scene = root.getDefaultScene();
    check(scene && root.listScenes().length === 1, 'Expected one complete default scene');
    const reachable = new Set();
    for (const child of scene.listChildren()) child.traverse(node => reachable.add(node));
    for (const accessor of root.listAccessors()) result.accessorComponents += validateAccessor(accessor);
    result.accessors = root.listAccessors().length;
    for (const texture of root.listTextures()) {
      const image = texture.getImage();
      check(image && images.get(texture.getURI())?.sha256 === digest(image), 'Decoded texture does not match its registered image');
    }
    const box = bounds(), meshes = new Set();
    for (const node of root.listNodes()) {
      const mesh = node.getMesh();
      if (!mesh) continue;
      check(reachable.has(node), 'Decoded mesh node is outside the default scene');
      const extras = node.getExtras(), role = extras.avenskyRole;
      check(ROLES.has(role) && mesh.getExtras().avenskyRole === role, 'Node and mesh surface roles are missing or disagree');
      if (extras.sourceNode !== undefined) {
        const source = sourceNodes.get(extras.sourceNode);
        check(source?.chunk === chunk.id && source.role === role, 'Retained source node has a different chunk or surface role');
      }
      check(prepared.sourceRoles.has(role), 'Decoded surface role is not present in the source chunk');
      const transforms = instanceMatrices(node, result);
      result.meshNodes++;
      result.instances += transforms.length;
      result.roles[role] = (result.roles[role] ?? 0) + transforms.length;
      meshes.add(mesh);
      for (const primitive of mesh.listPrimitives()) {
        check(primitive.getMode() === 4, 'Prepared mesh contains a non-triangle primitive');
        const position = primitive.getAttribute('POSITION'), indices = primitive.getIndices();
        check(position?.getType() === 'VEC3' && position.getCount() > 0, 'Missing decoded VEC3 positions');
        for (const attribute of primitive.listAttributes()) check(attribute.getCount() === position.getCount(), 'Vertex attribute counts disagree');
        const count = indices?.getCount() ?? position.getCount();
        check(count > 0 && count % 3 === 0, 'Incomplete decoded triangles');
        if (indices) {
          check(indices.getType() === 'SCALAR' && [5121, 5123, 5125].includes(indices.getComponentType()), 'Invalid decoded index representation');
          for (const value of indices.getArray()) check(Number.isInteger(value) && value >= 0 && value < position.getCount(), 'Decoded triangle index exceeds positions');
        }
        result.drawPrimitives++;
        result.triangles += count / 3 * transforms.length;
        expandVertices(position, transforms, box, result);
      }
    }
    result.meshes = meshes.size;
    check(meshes.size > 0 && meshes.size === root.listMeshes().length, 'Empty or unreachable decoded meshes');
    check(result.drawPrimitives === prepared.drawPrimitives && result.triangles === prepared.triangles
      && result.instances === prepared.instances, 'Decoded primitive, triangle or instance totals differ from preparation');
    result.decodedBounds = plainBounds(box);
    // 16-bit quantization can move a world-space extreme by a few millimetres.
    // This bound is recorded explicitly; a visible shift must not be hidden by it.
    result.boundsToleranceMetres = .02;
    result.boundsExcessMetres = rounded(Math.max(0, ...box.min.map((n, i) => chunk.bounds.min[i] - n),
      ...box.max.map((n, i) => n - chunk.bounds.max[i])));
    result.inwardBoundGapsMetres = { min: box.min.map((n, i) => rounded(n - chunk.bounds.min[i])),
      max: box.max.map((n, i) => rounded(chunk.bounds.max[i] - n)) };
    check(result.boundsExcessMetres <= result.boundsToleranceMetres, 'Decoded geometry escapes recorded source chunk bounds');
    result.verified = true;
  } catch (error) {
    result.error = error.message;
  }
  result.validationMilliseconds = rounded(performance.now() - started);
  return result;
}

export async function validateShoppingMallVisuals(privateDirectory, reportFile) {
  const started = performance.now(), privateRoot = await fs.realpath(privateDirectory);
  check(privateRoot !== repo && !within(privateRoot, repo), 'Private exports must be outside the repository');
  const output = path.resolve(reportFile ?? path.join(privateRoot, 'review/visual-decode-report.json'));
  check(output !== repo && !within(output, repo), 'The verification report must remain outside the repository');
  const descriptorFile = path.join(repo, 'avenlab-server/src/assets/models/shopping-mall.json');
  const manifestFile = path.join(repo, 'frontend/scripts/staging-shopping-mall.json');
  const [descriptorBytes, manifestBytes, preparationBytes] = await Promise.all([
    fs.readFile(descriptorFile), fs.readFile(manifestFile), fs.readFile(path.join(privateRoot, 'visual-preparation.json'))]);
  const [descriptor, manifest, preparation] = [descriptorBytes, manifestBytes, preparationBytes].map(bytes => JSON.parse(bytes.toString('utf8')));
  check(descriptor.format === 'avensky-shopping-mall-catalog' && descriptor.assets?.length === 1
    && preparation.format === 'avensky-shopping-mall-preparation', 'Invalid mall preparation metadata');
  const asset = descriptor.assets[0], registered = records(manifest);
  const assets = records([...asset.chunks, ...asset.textures, descriptor.collision]);
  check(assets.size === registered.size && [...assets.values()].every(record => sameObject(record, registered.get(record.url))),
    'Public descriptor and standalone manifest differ');
  const preparedChunks = new Map(preparation.chunks.map(chunk => [chunk.id, { ...chunk, sourceRoles: new Set() }]));
  const sourceNodes = new Map(preparation.nodes.map(node => [node.index, node]));
  for (const source of sourceNodes.values()) preparedChunks.get(source.chunk)?.sourceRoles.add(source.role);
  check(asset.chunks.length === preparedChunks.size && asset.chunks.every(chunk => sameObject(chunk, preparedChunks.get(chunk.id))
    && JSON.stringify(chunk.bounds) === JSON.stringify(preparedChunks.get(chunk.id).bounds)), 'Descriptor chunks differ from the preparation inventory');
  const preparedTextures = records(preparation.textures);
  check(preparedTextures.size === asset.textures.length && asset.textures.every(texture => sameObject(texture, preparedTextures.get(texture.url))),
    'Descriptor textures differ from the preparation inventory');
  await MeshoptDecoder.ready;
  const io = new NodeIO().setLogger(new Logger(Logger.Verbosity.ERROR)).registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const images = new Map(), textureResults = [];
  for (const record of asset.textures) {
    const entry = { url: record.url, sha256: record.sha256, bytes: record.size, verified: false };
    try {
      check(record.url.endsWith('/texture-' + record.sha256 + '.jpg'), 'Texture filename does not bind its digest');
      const bytes = await registeredBytes(privateRoot, record);
      const image = sharp(bytes, { failOn: 'warning', limitInputPixels: 1024 * 1024 });
      const metadata = await image.metadata();
      check(metadata.format === 'jpeg' && metadata.width > 0 && metadata.width <= 1024 && metadata.height > 0 && metadata.height <= 1024,
        'Texture exceeds the prepared JPEG contract');
      const decoded = await image.raw().toBuffer({ resolveWithObject: true });
      check(decoded.data.length === decoded.info.width * decoded.info.height * decoded.info.channels, 'Incomplete JPEG pixel decode');
      Object.assign(entry, { width: metadata.width, height: metadata.height, channels: decoded.info.channels, verified: true });
      images.set(record.url, { ...entry, bytes });
    } catch (error) { entry.error = error.message; }
    textureResults.push(entry);
  }
  console.log(`Verified ${textureResults.filter(entry => entry.verified).length}/${textureResults.length} registered JPEGs, including full pixel decode.`);
  const chunks = [];
  for (const chunk of asset.chunks) {
    chunks.push(await validateChunk(io, privateRoot, chunk, preparedChunks.get(chunk.id), images, sourceNodes));
    if (chunks.length % 8 === 0 || chunks.length === asset.chunks.length)
      console.log(`Decoded ${chunks.length}/${asset.chunks.length} GLBs; ${chunks.filter(entry => !entry.verified).length} failures so far.`);
  }
  const failedTextures = textureResults.filter(entry => !entry.verified), failedChunks = chunks.filter(entry => !entry.verified);
  const sum = key => chunks.reduce((total, chunk) => total + chunk[key], 0);
  const report = { format: 'avensky-shopping-mall-visual-decode-verification', version: 1,
    createdAt: new Date().toISOString(), verified: !failedTextures.length && !failedChunks.length,
    sourceSha256: preparation.sourceSha256, descriptorReady: descriptor.ready,
    method: 'NodeIO binaryToJSON, exact registered image resource injection, readJSON with MeshoptDecoder; full CPU JPEG decode; every decoded accessor, mesh node and GPU instance checked',
    inputHashes: { descriptor: digest(descriptorBytes), manifest: digest(manifestBytes), preparation: digest(preparationBytes) },
    toolchain: { node: process.version, gltfTransform: JSON.parse(await fs.readFile(path.join(repo, 'frontend/node_modules/@gltf-transform/core/package.json'), 'utf8')).version,
      meshoptimizer: JSON.parse(await fs.readFile(path.join(repo, 'frontend/node_modules/meshoptimizer/package.json'), 'utf8')).version },
    totals: { chunks: chunks.length, passedChunks: chunks.length - failedChunks.length, failedChunks: failedChunks.length,
      textures: textureResults.length, passedTextures: textureResults.length - failedTextures.length, failedTextures: failedTextures.length,
      meshNodes: sum('meshNodes'), meshes: sum('meshes'), drawPrimitives: sum('drawPrimitives'), triangles: sum('triangles'),
      instances: sum('instances'), instancedNodes: sum('instancedNodes'), gpuInstances: sum('gpuInstances'),
      accessors: sum('accessors'), accessorComponents: sum('accessorComponents'), transformedVertices: sum('transformedVertices'),
      compressedViews: sum('compressedViews'), maxBoundsExcessMetres: Math.max(0, ...chunks.map(chunk => chunk.boundsExcessMetres ?? 0)),
      validationMilliseconds: rounded(performance.now() - started) },
    chunks, textures: textureResults,
    limitations: ['No WebGL renderer, browser loader, lighting or material appearance evidence',
      'No visual/collider overlay or controller walking evidence', 'No physical-device frame-time or GPU-memory measurement',
      'Recorded source bounds are conservative; containment allows 0.02 m for 16-bit quantization'] };
  await fs.mkdir(path.dirname(output), { recursive: true });
  await fs.writeFile(output, JSON.stringify(report, null, 2) + '\n');
  console.log(`Wrote ${report.verified ? 'passing' : 'failing'} visual decode report: ${output}`);
  return report;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { report: { type: 'string' } } });
  check(positionals.length === 1, 'Usage: node scripts/assets/validate_shopping_mall_visuals.mjs PRIVATE_OUTPUT [--report PRIVATE_REPORT.json]');
  const report = await validateShoppingMallVisuals(positionals[0], values.report);
  if (!report.verified) process.exitCode = 1;
}

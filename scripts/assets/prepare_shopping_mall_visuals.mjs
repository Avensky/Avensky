#!/usr/bin/env node
/** Prepare private, independently loadable mall art. Never write vendor bytes into Git. */
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(path.join(repo, 'frontend/package.json'));
const { Matrix4, Quaternion, Vector3, Box3 } = require('three');
const { NodeIO, Logger } = require('@gltf-transform/core');
const { ALL_EXTENSIONS } = require('@gltf-transform/extensions');
const { dedup, prune, instance, join, meshopt } = require('@gltf-transform/functions');
const sharp = require('sharp');
const { MeshoptEncoder, MeshoptDecoder } = await import(pathToFileURL(require.resolve('meshoptimizer')));
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const clone = value => structuredClone(value);
const PREFIX = '/models/world/shopping-mall/';
const round = v => Math.round(v * 1e6) / 1e6;

export function readGlb(bytes, sourceOnly = true) {
  if (bytes.toString('ascii', 0, 4) !== 'glTF' || bytes.readUInt32LE(4) !== 2 || bytes.readUInt32LE(8) !== bytes.length)
    throw Error('Expected a complete glTF 2.0 binary');
  let json, bin;
  for (let i = 12; i < bytes.length;) {
    const length = bytes.readUInt32LE(i), type = bytes.readUInt32LE(i + 4);
    if (i + 8 + length > bytes.length) throw Error('Truncated GLB chunk');
    const data = bytes.subarray(i + 8, i + 8 + length);
    if (type === 0x4e4f534a) json = JSON.parse(data.toString('utf8'));
    else if (type === 0x004e4942) bin = data;
    i += 8 + length;
  }
  if (!json || !bin || (sourceOnly && (json.buffers?.length !== 1 || json.buffers[0].uri))) throw Error('A self-contained GLB is required');
  return { json, bin };
}

export function writeGlb(json, bin) {
  const content = Buffer.from(JSON.stringify(json));
  const head = Buffer.alloc(20);
  const jsonPadding = Buffer.alloc((4 - content.length % 4) % 4, 32);
  const binaryPadding = Buffer.alloc((4 - bin.length % 4) % 4);
  head.write('glTF'); head.writeUInt32LE(2, 4);
  head.writeUInt32LE(28 + content.length + jsonPadding.length + bin.length + binaryPadding.length, 8);
  head.writeUInt32LE(content.length + jsonPadding.length, 12); head.writeUInt32LE(0x4e4f534a, 16);
  const binHead = Buffer.alloc(8);
  binHead.writeUInt32LE(bin.length + binaryPadding.length); binHead.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([head, content, jsonPadding, binHead, bin, binaryPadding]);
}

export function worldMatrices(json) {
  const parents = new Map();
  json.nodes.forEach((node, i) => (node.children ?? []).forEach(child => {
    if (parents.has(child)) throw Error('Ambiguous source parent');
    parents.set(child, i);
  }));
  const cache = new Map(), active = new Set();
  const get = i => {
    if (cache.has(i)) return cache.get(i);
    if (active.has(i)) throw Error('Cycle in node hierarchy');
    active.add(i);
    const node = json.nodes[i];
    const local = node.matrix ? new Matrix4().fromArray(node.matrix) : new Matrix4().compose(
      new Vector3(...(node.translation ?? [0, 0, 0])), new Quaternion(...(node.rotation ?? [0, 0, 0, 1])),
      new Vector3(...(node.scale ?? [1, 1, 1])));
    const result = parents.has(i) ? get(parents.get(i)).clone().multiply(local) : local;
    active.delete(i); cache.set(i, result); return result;
  };
  return json.nodes.map((_, i) => get(i));
}

export function visualRole(name) {
  if (/^(Floor_|Plaza_|Pavement|Parking_Surface|Parking_Road|Service_Corridors$|Fire_Stairs$)/.test(name)) return 'floor';
  if (/^(Roof_|Vault_|Ceilings$|Gallery_Soffits$)/.test(name)) return 'roof';
  if (/^(Party_Walls$|Rear_Walls$|Columns$|Shopfronts$|Gallery_Balustrades$|Gallery_Edges$|Entrance_|Glass_Lift_|Fire_Stairs_Door|Service_Corridors_Door)/.test(name)) return 'walls';
  return 'details';
}

export function chunkFor(name, bounds) {
  const role = visualRole(name);
  if (role === 'roof') return 'roof';
  if (role !== 'details') return 'shell';
  const room = name.match(/^(?:Shop_|Empty_)?((?:G|U)[EW]\d{2})(?:_|$)/);
  if (room) return 'unit-' + room[1].toLowerCase();
  if (/^(FC_|Food_)/.test(name)) return 'food-court';
  if (/^(Escalator_)/.test(name)) return 'circulation';
  const center = bounds.getCenter(new Vector3());
  if (Math.abs(center.x) > 25 || Math.abs(center.z) > 66) {
    return `exterior-${center.x < -25 ? 'west' : center.x > 25 ? 'east' : 'center'}-${center.z < 0 ? 'south' : 'north'}`;
  }
  return `common-${center.z < -22 ? 'south' : center.z > 22 ? 'north' : 'center'}`;
}

export function nodeBounds(json, i, matrix) {
  const box = new Box3();
  for (const primitive of json.meshes[json.nodes[i].mesh].primitives) {
    const a = json.accessors[primitive.attributes.POSITION];
    if (!a.min || !a.max) throw Error('Source position accessor needs declared bounds');
    const primitiveBounds = new Box3(new Vector3(...a.min), new Vector3(...a.max));
    box.union(primitiveBounds.applyMatrix4(matrix));
  }
  return box;
}

/** Copy the dependency closure, retaining shared meshes and all material channels. */
export function subsetGlb(source, nodeIds, matrices, compressedImages, doorOffsets = {}) {
  const { json: src, bin } = source;
  const out = { asset: { version: '2.0', generator: 'Avensky private shopping mall preparation v1' },
    scene: 0, scenes: [{ name: 'Mall section', nodes: [] }], nodes: [], meshes: [], materials: [],
    textures: [], images: [], samplers: [], accessors: [], bufferViews: [], buffers: [{ byteLength: 0 }],
    extensionsUsed: clone(src.extensionsUsed ?? []) };
  const blocks = [], maps = new Map(); let offset = 0;
  const append = (bytes, extras = {}) => {
    const pad = (4 - offset % 4) % 4;
    if (pad) { blocks.push(Buffer.alloc(pad)); offset += pad; }
    const index = out.bufferViews.length;
    out.bufferViews.push({ ...extras, buffer: 0, byteOffset: offset, byteLength: bytes.length });
    blocks.push(bytes); offset += bytes.length; return index;
  };
  const copy = (type, index) => {
    if (index === undefined) return undefined;
    const key = `${type}:${index}`;
    if (maps.has(key)) return maps.get(key);
    const raw = src[type][index], value = clone(raw);
    const n = out[type].length; maps.set(key, n); out[type].push(value);
    if (type === 'bufferViews') {
      if ((value.buffer ?? 0) !== 0) throw Error('Unexpected external geometry buffer');
      const start = value.byteOffset ?? 0;
      if (start + value.byteLength > bin.length) throw Error('Buffer view exceeds source bytes');
      out[type].pop();
      const actual = append(bin.subarray(start, start + value.byteLength), {
        ...(value.byteStride ? { byteStride: value.byteStride } : {}), ...(value.target ? { target: value.target } : {}) });
      if (actual !== n) throw Error('Buffer view remap disagreement');
    } else if (type === 'accessors') {
      if (value.bufferView !== undefined) value.bufferView = copy('bufferViews', value.bufferView);
      if (value.sparse) for (const part of ['indices', 'values']) value.sparse[part].bufferView = copy('bufferViews', value.sparse[part].bufferView);
    } else if (type === 'images') {
      const bytes = compressedImages[index];
      if (!bytes) throw Error('Missing prepared image');
      delete value.uri; value.bufferView = append(bytes); value.mimeType = 'image/jpeg';
    } else if (type === 'textures') {
      value.source = copy('images', value.source); value.sampler = copy('samplers', value.sampler);
    } else if (type === 'materials') {
      const visit = object => {
        for (const [key, entry] of Object.entries(object)) {
          if (!entry || typeof entry !== 'object') continue;
          if (/Texture$/.test(key) && Number.isInteger(entry.index)) entry.index = copy('textures', entry.index);
          else visit(entry);
        }
      }; visit(value);
    } else if (type === 'meshes') {
      for (const primitive of value.primitives) {
        primitive.material = copy('materials', primitive.material);
        primitive.indices = copy('accessors', primitive.indices);
        for (const name of Object.keys(primitive.attributes)) primitive.attributes[name] = copy('accessors', primitive.attributes[name]);
        for (const target of primitive.targets ?? []) for (const name of Object.keys(target)) target[name] = copy('accessors', target[name]);
      }
    }
    return n;
  };
  for (const i of nodeIds) {
    const node = src.nodes[i], matrix = matrices[i].clone();
    const translation = doorOffsets[node.name];
    if (translation) matrix.premultiply(new Matrix4().makeTranslation(...translation));
    out.scenes[0].nodes.push(out.nodes.length);
    out.nodes.push({ name: node.name, mesh: copy('meshes', node.mesh), matrix: matrix.toArray(),
      extras: { avenskyRole: visualRole(node.name), sourceNode: i, ...(translation ? { entranceState: 'open' } : {}) } });
  }
  out.buffers[0].byteLength = offset;
  return writeGlb(out, Buffer.concat(blocks));
}

function drawStats(document) {
  let primitives = 0, triangles = 0, instances = 0;
  for (const node of document.getRoot().listNodes()) {
    const mesh = node.getMesh(); if (!mesh) continue;
    const instancing = node.getExtension('EXT_mesh_gpu_instancing');
    const count = instancing?.listAttributes()[0]?.getCount() ?? 1;
    instances += count;
    for (const p of mesh.listPrimitives()) {
      primitives++; triangles += ((p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3) * count;
    }
  }
  return { drawPrimitives: primitives, triangles, instances };
}

/** Share immutable texture objects across rooms without duplicating their bytes. */
export async function externalizeImages(bytes, folder, textureRecords) {
  const {json, bin} = readGlb(Buffer.from(bytes), false);
  const imageViews = new Set();
  for (const image of json.images ?? []) {
    if (image.bufferView === undefined) throw Error('Expected embedded image before externalization');
    const view = json.bufferViews[image.bufferView];
    if ((view.buffer ?? 0) !== 0) throw Error('Image is not in the GLB binary chunk');
    const data = bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
    const sha256 = digest(data), name = `texture-${sha256}.jpg`, url = PREFIX + name;
    if (!textureRecords.has(url)) {
      await fs.writeFile(path.join(folder, name), data);
      textureRecords.set(url, {url, sha256, size: data.length});
    }
    imageViews.add(image.bufferView); delete image.bufferView; image.uri = url;
  }
  const blocks = [], offsets = new Map(), indices = new Map(); let size = 0;
  const relocate = (start, length) => {
    const key = `${start}:${length}`;
    if (offsets.has(key)) return offsets.get(key);
    if (start < 0 || start + length > bin.length) throw Error('Compressed geometry exceeds source buffer');
    const pad = (4 - size % 4) % 4;
    if (pad) { blocks.push(Buffer.alloc(pad)); size += pad; }
    const position = size; blocks.push(bin.subarray(start, start + length)); size += length;
    offsets.set(key, position); return position;
  };
  json.bufferViews = json.bufferViews.flatMap((view, i) => {
    if (imageViews.has(i)) return [];
    indices.set(i, indices.size);
    if ((view.buffer ?? 0) === 0) view.byteOffset = relocate(view.byteOffset ?? 0, view.byteLength);
    const compressed = view.extensions?.EXT_meshopt_compression;
    if (compressed && compressed.buffer === 0) compressed.byteOffset = relocate(compressed.byteOffset ?? 0, compressed.byteLength);
    return [view];
  });
  for (const accessor of json.accessors ?? []) {
    if (accessor.bufferView !== undefined) accessor.bufferView = indices.get(accessor.bufferView);
    if (accessor.sparse) for (const key of ['indices', 'values']) accessor.sparse[key].bufferView = indices.get(accessor.sparse[key].bufferView);
  }
  json.buffers[0].byteLength = size;
  return writeGlb(json, Buffer.concat(blocks));
}

export async function prepare(sourcePath, outputPath, doorFile) {
  const output = path.resolve(outputPath);
  if (output === repo || output.startsWith(repo + path.sep)) throw Error('Private art must be outside the public repository');
  const bytes = await fs.readFile(sourcePath), sourceHash = digest(bytes), source = readGlb(bytes);
  const { json, bin } = source, matrices = worldMatrices(json);
  await fs.mkdir(output, { recursive: true });
  const files = path.join(output, 'models/world/shopping-mall');
  const cache = path.join(output, 'texture-cache');
  await fs.mkdir(files, { recursive: true }); await fs.mkdir(cache, { recursive: true });
  const offsets = doorFile ? JSON.parse(await fs.readFile(doorFile, 'utf8')) : {};
  const doorOffsets = offsets.openEntranceOffsets ?? offsets;
  if (Object.keys(doorOffsets).length !== 16) throw Error('Expected the 16 measured open entrance leaf translations');
  const images = [];
  for (const [i, image] of json.images.entries()) {
    if (image.bufferView === undefined) throw Error('External source textures are unsupported');
    const v = json.bufferViews[image.bufferView];
    const original = bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength);
    const cached = path.join(cache, digest(original) + '-1024-q88-444.jpg');
    try { images[i] = await fs.readFile(cached); }
    catch {
      images[i] = await sharp(original).resize({ width: 1024, height: 1024, fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 88, chromaSubsampling: '4:4:4' }).toBuffer();
      await fs.writeFile(cached, images[i]);
    }
    if ((i + 1) % 48 === 0) console.log(`Prepared ${i + 1}/${json.images.length} images`);
  }
  const groups = new Map(), totalBounds = new Box3(), nodes = [];
  json.nodes.forEach((node, i) => {
    if (node.mesh === undefined) return;
    const matrix = matrices[i].clone();
    if (doorOffsets[node.name]) matrix.premultiply(new Matrix4().makeTranslation(...doorOffsets[node.name]));
    const bounds = nodeBounds(json, i, matrix), id = chunkFor(node.name ?? '', bounds);
    const group = groups.get(id) ?? { id, nodes: [], bounds: new Box3() };
    group.nodes.push(i); group.bounds.union(bounds); totalBounds.union(bounds); groups.set(id, group);
    nodes.push({ index: i, name: node.name, chunk: id, role: visualRole(node.name ?? '') });
  });
  await MeshoptEncoder.ready; await MeshoptDecoder.ready;
  const io = new NodeIO().setLogger(new Logger(Logger.Verbosity.ERROR)).registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
  const textures = new Map();
  const chunks = [], ordered = [...groups.values()].sort((a, b) => a.id === 'shell' ? -1 : b.id === 'shell' ? 1 : a.id.localeCompare(b.id));
  for (const group of ordered) {
    const document = await io.readBinary(subsetGlb(source, group.nodes, matrices, images, doorOffsets));
    for (const node of document.getRoot().listNodes()) if (node.getMesh()) {
      const mesh = node.getMesh(), role = node.getExtras().avenskyRole;
      const previous = mesh.getExtras().avenskyRole;
      if (previous && previous !== role) throw Error('Shared geometry crosses surface roles; split it before instancing');
      mesh.setExtras({ ...mesh.getExtras(), avenskyRole: role });
    }
    await document.transform(dedup(), prune({ keepLeaves: false }), instance({ min: 2 }));
    // Preserve an explicit role on transformed/instanced nodes without face classification.
    for (const node of document.getRoot().listNodes()) if (node.getMesh()) {
      const extra = node.getExtras();
      node.setExtras({ ...extra, avenskyRole: extra.avenskyRole ?? node.getMesh().getExtras().avenskyRole ?? (group.id === 'roof' ? 'roof' : 'details') });
    }
    // Join only static singleton geometry within a surface role. GPU instances
    // retain shared vertex buffers; unrelated surface masks never get merged.
    const scene = document.getRoot().getDefaultScene(), roleGroups = new Map();
    for (const node of scene.listChildren().slice()) {
      const role = node.getExtras().avenskyRole ?? 'details';
      let parent = roleGroups.get(role);
      if (!parent) { parent = document.createNode(`mall-role-${role}`).setExtras({avenskyRole: role}); scene.addChild(parent); roleGroups.set(role, parent); }
      scene.removeChild(node); parent.addChild(node);
    }
    await document.transform(join({filter: node => !node.getExtension('EXT_mesh_gpu_instancing')}));
    for (const node of document.getRoot().listNodes()) if (node.getMesh()) {
      const role = node.getExtras().avenskyRole ?? node.getParentNode()?.getExtras().avenskyRole ?? 'details';
      node.setExtras({...node.getExtras(), avenskyRole: role});
    }
    await document.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 16, quantizeNormal: 12, quantizeTexcoord: 14 }));
    const result = await externalizeImages(await io.writeBinary(document), files, textures), name = `${group.id}.v1.glb`;
    await fs.writeFile(path.join(files, name), result);
    const stats = drawStats(document);
    chunks.push({ id: group.id, url: PREFIX + name, sha256: digest(result), size: result.length,
      bounds: { min: group.bounds.min.toArray().map(round), max: group.bounds.max.toArray().map(round) },
      role: ['shell', 'roof', 'circulation'].includes(group.id) ? 'shell' : 'interior',
      sourceNodes: group.nodes.length, ...stats });
    console.log(`${group.id}: ${group.nodes.length} nodes → ${stats.drawPrimitives} primitives, ${(result.length / 1048576).toFixed(2)} MiB`);
  }
  const summary = { format: 'avensky-shopping-mall-preparation', version: 1, sourceSha256: sourceHash,
    sourceBytes: bytes.length, origin: [0, 0, 0], bounds: { min: totalBounds.min.toArray().map(round), max: totalBounds.max.toArray().map(round) },
    size: totalBounds.getSize(new Vector3()).toArray().map(round), chunks, textures: [...textures.values()], nodes, openEntranceOffsets: doorOffsets,
    outputBytes: chunks.reduce((sum, c) => sum + c.size, 0) + [...textures.values()].reduce((sum, t) => sum + t.size, 0), texturesMaxDimension: 1024,
    limitations: ['No physical-device performance result', 'Material appearance requires renderer review', 'Moving lifts and escalators are not implemented'] };
  await fs.writeFile(path.join(output, 'visual-preparation.json'), JSON.stringify(summary, null, 2) + '\n');
  console.log(`Prepared ${chunks.length} private sections, ${(summary.outputBytes / 1048576).toFixed(2)} MiB total.`);
  return summary;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [source, output, doors] = process.argv.slice(2);
  if (!source || !output || !doors) throw Error('Usage: node scripts/assets/prepare_shopping_mall_visuals.mjs SOURCE.glb PRIVATE_OUTPUT ENTRANCE_OFFSETS.json');
  await prepare(source, output, doors);
}

#!/usr/bin/env node
/**
 * Private, reproducible Rook GLB texture preparation.
 *
 * Usage: node optimize_rook.mjs --assembled /private/build/assembled --node-package /project/frontend/package.json [--diagnostic]
 *
 * --diagnostic builds and validates the optimized asset in memory, writing only
 * optimization_preview.json. The normal run first preserves the exact Blender
 * export as assembled/rook-dorian.source.glb, then atomically replaces v1.glb.
 * Existing sources are never overwritten. Repeat runs can reuse the preserved
 * source only when the previous report identifies the current optimized file.
 *
 * No mesh, skin, UV, target, material, or hierarchy transforms are applied.
 * No JPEG, palette quantization, Draco, Meshopt, or KTX dependency is introduced.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const args = process.argv.slice(2);
const diagnostic = args.includes('--diagnostic');
const option = (key) => { const i = args.indexOf(key); assert(i >= 0 && args[i + 1], `Missing ${key}`); return path.resolve(args[i + 1]); };
const assembled = option('--assembled');
const require = createRequire(option('--node-package'));
const { NodeIO } = require('@gltf-transform/core');
const { ALL_EXTENSIONS } = require('@gltf-transform/extensions');
const sharp = require('sharp');
sharp.concurrency(2);

const inputPath = path.join(assembled, 'rook-dorian.v1.glb');
const sourcePath = path.join(assembled, 'rook-dorian.source.glb');
const reportPath = path.join(assembled, 'optimization_report.json');
const targetSizes = new Map([
  ['Shirt_Normal', 1024], ['Pants_Normal', 1024],
  ['Shirt_Roughness', 1024], ['Pants_Roughness', 1024],
  ['Shirt_Difuse', 2048], ['Pants_Difuse', 2048],
  ['T_Body_BaseColor', 1024], ['T_Body_Normal', 1024], ['T_Body_Roughness', 1024],
  ['T_Teeth_BaseColor', 1024], ['T_Teeth_Normal', 1024],
  ['T_Head_Normal', 1024], ['T_Head_Roughness', 1024], ['T_HairBrows_Normal', 1024],
  ['Uri_Hair_RGBA', 2048], ['Uri_Brows_RGBA', 2048], ['Uri_Lashes_RGBA', 2048],
  ['T_Head_BaseColor', 2048], ['Uri_Eyes_Brown', 1024],
]);
const sha = (data) => createHash('sha256').update(data).digest('hex');
const bytesOf = (array) => Buffer.from(array.buffer, array.byteOffset, array.byteLength);
const name = (property) => property?.getName() ?? null;
const sorted = (items) => [...items].sort((a, b) => a.name.localeCompare(b.name));

function parseGLB(data) {
  assert(data.length >= 20, 'GLB is truncated.');
  assert.equal(data.toString('ascii', 0, 4), 'glTF', 'GLB magic mismatch.');
  assert.equal(data.readUInt32LE(4), 2, 'Only GLB 2 is accepted.');
  assert.equal(data.readUInt32LE(8), data.length, 'GLB header length mismatch.');
  assert.equal(data.readUInt32LE(16), 0x4e4f534a, 'Missing first JSON chunk.');
  const jsonLength = data.readUInt32LE(12);
  assert(20 + jsonLength <= data.length, 'GLB JSON chunk is truncated.');
  const json = JSON.parse(data.toString('utf8', 20, 20 + jsonLength));
  assert((json.buffers ?? []).every((x) => !x.uri), 'External buffers are not accepted.');
  assert((json.images ?? []).every((x) => x.bufferView !== undefined && !x.uri),
    'All texture images must remain embedded.');
  return json;
}

function preserveExactNodeTransforms(data, sourceJSON) {
  // The writer omits TRS values within its default-value epsilon, including
  // authored near-unit bone scales. Restore those JSON numbers exactly rather
  // than relaxing the bind-pose check. BIN bytes and relative offsets are intact.
  const json = parseGLB(data);
  const sourceNodes = new Map(sourceJSON.nodes.map((node) => [node.name, node]));
  assert.equal(sourceNodes.size, sourceJSON.nodes.length, 'Source node names must be unique.');
  for (const node of json.nodes) {
    const original = sourceNodes.get(node.name);
    assert(original, `Unexpected output node ${node.name}.`);
    for (const field of ['translation', 'rotation', 'scale', 'matrix']) {
      if (Object.hasOwn(original, field)) node[field] = original[field];
      else delete node[field];
    }
  }
  const jsonBytes = Buffer.from(JSON.stringify(json), 'utf8');
  const paddedLength = (jsonBytes.length + 3) & ~3;
  const oldJSONLength = data.readUInt32LE(12);
  const remainder = data.subarray(20 + oldJSONLength);
  const output = Buffer.alloc(20 + paddedLength + remainder.length, 0x20);
  output.write('glTF', 0, 'ascii');
  output.writeUInt32LE(2, 4);
  output.writeUInt32LE(output.length, 8);
  output.writeUInt32LE(paddedLength, 12);
  output.writeUInt32LE(0x4e4f534a, 16);
  jsonBytes.copy(output, 20);
  remainder.copy(output, 20 + paddedLength);
  return output;
}

async function readStable(file) {
  const before = await fs.stat(file);
  const data = await fs.readFile(file);
  const after = await fs.stat(file);
  assert.equal(before.size, after.size, 'Source changed size during read.');
  assert.equal(before.mtimeMs, after.mtimeMs, 'Source changed while being read.');
  assert.equal(data.length, after.size, 'Source read was incomplete.');
  parseGLB(data);
  return { data, size: after.size, mtimeMs: after.mtimeMs, sha256: sha(data) };
}

async function exists(file) {
  try { await fs.access(file); return true; } catch (err) {
    if (err.code === 'ENOENT') return false;
    throw err;
  }
}

function accessorSnapshot(accessor) {
  if (!accessor) return null;
  const array = accessor.getArray();
  assert(array, 'Unloaded accessor.');
  return {
    type: accessor.getType(), componentType: accessor.getComponentType(),
    count: accessor.getCount(), normalized: accessor.getNormalized(),
    arrayType: array.constructor.name, sha256: sha(bytesOf(array)),
    extras: accessor.getExtras(),
  };
}

function attributesSnapshot(property) {
  return Object.fromEntries(property.listSemantics().sort().map((semantic) =>
    [semantic, accessorSnapshot(property.getAttribute(semantic))]));
}

function textureSlot(owner, slot) {
  const texture = owner[`get${slot}Texture`]();
  const info = owner[`get${slot}TextureInfo`]();
  return texture ? {
    name: texture.getName(), texCoord: info.getTexCoord(),
    magFilter: info.getMagFilter(), minFilter: info.getMinFilter(),
    wrapS: info.getWrapS(), wrapT: info.getWrapT(), extras: info.getExtras(),
  } : null;
}

function staticSnapshot(document) {
  const root = document.getRoot();
  const meshIndex = new Map(root.listMeshes().map((x, i) => [x, i]));
  const skinIndex = new Map(root.listSkins().map((x, i) => [x, i]));
  const snapshot = {
    rootExtras: root.getExtras(), defaultScene: name(root.getDefaultScene()),
    extensionsUsed: root.listExtensionsUsed().map((x) => x.extensionName).sort(),
    extensionsRequired: root.listExtensionsRequired().map((x) => x.extensionName).sort(),
    scenes: root.listScenes().map((scene) => ({
      name: scene.getName(), children: scene.listChildren().map(name), extras: scene.getExtras(),
    })),
    nodes: sorted(root.listNodes().map((node) => ({
      name: node.getName(), translation: node.getTranslation(), rotation: node.getRotation(),
      scale: node.getScale(), children: node.listChildren().map(name),
      mesh: meshIndex.get(node.getMesh()) ?? null,
      skin: skinIndex.get(node.getSkin()) ?? null,
      weights: node.getWeights(), extras: node.getExtras(),
    }))),
    skins: root.listSkins().map((skin) => ({
      name: skin.getName(), skeleton: name(skin.getSkeleton()), joints: skin.listJoints().map(name),
      inverseBindMatrices: accessorSnapshot(skin.getInverseBindMatrices()), extras: skin.getExtras(),
    })),
    meshes: root.listMeshes().map((mesh) => ({
      name: mesh.getName(), weights: mesh.getWeights(), extras: mesh.getExtras(),
      primitives: mesh.listPrimitives().map((primitive) => ({
        mode: primitive.getMode(), material: name(primitive.getMaterial()), extras: primitive.getExtras(),
        indices: accessorSnapshot(primitive.getIndices()), attributes: attributesSnapshot(primitive),
        targets: primitive.listTargets().map((target) => ({
          name: target.getName(), extras: target.getExtras(), attributes: attributesSnapshot(target),
        })),
      })),
    })),
    materials: root.listMaterials().map((material) => {
      const specular = material.getExtension('KHR_materials_specular');
      return {
        name: material.getName(), extras: material.getExtras(),
        alphaMode: material.getAlphaMode(), alphaCutoff: material.getAlphaCutoff(),
        doubleSided: material.getDoubleSided(), baseColorFactor: material.getBaseColorFactor(),
        emissiveFactor: material.getEmissiveFactor(), metallicFactor: material.getMetallicFactor(),
        roughnessFactor: material.getRoughnessFactor(), normalScale: material.getNormalScale(),
        occlusionStrength: material.getOcclusionStrength(),
        slots: Object.fromEntries(['BaseColor', 'Normal', 'MetallicRoughness', 'Occlusion', 'Emissive']
          .map((slot) => [slot, textureSlot(material, slot)])),
        specular: specular ? {
          factor: specular.getSpecularFactor(), colorFactor: specular.getSpecularColorFactor(),
          texture: textureSlot(specular, 'Specular'), colorTexture: textureSlot(specular, 'SpecularColor'),
          extras: specular.getExtras(),
        } : null,
      };
    }),
  };
  assert.equal(new Set(snapshot.nodes.map((x) => x.name)).size, snapshot.nodes.length,
    'Unique node names are needed for exact hierarchy validation.');
  return snapshot;
}

function mipBytes(width, height) {
  let bytes = 0;
  for (;;) {
    bytes += width * height * 4;
    if (width === 1 && height === 1) return bytes;
    width = Math.max(1, Math.floor(width / 2)); height = Math.max(1, Math.floor(height / 2));
  }
}

async function imageBudget(document) {
  const images = [];
  for (const texture of document.getRoot().listTextures()) {
    const data = texture.getImage();
    const meta = await sharp(data).metadata();
    assert.equal(meta.format, 'png', `Non-PNG texture: ${texture.getName()}`);
    images.push({ name: texture.getName(), width: meta.width, height: meta.height,
      channels: meta.channels, hasAlpha: meta.hasAlpha, embeddedBytes: data.byteLength,
      sha256: sha(data), rgba8Bytes: meta.width * meta.height * 4,
      rgba8WithMipmapsBytes: mipBytes(meta.width, meta.height) });
  }
  return {
    imageCount: images.length,
    embeddedBytes: images.reduce((n, x) => n + x.embeddedBytes, 0),
    rgba8Bytes: images.reduce((n, x) => n + x.rgba8Bytes, 0),
    rgba8WithMipmapsBytes: images.reduce((n, x) => n + x.rgba8WithMipmapsBytes, 0),
    images,
  };
}

async function writeJSONAtomic(file, value) {
  const temporary = `${file}.${process.pid}.tmp`;
  await fs.writeFile(temporary, JSON.stringify(value, null, 2) + '\n', { flag: 'wx' });
  await fs.rename(temporary, file);
}

async function main() {
  const current = await readStable(inputPath);
  let source = current;
  if (!diagnostic && await exists(sourcePath)) {
    source = await readStable(sourcePath);
    if (source.sha256 !== current.sha256) {
      const previous = JSON.parse(await fs.readFile(reportPath, 'utf8'));
      assert.equal(previous.source.sha256, source.sha256, 'Preserved source differs from previous report.');
      assert.equal(previous.output.sha256, current.sha256,
        'New Blender export detected; archive the previous source/report before optimizing again.');
    }
  }
  const sourceJSON = parseGLB(source.data);
  assert.deepEqual(sourceJSON.extensionsUsed ?? [], ['KHR_materials_specular'],
    'Unexpected extension; review before processing.');
  assert.equal((sourceJSON.extensionsRequired ?? []).length, 0, 'Unexpected required decoder extension.');
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const document = await io.readBinary(source.data);
  const beforeStatic = staticSnapshot(document);
  assert.equal(document.getRoot().listAnimations().length, 0, 'Rook must use player runtime clips only.');
  const beforeImages = await imageBudget(document);
  assert.equal(beforeStatic.nodes.length, 227, 'Unexpected source node count.');
  assert.equal(beforeStatic.skins.length, 1, 'Expected one master skeleton.');
  assert.equal(beforeStatic.skins[0].joints.length, 209, 'Expected all 209 master bones.');
  const morphCount = beforeStatic.meshes.reduce((n, m) => n + (m.extras.targetNames ?? []).length, 0);
  assert.equal(morphCount, 84, 'Expected all 84 per-mesh facial controls.');
  assert.equal(beforeStatic.meshes.length, 16, 'Expected four body partitions, original head/hair/shoes, and starter outfit.');
  assert.equal(beforeStatic.nodes.find((n) => n.name === 'Rook')?.extras.avenskyRig, 'rook-dorian-v1');
  assert.deepEqual(new Set(beforeImages.images.map((x) => x.name)), new Set(targetSizes.keys()),
    'Texture set changed; review the explicit texture budget.');

  const resized = [];
  for (const texture of document.getRoot().listTextures()) {
    const before = beforeImages.images.find((x) => x.name === texture.getName());
    const size = targetSizes.get(texture.getName());
    assert(before.width >= size && before.height >= size, 'Optimizer must not upscale.');
    if (before.width === size && before.height === size) continue;
    assert(!before.hasAlpha, `Alpha-bearing texture must remain untouched: ${before.name}`);
    const resizedPNG = await sharp(texture.getImage())
      .resize(size, size, { fit: 'fill', kernel: sharp.kernel.lanczos3 })
      .png({ compressionLevel: 9, adaptiveFiltering: true, palette: false })
      .toBuffer();
    texture.setImage(resizedPNG).setMimeType('image/png');
    resized.push(before.name);
    console.log(`${before.name}: ${before.width}x${before.height} -> ${size}x${size}, ${before.embeddedBytes} -> ${resizedPNG.length} bytes`);
  }

  // Only image resizing: no prune, dedup, animation or geometry transforms.
  const outputBytes = preserveExactNodeTransforms(Buffer.from(await io.writeBinary(document)), sourceJSON);
  const outputJSON = parseGLB(outputBytes);
  assert.deepEqual(outputJSON.extensionsUsed ?? [], sourceJSON.extensionsUsed ?? [], 'Extensions changed.');
  assert.deepEqual(outputJSON.extensionsRequired ?? [], sourceJSON.extensionsRequired ?? [], 'Required extensions changed.');
  const verifiedDocument = await io.readBinary(outputBytes);
  const afterStatic = staticSnapshot(verifiedDocument);
  assert.deepEqual(afterStatic, beforeStatic,
    'Static geometry, UVs, weights, bind matrices, target names/data, hierarchy, or materials changed.');
  assert.equal(verifiedDocument.getRoot().listAnimations().length, 0);
  const animationValidation = { passed: true, clips: [], policy: 'Player runtime clips only; none embedded.' };
  const afterImages = await imageBudget(verifiedDocument);
  assert.equal(afterImages.imageCount, beforeImages.imageCount, 'Image count changed.');
  for (const before of beforeImages.images) {
    const after = afterImages.images.find((x) => x.name === before.name);
    assert(after, `Lost texture ${before.name}.`);
    assert.equal(after.width, targetSizes.get(before.name));
    assert.equal(after.height, targetSizes.get(before.name));
    assert.equal(after.channels, before.channels, `Texture channels changed: ${before.name}`);
    assert.equal(after.hasAlpha, before.hasAlpha, `Alpha changed: ${before.name}`);
    if (!resized.includes(before.name)) assert.equal(after.sha256, before.sha256,
      `Protected full-resolution image bytes changed: ${before.name}`);
  }
  assert(outputBytes.length < source.data.length, 'Optimization did not reduce GLB size.');
  const report = {
    formatVersion: 1, createdAt: new Date().toISOString(), diagnostic,
    source: { path: diagnostic ? inputPath : sourcePath, sha256: source.sha256, bytes: source.data.length },
    output: { path: diagnostic ? null : inputPath, sha256: sha(outputBytes), bytes: outputBytes.length },
    savedBytes: source.data.length - outputBytes.length,
    savedPercent: 100 * (1 - outputBytes.length / source.data.length),
    texturePolicy: 'PNG only; Lanczos3 downsampling; no channel transforms; protected alpha and head color unchanged.',
    gpuEstimateNote: 'RGBA8 equivalent storage estimate; full mip chain included separately. Excludes geometry, render targets, driver alignment and framebuffer memory.',
    before: { images: beforeImages, nonImageBytes: source.data.length - beforeImages.embeddedBytes },
    after: { images: afterImages, nonImageBytes: outputBytes.length - afterImages.embeddedBytes },
    resizedImages: resized,
    validation: {
      passed: true, staticSnapshotSHA256: sha(JSON.stringify(beforeStatic)),
      nodes: afterStatic.nodes.length, meshes: afterStatic.meshes.length,
      skins: afterStatic.skins.length, joints: afterStatic.skins[0].joints.length,
      perMeshMorphControls: morphCount,
      bindMatricesGeometryUVSkinWeightsMorphDataAndNamesUnchanged: true,
      materialsAndTextureBindingsUnchanged: true, hierarchyAndStaticTransformsUnchanged: true,
      protectedImagesByteIdentical: true, runtimeDecoderExtensionsAdded: [],
      animations: animationValidation,
    },
  };
  // Re-check the input after CPU work so a concurrent new Blender export is never overwritten.
  const rechecked = await readStable(inputPath);
  assert.equal(rechecked.sha256, current.sha256, 'Input changed during optimization; refusing to replace it.');
  if (diagnostic) {
    await writeJSONAtomic(path.join(assembled, 'optimization_preview.json'), report);
  } else {
    if (!(await exists(sourcePath))) {
      await fs.writeFile(sourcePath, source.data, { flag: 'wx' });
      assert.equal((await readStable(sourcePath)).sha256, source.sha256, 'Preserved source readback failed.');
    }
    const temporary = path.join(assembled, `rook-dorian.v1.${process.pid}.tmp.glb`);
    await fs.writeFile(temporary, outputBytes, { flag: 'wx' });
    assert.equal((await readStable(temporary)).sha256, report.output.sha256, 'Optimized file readback failed.');
    const finalInput = await readStable(inputPath);
    assert.equal(finalInput.sha256, current.sha256, 'New Blender export arrived before replacement.');
    await fs.rename(temporary, inputPath);
    await writeJSONAtomic(reportPath, report);
  }
  console.log(JSON.stringify({ diagnostic, sourceBytes: report.source.bytes, outputBytes: report.output.bytes,
    savedPercent: report.savedPercent, sha256: report.output.sha256,
    imageBytes: report.after.images.embeddedBytes,
    rgba8WithMipmapsBytes: report.after.images.rgba8WithMipmapsBytes,
    validation: report.validation, report: diagnostic ? 'optimization_preview.json' : 'optimization_report.json' }, null, 2));
}

await main();

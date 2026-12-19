#!/usr/bin/env node
/** Private trial preparation only. This script does not register or publish art. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const require = createRequire(path.join(repo, "frontend/package.json"));
export const SWAMP_FOREST_TRIAL = [
  { stem: "CaneGreenDetail01", targetHeightM: 1.8, habitat: "marsh-reed" },
  { stem: "SwampGrass01", targetHeightM: .65, habitat: "low-marsh-grass" },
  { stem: "SwampSedgeGreenDetail01", targetHeightM: 1.1, habitat: "marsh-sedge" },
  { stem: "GrassDetail04", targetHeightM: .4, habitat: "dry-margin-grass" },
  { stem: "BushesOvergrown01", targetHeightM: 2.2, habitat: "inland-shrub" },
  { stem: "TreesBIG01", targetHeightM: 8, habitat: "inland-tree" },
  { stem: "AspenTree01", targetHeightM: 10, habitat: "inland-tree" },
];
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const within = (root, file) => {
  const relative = path.relative(root, file);
  return relative === "" || (!path.isAbsolute(relative) && relative !== ".." && !relative.startsWith(".." + path.sep));
};
function finite(tokens, count, label) {
  if (tokens.length !== count || tokens.some(token => !token || !Number.isFinite(Number(token)) || Math.abs(Number(token)) > 1e8))
    throw Error(label + ": expected " + count + " finite numeric components");
  return tokens.map(Number);
}
function index(token, count, label) {
  if (!/^-?[1-9][0-9]*$/.test(token)) throw Error(label + ": invalid OBJ index");
  const value = Number(token), resolved = value > 0 ? value - 1 : count + value;
  if (!Number.isSafeInteger(value) || resolved < 0 || resolved >= count) throw Error(label + ": OBJ index is out of range");
  return resolved;
}

/** The selected archive contains triangles with explicit UVs and normals.
 * Reject unsupported topology rather than invent an n-gon triangulation. */
export function parseSwampObj(text, label = "OBJ") {
  if (typeof text !== "string" || Buffer.byteLength(text) > 32 * 1024 * 1024) throw Error(label + ": OBJ exceeds the trial limit");
  const positions = [], uvs = [], normals = [], groups = new Map(), libraries = [], comments = [];
  let material = "default", triangles = 0;
  for (const [lineIndex, raw] of text.split(/\r?\n/).entries()) {
    const where = label + ":" + (lineIndex + 1), line = raw.trim();
    if (!line) continue;
    if (line.startsWith("#")) { if (/units|coordinates/i.test(line)) comments.push(line.slice(1).trim()); continue; }
    const [kind, ...tokens] = line.split("#", 1)[0].trim().split(/\s+/);
    if (kind === "v") positions.push(finite(tokens, 3, where));
    else if (kind === "vt") uvs.push(finite(tokens, 2, where));
    else if (kind === "vn") {
      const value = finite(tokens, 3, where), length = Math.hypot(...value);
      if (length < .99 || length > 1.01) throw Error(where + ": source normals must already be unit vectors");
      normals.push(value);
    } else if (kind === "mtllib") {
      if (tokens.length !== 1 || !/^[A-Za-z0-9_-]+\.mtl$/.test(tokens[0])) throw Error(where + ": unsafe material-library reference");
      libraries.push(tokens[0]);
    } else if (kind === "usemtl") {
      if (tokens.length !== 1 || !/^[A-Za-z0-9_.:-]+$/.test(tokens[0])) throw Error(where + ": unsupported material name");
      material = tokens[0];
    } else if (kind === "f") {
      if (tokens.length !== 3) throw Error(where + ": triangulate source faces before preparing this trial");
      const face = tokens.map(token => {
        const parts = token.split("/");
        if (parts.length !== 3 || parts.some(part => !part)) throw Error(where + ": every corner requires position/UV/normal indices");
        return [index(parts[0], positions.length, where), index(parts[1], uvs.length, where), index(parts[2], normals.length, where)];
      });
      const [a, b, c] = face.map(corner => positions[corner[0]]), u = b.map((n, i) => n - a[i]), v = c.map((n, i) => n - a[i]);
      const area = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]);
      if (area < 1e-12) throw Error(where + ": degenerate source triangle");
      const faces = groups.get(material) ?? []; faces.push(face); groups.set(material, faces);
      if (++triangles > 100_000) throw Error(label + ": triangle budget exceeded");
    } else if (!["g", "o", "s"].includes(kind)) throw Error(where + ": unsupported OBJ record " + kind);
    if (Math.max(positions.length, uvs.length, normals.length) > 300_000) throw Error(label + ": attribute budget exceeded");
  }
  if (!triangles || !positions.length || !uvs.length || !normals.length) throw Error(label + ": incomplete textured triangle mesh");
  return { positions, uvs, normals, groups, libraries, comments, triangles };
}

function bounds(points) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const point of points) for (let i = 0; i < 3; i++) { min[i] = Math.min(min[i], point[i]); max[i] = Math.max(max[i], point[i]); }
  return { min, max, size: max.map((n, i) => n - min[i]) };
}
export function normalizeSwampObj(mesh, targetHeightM) {
  if (!Number.isFinite(targetHeightM) || targetHeightM < .1 || targetHeightM > 20) throw Error("Trial target height must be 0.1–20 m");
  const referenced = new Set([...mesh.groups.values()].flat(2).map(corner => corner[0]));
  const points = [...referenced].map(i => mesh.positions[i]), measured = bounds(points);
  if (measured.size[1] < 1e-6 || measured.size.some(n => !Number.isFinite(n) || n <= 0)) throw Error("Cannot normalize an empty or flat source extent");
  const feet = points.filter(point => point[1] <= measured.min[1] + measured.size[1] * .02), footBounds = bounds(feet);
  const root = [(footBounds.min[0] + footBounds.max[0]) / 2, measured.min[1], (footBounds.min[2] + footBounds.max[2]) / 2];
  const scale = targetHeightM / measured.size[1], primitives = [];
  let maxUvFloat32Error = 0;
  for (const [material, faces] of mesh.groups) {
    const tuples = new Map(), position = [], normal = [], uv = [], indices = [];
    for (const face of faces) for (const corner of face) {
      const key = corner.join("/");
      if (!tuples.has(key)) {
        tuples.set(key, tuples.size);
        position.push(...mesh.positions[corner[0]].map((n, i) => Math.fround((n - root[i]) * scale)));
        normal.push(...mesh.normals[corner[2]].map(Math.fround));
        for (const n of mesh.uvs[corner[1]]) {
          const rounded = Math.fround(n); maxUvFloat32Error = Math.max(maxUvFloat32Error, Math.abs(n - rounded)); uv.push(rounded);
        }
      }
      indices.push(tuples.get(key));
    }
    primitives.push({ material, position: new Float32Array(position), normal: new Float32Array(normal),
      uv: new Float32Array(uv), indices: tuples.size <= 65535 ? new Uint16Array(indices) : new Uint32Array(indices) });
  }
  const converted = bounds(primitives.flatMap(primitive => Array.from({ length: primitive.position.length / 3 },
    (_, i) => Array.from(primitive.position.subarray(i * 3, i * 3 + 3)))));
  if (Math.abs(converted.min[1]) > 1e-6 || Math.abs(converted.max[1] - targetHeightM) > 1e-5) throw Error("Root/height normalization failed");
  return { primitives, sourceBounds: measured, root, scale, bounds: converted, maxUvFloat32Error,
    rootMethod: "Y=min referenced vertex Y; XZ=center of the referenced vertex footprint in the lowest 2% of source height" };
}

export async function readPrivateSource(sourceRoot, relative, maxBytes = 128 * 1024 * 1024) {
  if (typeof relative !== "string" || relative.includes("\\") || relative.includes("\0") || path.isAbsolute(relative) ||
      relative.split("/").some(part => !part || part === "." || part === "..")) throw Error("Unsafe relative source path");
  const realRoot = await fs.realpath(sourceRoot), file = await fs.realpath(path.join(realRoot, relative));
  if (!within(realRoot, file)) throw Error("Source symlink escapes the selected private folder");
  const stat = await fs.stat(file);
  if (!stat.isFile() || stat.size <= 0 || stat.size > maxBytes) throw Error("Invalid or oversized source file: " + relative);
  const bytes = await fs.readFile(file);
  return { bytes, receipt: { file: relative, sha256: hash(bytes), size: bytes.length } };
}

function alphaSummary(data, channels) {
  let opaqueAtCutoff = 0, transparent = 0, min = 255, max = 0;
  for (let i = channels - 1; i < data.length; i += channels) {
    const value = data[i]; min = Math.min(min, value); max = Math.max(max, value);
    if (value >= 128) opaqueAtCutoff++;
    if (value === 0) transparent++;
  }
  const pixels = data.length / channels;
  return { min, max, coverageAtHalf: opaqueAtCutoff / pixels, fullyTransparentFraction: transparent / pixels };
}
async function diffuseTexture(sharp, bytes) {
  const metadata = await sharp(bytes, { limitInputPixels: 4096 * 4096 }).metadata();
  if (metadata.format !== "png" || !metadata.hasAlpha || metadata.pages > 1) throw Error("Diffuse must be a single PNG with alpha");
  const source = await sharp(bytes).toColourspace("srgb").ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const png = await sharp(bytes).toColourspace("srgb").ensureAlpha()
    .resize({ width: 1024, height: 1024, fit: "inside", withoutEnlargement: true, kernel: "lanczos3" })
    .flip().png({ compressionLevel: 9, adaptiveFiltering: false, palette: false }).toBuffer();
  const output = await sharp(png).raw().toBuffer({ resolveWithObject: true });
  if (output.info.channels !== 4 || Math.max(output.info.width, output.info.height) > 1024) throw Error("Bounded RGBA texture conversion failed");
  const originalAlpha = alphaSummary(source.data, source.info.channels), alpha = alphaSummary(output.data, output.info.channels);
  if (alpha.min !== 0 || alpha.max !== 255) throw Error("The trial diffuse lost its transparent or opaque alpha range");
  return { png, receipt: { sourceWidth: metadata.width, sourceHeight: metadata.height, width: output.info.width,
    height: output.info.height, channels: 4, mimeType: "image/png", sha256: hash(png), size: png.length,
    originalAlpha, alpha, imageTransform: "vertical flip for glTF texture origin; source UV values unchanged", maxDimension: 1024 } };
}

async function writeVerifiedGlb(Document, io, candidate, geometry, texture) {
  const doc = new Document(), buffer = doc.createBuffer();
  const image = doc.createTexture(candidate.stem + " diffuse alpha").setMimeType("image/png").setImage(texture.png);
  const material = doc.createMaterial(candidate.stem + " restored diffuse")
    .setBaseColorFactor([1, 1, 1, 1]).setBaseColorTexture(image).setAlphaMode("MASK").setAlphaCutoff(.5)
    .setDoubleSided(true).setMetallicFactor(0).setRoughnessFactor(.8);
  material.getBaseColorTextureInfo().setWrapS(10497).setWrapT(10497).setMagFilter(9729).setMinFilter(9987);
  const attr = (type, values) => doc.createAccessor().setType(type).setArray(values).setBuffer(buffer);
  const mesh = doc.createMesh(candidate.stem);
  for (const primitive of geometry.primitives) mesh.addPrimitive(doc.createPrimitive()
    .setAttribute("POSITION", attr("VEC3", primitive.position)).setAttribute("NORMAL", attr("VEC3", primitive.normal))
    .setAttribute("TEXCOORD_0", attr("VEC2", primitive.uv)).setIndices(attr("SCALAR", primitive.indices))
    .setMaterial(material).setExtras({ sourceMaterial: primitive.material }));
  const scene = doc.createScene("Private trial palette");
  scene.addChild(doc.createNode(candidate.stem).setMesh(mesh)); doc.getRoot().setDefaultScene(scene);
  doc.getRoot().setExtras({ status: "candidate-awaiting-private-publication", sourceStem: candidate.stem,
    targetHeightM: candidate.targetHeightM, uniformSourceScale: geometry.scale,
    sourceRoot: geometry.root, sourceUnitsNotUsedAsWorldMeters: true, normalTexture: "pending-review-omitted" });
  const bytes = await io.writeBinary(doc), copy = await io.readBinary(bytes);
  const primitives = copy.getRoot().listMeshes()[0]?.listPrimitives() ?? [], restored = copy.getRoot().listMaterials()[0];
  assert.equal(copy.getRoot().listMeshes().length, 1); assert.equal(primitives.length, geometry.primitives.length);
  assert.equal(copy.getRoot().listTextures().length, 1); assert.equal(hash(copy.getRoot().listTextures()[0].getImage()), texture.receipt.sha256);
  assert.equal(restored.getAlphaMode(), "MASK"); assert.equal(restored.getAlphaCutoff(), .5);
  assert.equal(restored.getDoubleSided(), true); assert.equal(restored.getMetallicFactor(), 0); assert.equal(restored.getRoughnessFactor(), .8);
  assert.equal(restored.getNormalTexture(), null); assert.equal(restored.getBaseColorTextureInfo().getWrapS(), 10497);
  assert.equal(restored.getBaseColorTextureInfo().getWrapT(), 10497);
  for (const [i, primitive] of primitives.entries()) {
    for (const [name, expected] of [["POSITION", geometry.primitives[i].position], ["NORMAL", geometry.primitives[i].normal], ["TEXCOORD_0", geometry.primitives[i].uv]])
      assert.deepEqual(primitive.getAttribute(name).getArray(), expected, candidate.stem + ": round-trip " + name);
    assert.deepEqual(primitive.getIndices().getArray(), geometry.primitives[i].indices);
  }
  assert.equal(Buffer.from(bytes).toString("ascii", 0, 4), "glTF"); assert.equal(Buffer.from(bytes).readUInt32LE(8), bytes.length);
  return bytes;
}

async function writeCandidate(file, bytes) {
  try {
    const existing = await fs.readFile(file);
    if (hash(existing) !== hash(bytes)) throw Error("Different candidate already exists; choose a fresh private output directory: " + path.basename(file));
    return;
  } catch (error) { if (error.code !== "ENOENT") throw error; }
  const handle = await fs.open(file, "wx", 0o600);
  try { await handle.writeFile(bytes); } finally { await handle.close(); }
  assert.equal(hash(await fs.readFile(file)), hash(bytes), "Candidate disk readback failed");
}

export async function prepareSwampForest(source, output) {
  const sourceRoot = await fs.realpath(source), destination = path.resolve(output);
  if (within(repo, destination) || within(sourceRoot, destination)) throw Error("Candidate output must be outside Git and outside the original source tree");
  await fs.mkdir(destination, { recursive: true, mode: 0o700 });
  const outputRoot = await fs.realpath(destination);
  if (within(repo, outputRoot) || within(sourceRoot, outputRoot)) throw Error("Candidate output symlink points into Git or the original source tree");
  let Document, NodeIO, sharp;
  try { ({ Document, NodeIO } = require("@gltf-transform/core")); sharp = require("sharp"); }
  catch { throw Error("Install the repository's existing frontend tools with npm ci --prefix frontend"); }
  const io = new NodeIO(), exports = [], assets = [];
  for (const candidate of SWAMP_FOREST_TRIAL) {
    const obj = await readPrivateSource(sourceRoot, candidate.stem + ".obj", 32 * 1024 * 1024);
    const mesh = parseSwampObj(obj.bytes.toString("utf8"), candidate.stem + ".obj");
    const geometry = normalizeSwampObj(mesh, candidate.targetHeightM);
    const prefix = "Textures/" + candidate.stem + "_Textures/";
    const diffuse = await readPrivateSource(sourceRoot, prefix + "diffuse.png"), normal = await readPrivateSource(sourceRoot, prefix + "normal_specular.png");
    const translucency = await readPrivateSource(sourceRoot, prefix + "translucency_gloss.png");
    const texture = await diffuseTexture(sharp, diffuse.bytes), normalStats = await sharp(normal.bytes).stats();
    const normalMetadata = await sharp(normal.bytes).metadata();
    if (normalMetadata.format !== "png" || normalMetadata.channels !== 4 || normalStats.channels[2].max !== 0)
      throw Error(candidate.stem + ": expected the observed packed RGBA normal source with zero blue");
    const glb = await writeVerifiedGlb(Document, io, candidate, geometry, texture), file = candidate.stem + ".glb";
    exports.push({ file, bytes: glb });
    const missingMtl = [];
    for (const library of mesh.libraries) {
      try { await readPrivateSource(sourceRoot, library); }
      catch (error) { if (error.code !== "ENOENT") throw error; missingMtl.push(library); }
    }
    assets.push({ id: "swamp-forest-" + candidate.stem, sourceStem: candidate.stem, file,
      status: "candidate-awaiting-private-publication", proposedUrl: "/models/foliage/swamp-forest/" + file,
      sha256: hash(glb), size: glb.length, habitatCandidate: candidate.habitat, triangleCount: mesh.triangles,
      primitiveCount: geometry.primitives.length, vertexCount: geometry.primitives.reduce((sum, primitive) => sum + primitive.position.length / 3, 0),
      sourceFiles: [obj.receipt, diffuse.receipt, normal.receipt, translucency.receipt],
      sourceUnitComments: mesh.comments, sourceUnitsUsedAsMeters: false, sourceBounds: geometry.sourceBounds,
      sourceRoot: geometry.root, rootMethod: geometry.rootMethod, uniformSourceScale: geometry.scale,
      targetHeightM: candidate.targetHeightM, bounds: geometry.bounds,
      material: { mapping: prefix + "diffuse.png", missingMtl, sourceMaterialNames: [...mesh.groups.keys()],
        alphaMode: "MASK", alphaCutoff: .5, doubleSided: true, roughness: .8, metallic: 0, uvWrap: "REPEAT",
        sourceUvValuesPreserved: true, maxUvFloat32Error: geometry.maxUvFloat32Error },
      diffuse: texture.receipt,
      normalTexture: { status: "pending-tangent-space-validation-omitted", source: normal.receipt.file,
        observedPacking: "R=specular, G=normal Y, B=zero, A=normal X; green-axis/tangent convention unverified",
        channelMin: normalStats.channels.map(channel => channel.min), channelMax: normalStats.channels.map(channel => channel.max) },
      pending: ["Visual review of target scale, root and restored material", "Packed normal tangent-space/green-axis validation",
        "Authored foliage wind and lower detail levels", "Private source transfer and full remote hash readback", "Reviewed catalog and sector-readiness integration"],
    });
  }
  const manifest = { format: "avensky-pending-private-palette", version: 1, collection: "Swamp Forest trial",
    status: "prepared-candidates-awaiting-private-publication", active: false,
    provenance: "Owner-provided OBJ_+MaterialsTextures; original source and exports stay private",
    coordinates: { units: "meters", upAxis: "y", transform: "XYZ orientation preserved; measured root subtraction and uniform target-height scaling" },
    toolchain: { node: process.version, sharp: sharp.versions.sharp, gltfTransform: JSON.parse(await fs.readFile(path.join(repo, "frontend/node_modules/@gltf-transform/core/package.json"), "utf8")).version },
    totalBytes: assets.reduce((sum, asset) => sum + asset.size, 0), totalTriangles: assets.reduce((sum, asset) => sum + asset.triangleCount, 0), assets };
  const upload = assets.map(asset => ({ url: asset.proposedUrl, sha256: asset.sha256, size: asset.size, status: asset.status }));
  for (const exported of exports) await writeCandidate(path.join(outputRoot, exported.file), exported.bytes);
  await writeCandidate(path.join(outputRoot, "pending-swamp-forest-palette.json"), Buffer.from(JSON.stringify(manifest, null, 2) + "\n"));
  await writeCandidate(path.join(outputRoot, "pending-swamp-forest-upload.json"), Buffer.from(JSON.stringify(upload, null, 2) + "\n"));
  return manifest;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    const args = process.argv.slice(2), options = {};
    if (args.includes("--help")) {
      console.log("Usage: node scripts/assets/swamp_forest_prepare.mjs --source /private/OBJ_+MaterialsTextures --output /private/swamp-trials");
    } else {
      for (let i = 0; i < args.length; i += 2) {
        if (!["--source", "--output"].includes(args[i]) || !args[i + 1] || args[i + 1].startsWith("--") || options[args[i]]) throw Error("Expected one --source and one --output path");
        options[args[i]] = args[i + 1];
      }
      if (!options["--source"] || !options["--output"]) throw Error("Both --source and --output are required; see --help");
      const manifest = await prepareSwampForest(options["--source"], options["--output"]);
      console.log(JSON.stringify({ status: manifest.status, candidates: manifest.assets.length, totalBytes: manifest.totalBytes,
        totalTriangles: manifest.totalTriangles, files: manifest.assets.map(({ file, size, sha256, targetHeightM }) => ({ file, size, sha256, targetHeightM })) }, null, 2));
    }
  } catch (error) { console.error(error instanceof Error ? error.message : String(error)); process.exitCode = 1; }
}

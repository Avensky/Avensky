#!/usr/bin/env node
/**
 * Independently check sealed interior collision candidates with Rapier WASM.
 *
 * This verifies generated enclosing cuboids, not source-model fidelity, physical
 * scale, usable negative space, native-server acceptance, or runtime activation.
 * Nothing in the catalog is modified. Receipts must remain outside Git.
 *
 * node scripts/assets/check_interior_colliders.mjs --catalogdir /private/catalog \
 *   --manifest-sha256 <independently-pinned-sha256> --receipt /private/cooking.json
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const requireFrontend = createRequire(new URL("../../frontend/package.json", import.meta.url));
const REVISION = "interior-collider-wasm-check-v1";
const GENERATOR = "interior-catalog-v1";
const SHA256 = /^[0-9a-f]{64}$/;
const LIMIT = 128 * 1024 * 1024;
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
export const PLACEMENTS = [
  { id: "identity", scale: [1, 1, 1], yaw: 0, position: [0, 0, 0] },
  { id: "nonuniform-scale-yaw-translation", scale: [1.25, .75, 1.5], yaw: .63, position: [17.25, 4.5, -23] },
];

export class ColliderCheckError extends Error {}
function need(condition, message) { if (!condition) throw new ColliderCheckError(message); }
export function digest(bytes) { return createHash("sha256").update(bytes).digest("hex"); }
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") return Object.fromEntries(Object.keys(value).sort().map(k => [k, canonical(value[k])]));
  return value;
}
export function encoded(value) { return Buffer.from(JSON.stringify(canonical(value), null, 2) + "\n"); }
function object(value) { return value !== null && typeof value === "object" && !Array.isArray(value); }
function vector(value, n, label) {
  need(Array.isArray(value) && value.length === n && value.every(Number.isFinite), `Invalid ${label}`);
  return value;
}
function integer(value, label, min = 0) { need(Number.isSafeInteger(value) && value >= min, `Invalid ${label}`); return value; }
function parseJson(bytes, label) {
  try { return JSON.parse(bytes.toString("utf8")); } catch { throw new ColliderCheckError(`Invalid ${label} JSON`); }
}
function within(parent, child) { const relative = path.relative(parent, child); return relative === "" || (!relative.startsWith(".." + path.sep) && relative !== ".." && !path.isAbsolute(relative)); }
function payloadPath(root, relative) {
  need(typeof relative === "string" && relative.length > 0 && !relative.includes("\\") && !relative.includes("\0")
    && !path.posix.isAbsolute(relative) && path.posix.normalize(relative) === relative
    && relative.split("/").every(part => part !== "." && part !== ".." && part !== ""), "Unsafe payload path");
  const target = path.join(root, relative);
  need(within(root, target), "Payload escaped catalog directory");
  let current = root;
  for (const part of relative.split("/")) {
    current = path.join(current, part);
    need(!fs.lstatSync(current).isSymbolicLink(), "Symlink payload is not allowed");
  }
  need(fs.lstatSync(target).isFile() && within(root, fs.realpathSync(target)), "Payload is not a contained regular file");
  return target;
}

/** Verify every sealed payload before returning any candidates for cooking. */
export function loadSealedCatalog(catalogDir, manifestSha256) {
  need(SHA256.test(manifestSha256 ?? ""), "An independently pinned manifest SHA256 is required");
  const root = fs.realpathSync(catalogDir);
  const manifestBytes = fs.readFileSync(payloadPath(root, "manifest.json"));
  need(digest(manifestBytes) === manifestSha256, "Manifest SHA256 mismatch");
  const manifest = parseJson(manifestBytes, "manifest");
  need(manifest.schema_version === 1 && manifest.generator === GENERATOR && SHA256.test(manifest.census_sha256 ?? ""), "Unsupported manifest identity");
  need(Array.isArray(manifest.files) && manifest.files.length >= 3 && manifest.files.length <= 10000, "Invalid manifest files");
  const payloads = new Map(), entries = new Map();
  let totalBytes = 0;
  for (const entry of manifest.files) {
    need(object(entry) && !entries.has(entry.path), "Duplicate or malformed manifest entry");
    integer(entry.bytes, "payload byte count", 1);
    need(entry.bytes <= LIMIT && SHA256.test(entry.sha256 ?? ""), "Invalid payload digest or size");
    const filename = payloadPath(root, entry.path);
    need(fs.statSync(filename).size === entry.bytes, `Payload size mismatch: ${entry.path}`);
    totalBytes += entry.bytes;
    need(totalBytes <= 4 * LIMIT, "Catalog exceeds verification size limit");
    const bytes = fs.readFileSync(filename);
    need(bytes.length === entry.bytes && digest(bytes) === entry.sha256, `Payload SHA256 mismatch: ${entry.path}`);
    entries.set(entry.path, entry); payloads.set(entry.path, bytes);
  }
  need(payloads.has("catalog.json") && payloads.has("coverage.json"), "Catalog or coverage payload missing");
  const catalog = parseJson(payloads.get("catalog.json"), "catalog");
  const coverage = parseJson(payloads.get("coverage.json"), "coverage");
  need(catalog.schema_version === 1 && catalog.generator === GENERATOR && catalog.census_sha256 === manifest.census_sha256, "Catalog identity mismatch");
  need(encoded(catalog.coverage).equals(encoded(coverage)) && encoded(manifest.coverage).equals(encoded(coverage)), "Coverage bindings disagree");
  need(Array.isArray(catalog.records) && catalog.records.length === coverage.catalog_records, "Catalog record count mismatch");
  const ids = new Set(), paths = new Set(), candidates = [];
  for (const record of catalog.records) {
    need(object(record) && typeof record.id === "string" && record.id && !ids.has(record.id), "Duplicate or malformed catalog identity");
    ids.add(record.id);
    need(record.runtime_ready === false, "This checker accepts pending candidate catalogs only");
    if (!record.collision_candidate) continue;
    const candidate = record.collision_candidate;
    const entry = entries.get(candidate.path);
    need(record.kind === "standalone_donor" && candidate.kind === "enclosing_cuboid_candidate", "Unsupported collision candidate kind");
    need(typeof record.logical_alias === "string" && record.logical_alias, "Candidate lacks logical alias");
    need(SHA256.test(record.revision_sha256 ?? "") && record.source_sha256 === record.revision_sha256
      && candidate.source_revision_sha256 === record.revision_sha256, "Collision source revision mismatch");
    need(/^colliders\/[0-9a-f]{64}\.glb$/.test(candidate.path ?? "") && !paths.has(candidate.path), "Invalid or duplicate collider path");
    need(entry && entry.sha256 === candidate.sha256 && entry.bytes === candidate.bytes, "Candidate is not bound to sealed payload");
    need(candidate.coordinate_space === "glb_scene_root_y_up" && candidate.attachment_policy === "outer placement root; do not reapply mesh-node transform", "Unsupported collision coordinate policy");
    need(candidate.generated === true && candidate.cooked === false && candidate.shape_approved === false
      && candidate.runtime_installed === false && candidate.simulation_enabled === false, "Candidate stage is not pending");
    need(typeof candidate.open_space_blocker === "boolean", "Candidate lacks opening-review state");
    need(Array.isArray(record.promotion_blockers) && record.promotion_blockers.length > 0, "Candidate lacks promotion blockers");
    paths.add(candidate.path); candidates.push(record);
  }
  need(candidates.length === coverage.collider_artifacts_generated && paths.size + 2 === payloads.size, "Collider coverage mismatch");
  need([...payloads.keys()].every(name => paths.has(name) || name === "catalog.json" || name === "coverage.json"), "Unexpected sealed payload");
  need(candidates.filter(r => r.collision_candidate.open_space_blocker).length === coverage.open_space_collision_blockers, "Opening blocker count mismatch");
  return { root, manifest, manifestSha256, catalog, coverage, entries, payloads, candidates, totalBytes };
}

function multiply(a, b) {
  const out = new Array(16).fill(0);
  for (let column = 0; column < 4; column++) for (let row = 0; row < 4; row++) for (let k = 0; k < 4; k++) out[column * 4 + row] += a[k * 4 + row] * b[column * 4 + k];
  return out;
}
function transform(matrix, p) { return [0, 1, 2].map(i => matrix[i] * p[0] + matrix[4 + i] * p[1] + matrix[8 + i] * p[2] + matrix[12 + i]); }
function nodeMatrix(node) {
  let m;
  if (node.matrix !== undefined) {
    need(node.translation === undefined && node.rotation === undefined && node.scale === undefined, "Node mixes matrix and TRS");
    m = vector(node.matrix, 16, "node matrix");
  } else {
    const t = vector(node.translation ?? [0, 0, 0], 3, "node translation");
    const s = vector(node.scale ?? [1, 1, 1], 3, "node scale");
    const [x, y, z, w] = vector(node.rotation ?? [0, 0, 0, 1], 4, "node quaternion");
    need(Math.abs(x * x + y * y + z * z + w * w - 1) <= 1e-5, "Node quaternion is not normalized");
    m = [(1 - 2 * y * y - 2 * z * z) * s[0], (2 * x * y + 2 * z * w) * s[0], (2 * x * z - 2 * y * w) * s[0], 0,
      (2 * x * y - 2 * z * w) * s[1], (1 - 2 * x * x - 2 * z * z) * s[1], (2 * y * z + 2 * x * w) * s[1], 0,
      (2 * x * z + 2 * y * w) * s[2], (2 * y * z - 2 * x * w) * s[2], (1 - 2 * x * x - 2 * y * y) * s[2], 0, ...t, 1];
  }
  need(m[3] === 0 && m[7] === 0 && m[11] === 0 && m[15] === 1, "Non-affine node matrix");
  const det = m[0] * (m[5] * m[10] - m[9] * m[6]) - m[4] * (m[1] * m[10] - m[9] * m[2]) + m[8] * (m[1] * m[6] - m[5] * m[2]);
  need(det > 1e-12, "Reflected or singular node transforms require separate review");
  return m;
}
const subtract = (a, b) => a.map((v, i) => v - b[i]);
const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function bounds(vertices) { return { min: [0, 1, 2].map(a => Math.min(...vertices.map(v => v[a]))), max: [0, 1, 2].map(a => Math.max(...vertices.map(v => v[a]))) }; }
function tolerance(vertices) { return Math.max(2e-5, ...vertices.flat().map(v => Math.abs(v) * 2e-6), ...subtract(bounds(vertices).max, bounds(vertices).min).map(v => v * 2e-5)); }

/** Decode the actual embedded GLB geometry and apply its complete scene hierarchy. */
export function decodeColliderGlb(bytes, expectedGeometry) {
  need(Buffer.isBuffer(bytes) && bytes.length >= 28 && bytes.length <= LIMIT, "Invalid GLB length");
  need(bytes.toString("ascii", 0, 4) === "glTF" && bytes.readUInt32LE(4) === 2 && bytes.readUInt32LE(8) === bytes.length, "Invalid GLB header or length");
  const chunks = [];
  for (let offset = 12; offset < bytes.length;) {
    need(offset + 8 <= bytes.length, "Truncated GLB chunk header");
    const length = bytes.readUInt32LE(offset), type = bytes.readUInt32LE(offset + 4);
    need(length % 4 === 0 && offset + 8 + length <= bytes.length, "Invalid GLB chunk bounds");
    chunks.push({ type, bytes: bytes.subarray(offset + 8, offset + 8 + length) }); offset += 8 + length;
  }
  need(chunks.length === 2 && chunks[0].type === 0x4e4f534a && chunks[1].type === 0x004e4942, "Expected one JSON and one embedded BIN chunk");
  const doc = parseJson(chunks[0].bytes, "GLB");
  need(doc.asset?.version === "2.0" && !doc.extensionsRequired?.length && !doc.extensionsUsed?.length
    && !doc.animations?.length && !doc.skins?.length, "Unsupported GLB extension or deformation");
  need(Array.isArray(doc.buffers) && doc.buffers.length === 1 && !doc.buffers[0].uri, "External or multiple GLB buffers are unsupported");
  const bufferLength = integer(doc.buffers[0].byteLength, "GLB buffer length", 1);
  const bin = chunks[1].bytes;
  need(bufferLength <= bin.length && bin.length - bufferLength <= 3, "GLB buffer length mismatch");
  need(Array.isArray(doc.accessors) && Array.isArray(doc.bufferViews) && Array.isArray(doc.meshes) && Array.isArray(doc.nodes) && Array.isArray(doc.scenes), "Incomplete GLB scene");
  function accessor(index, kind) {
    integer(index, "accessor index");
    const a = doc.accessors[index];
    need(object(a) && !a.sparse && !a.normalized && !a.extensions, "Unsupported accessor");
    const count = integer(a.count, "accessor count", 1);
    need(count <= 100000, "Accessor is too large for candidate verification");
    const components = kind === "position" ? 3 : 1;
    need(a.type === (components === 3 ? "VEC3" : "SCALAR") && (components === 3 ? a.componentType === 5126 : [5121, 5123, 5125].includes(a.componentType)), "Unsupported accessor type");
    integer(a.bufferView, "buffer view index");
    const view = doc.bufferViews[a.bufferView];
    need(object(view) && view.buffer === 0 && !view.extensions, "Invalid buffer view");
    const viewStart = integer(view.byteOffset ?? 0, "buffer view offset");
    const viewLength = integer(view.byteLength, "buffer view length", 1);
    const start = integer(a.byteOffset ?? 0, "accessor offset");
    const width = { 5121: 1, 5123: 2, 5125: 4, 5126: 4 }[a.componentType];
    const stride = integer(view.byteStride ?? components * width, "accessor stride", components * width);
    need(stride % width === 0 && stride <= 252 && (viewStart + start) % width === 0, "Misaligned accessor");
    need(viewStart + viewLength <= bufferLength && start + (count - 1) * stride + components * width <= viewLength, "Accessor exceeds buffer bounds");
    const read = { 5121: "readUInt8", 5123: "readUInt16LE", 5125: "readUInt32LE", 5126: "readFloatLE" }[a.componentType];
    const values = Array.from({ length: count }, (_, i) => Array.from({ length: components }, (_, component) => bin[read](viewStart + start + i * stride + component * width)));
    need(values.flat().every(Number.isFinite), "Non-finite GLB coordinates");
    return components === 1 ? values.map(v => v[0]) : values;
  }
  const scene = doc.scenes[integer(doc.scene ?? 0, "scene index")];
  need(object(scene) && Array.isArray(scene.nodes) && scene.nodes.length > 0, "Missing active scene roots");
  const visited = new Set(), usedMeshes = new Set(), vertices = [], triangles = [];
  function visit(index, parent, depth) {
    integer(index, "node index");
    need(depth <= 64 && !visited.has(index), "Cyclic or multiply-parented scene");
    const node = doc.nodes[index];
    need(object(node) && node.skin === undefined && node.weights === undefined && !node.extensions, "Unsupported scene node");
    visited.add(index);
    const matrix = multiply(parent, nodeMatrix(node));
    if (node.mesh !== undefined) {
      integer(node.mesh, "mesh index");
      const mesh = doc.meshes[node.mesh];
      need(object(mesh) && Array.isArray(mesh.primitives) && mesh.primitives.length > 0 && !mesh.weights, "Invalid mesh");
      usedMeshes.add(node.mesh);
      for (const primitive of mesh.primitives) {
        need((primitive.mode ?? 4) === 4 && !primitive.targets && !primitive.extensions, "Only uncompressed indexed triangles are supported");
        const positions = accessor(primitive.attributes?.POSITION, "position");
        const indices = accessor(primitive.indices, "index");
        need(indices.length % 3 === 0 && indices.every(i => i < positions.length), "Invalid triangle index");
        const base = vertices.length;
        vertices.push(...positions.map(p => transform(matrix, p)));
        for (let i = 0; i < indices.length; i += 3) triangles.push(indices.slice(i, i + 3).map(j => j + base));
      }
    }
    need(node.children === undefined || Array.isArray(node.children), "Malformed node children");
    for (const child of node.children ?? []) visit(child, matrix, depth + 1);
  }
  for (const root of scene.nodes) visit(root, IDENTITY, 0);
  need(visited.size === doc.nodes.length && usedMeshes.size === doc.meshes.length, "Unreferenced collider scene geometry");
  need(vertices.length === 8 && triangles.length === 12, "Enclosing cuboid candidates require 8 vertices and 12 triangles");
  need(vertices.flat().every(Number.isFinite), "Invalid transformed positions");
  const actual = bounds(vertices);
  need(actual.min.every((v, i) => v < actual.max[i]), "Degenerate collider bounds");
  const center = [0, 1, 2].map(a => vertices.reduce((sum, v) => sum + v[a], 0) / vertices.length);
  const edges = new Map();
  for (const triangle of triangles) {
    const [a, b, c] = triangle.map(i => vertices[i]);
    const normal = cross(subtract(b, a), subtract(c, a));
    need(dot(normal, normal) > 1e-20, "Degenerate collider triangle");
    const middle = a.map((v, i) => (v + b[i] + c[i]) / 3);
    need(dot(normal, subtract(middle, center)) > 0, "Collider winding is not outward");
    for (let i = 0; i < 3; i++) {
      const u = triangle[i], v = triangle[(i + 1) % 3], key = [Math.min(u, v), Math.max(u, v)].join(":");
      const state = edges.get(key) ?? { count: 0, winding: 0 };
      state.count++; state.winding += u < v ? 1 : -1; edges.set(key, state);
    }
  }
  need([...edges.values()].every(edge => edge.count === 2 && edge.winding === 0), "Collider topology is not a closed oriented surface");
  need(object(expectedGeometry) && expectedGeometry.vertices === vertices.length && expectedGeometry.triangles === triangles.length, "Recorded geometry counts mismatch");
  vector(expectedGeometry.min, 3, "recorded minimum"); vector(expectedGeometry.max, 3, "recorded maximum");
  const epsilon = tolerance(vertices);
  need(actual.min.every((v, a) => Math.abs(v - expectedGeometry.min[a]) <= epsilon)
    && actual.max.every((v, a) => Math.abs(v - expectedGeometry.max[a]) <= epsilon), "Recorded bounds disagree with transformed GLB geometry");
  return { vertices, triangles, bounds: actual, nodes: visited.size, topology: "closed-outward-oriented" };
}

/** Independent double-precision triangle ray reference; no physics-engine calls. */
export function referenceRay(vertices, triangles, origin, direction, maxToi) {
  let nearest = null;
  for (const triangle of triangles) {
    const [a, b, c] = triangle.map(i => vertices[i]);
    const e1 = subtract(b, a), e2 = subtract(c, a), p = cross(direction, e2), determinant = dot(e1, p);
    if (Math.abs(determinant) < 1e-12) continue;
    const delta = subtract(origin, a), u = dot(delta, p) / determinant;
    if (u < -1e-9 || u > 1 + 1e-9) continue;
    const q = cross(delta, e1), v = dot(direction, q) / determinant;
    if (v < -1e-9 || u + v > 1 + 1e-9) continue;
    const toi = dot(e2, q) / determinant;
    if (toi < 0 || toi > maxToi || (nearest && toi >= nearest.toi)) continue;
    const n = cross(e1, e2), length = Math.sqrt(dot(n, n));
    nearest = { toi, normal: n.map(x => x / length) };
  }
  return nearest;
}
function place(p, placement) {
  const [x, y, z] = p.map((v, i) => v * placement.scale[i]), c = Math.cos(placement.yaw), s = Math.sin(placement.yaw);
  return [x * c + z * s + placement.position[0], y + placement.position[1], -x * s + z * c + placement.position[2]];
}
function probesFor(vertices) {
  const box = bounds(vertices), center = box.min.map((v, a) => (v + box.max[a]) / 2);
  const margin = Math.max(1, ...subtract(box.max, box.min));
  const probes = [];
  for (let axis = 0; axis < 3; axis++) for (const sign of [-1, 1]) {
    const origin = [...center], direction = [0, 0, 0];
    origin[axis] = (sign < 0 ? box.min[axis] : box.max[axis]) + sign * margin;
    direction[axis] = -sign;
    probes.push({ label: axis === 1 ? (sign < 0 ? "floor-from-below" : "top-from-above") : `side-${"xz"[axis === 0 ? 0 : 1]}-${sign < 0 ? "negative" : "positive"}`, origin, direction, maxToi: margin * 4, expectedHit: true });
  }
  probes.push({ label: "outside-side-miss", origin: [box.min[0] - margin, box.max[1] + margin, center[2]], direction: [1, 0, 0], maxToi: margin * 4, expectedHit: false });
  probes.push({ label: "outside-floor-miss", origin: [box.max[0] + margin, box.max[1] + margin, center[2]], direction: [0, -1, 0], maxToi: margin * 4, expectedHit: false });
  return probes;
}
export function assertRayAgreement(expected, actual, epsilon, label) {
  need(Boolean(expected) === Boolean(actual), `${label}: ray hit/miss mismatch`);
  if (!expected) return { toi_error: 0, normal_dot: null };
  const normal = Array.isArray(actual.normal) ? actual.normal : [actual.normal.x, actual.normal.y, actual.normal.z];
  const error = Math.abs(expected.toi - actual.toi), similarity = dot(expected.normal, normal);
  need(Number.isFinite(error) && error <= epsilon, `${label}: ray contact distance mismatch`);
  need(Number.isFinite(similarity) && similarity >= .995, `${label}: ray contact normal mismatch`);
  return { toi_error: error, normal_dot: similarity };
}
let enginePromise;
async function engine() {
  if (!enginePromise) enginePromise = (async () => {
    const RAPIER = requireFrontend("@dimforge/rapier3d-compat");
    await RAPIER.init();
    const entry = requireFrontend.resolve("@dimforge/rapier3d-compat");
    return { RAPIER, identity: { package: "@dimforge/rapier3d-compat", version: requireFrontend("@dimforge/rapier3d-compat/package.json").version,
      loaded_entry_sha256: digest(fs.readFileSync(entry)), backend: "WebAssembly", node_version: process.version } };
  })();
  return enginePromise;
}

export async function cookAndProbe(geometry) {
  const { RAPIER } = await engine(), results = [];
  const xyz = v => ({ x: v[0], y: v[1], z: v[2] });
  for (const placement of PLACEMENTS) {
    const scaled = geometry.vertices.map(p => p.map((v, i) => Math.fround(v * placement.scale[i])));
    const indices = Uint32Array.from(geometry.triangles.flat());
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    try {
      const rotation = { x: 0, y: Math.sin(placement.yaw / 2), z: 0, w: Math.cos(placement.yaw / 2) };
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(...placement.position).setRotation(rotation));
      const collider = world.createCollider(RAPIER.ColliderDesc.trimesh(Float32Array.from(scaled.flat()), indices), body);
      need(collider && collider.shapeType() === RAPIER.ShapeType.TriMesh, "Rapier did not create a triangle collider");
      need(collider.vertices().length === scaled.length * 3 && collider.indices()?.length === indices.length, "Cooked geometry count mismatch");
      world.step();
      const placed = geometry.vertices.map(v => place(v, placement));
      const epsilon = tolerance(placed), probes = [];
      for (const probe of probesFor(placed)) {
        const expected = referenceRay(placed, geometry.triangles, probe.origin, probe.direction, probe.maxToi);
        need(Boolean(expected) === probe.expectedHit, `${probe.label}: independent reference is inconsistent with enclosing geometry`);
        const hit = world.castRayAndGetNormal(new RAPIER.Ray(xyz(probe.origin), xyz(probe.direction)), probe.maxToi, true);
        const agreement = assertRayAgreement(expected, hit, epsilon, `${placement.id}/${probe.label}`);
        probes.push({ label: probe.label, expected_hit: probe.expectedHit, passed: true, expected_toi: expected?.toi ?? null, actual_toi: hit?.toi ?? null, ...agreement });
      }
      results.push({ ...placement, source_unit_tolerance: epsilon, transformed_bounds: bounds(placed), probes, passed: true });
    } finally { world.free(); }
  }
  return results;
}

function resolvedDestination(filename) {
  const absolute = path.resolve(filename);
  let existing = path.dirname(absolute), tail = [path.basename(absolute)];
  while (!fs.existsSync(existing)) { tail.unshift(path.basename(existing)); existing = path.dirname(existing); }
  return path.join(fs.realpathSync(existing), ...tail);
}
export function receiptDestination(filename, catalogRoot) {
  need(typeof filename === "string" && filename.length > 0, "A private receipt destination is required");
  const destination = resolvedDestination(filename);
  need(!within(catalogRoot, destination), "Receipt must be outside the sealed catalog");
  for (let dir = path.dirname(destination);; dir = path.dirname(dir)) {
    need(!fs.existsSync(path.join(dir, ".git")), "Receipt must be outside a Git checkout");
    if (path.dirname(dir) === dir) break;
  }
  if (fs.existsSync(destination)) need(fs.lstatSync(destination).isFile() && !fs.lstatSync(destination).isSymbolicLink(), "Receipt must be a regular file");
  return destination;
}

export async function checkCatalog({ catalogDir, manifestSha256, receipt }) {
  const sealed = loadSealedCatalog(catalogDir, manifestSha256);
  const destination = receiptDestination(receipt, sealed.root);
  // Decode the entire batch before the first physics allocation.
  const decoded = sealed.candidates.map(record => ({ record, geometry: decodeColliderGlb(sealed.payloads.get(record.collision_candidate.path), record.collision_candidate.geometry) }));
  const records = [];
  for (const { record, geometry } of decoded) {
    records.push({ id: record.id, logical_alias: record.logical_alias, source_revision_sha256: record.revision_sha256,
      collider_sha256: record.collision_candidate.sha256, collider_bytes: record.collision_candidate.bytes,
      coordinate_space: record.collision_candidate.coordinate_space, attachment_policy: record.collision_candidate.attachment_policy,
      geometry: { vertices: geometry.vertices.length, triangles: geometry.triangles.length, bounds: geometry.bounds, topology: geometry.topology },
      wasm_trimesh_cooked: true, placement_probes: await cookAndProbe(geometry),
      open_space_blocker: record.collision_candidate.open_space_blocker, shape_warning: record.collision_candidate.shape_warning,
      promotion_blockers: record.promotion_blockers, physical_scale_approved: false, shape_approved: false,
      negative_space_approved: false, native_server_verified: false, runtime_installed: false, runtime_ready: false });
  }
  const { identity } = await engine();
  const report = { schema_version: 1, checker: REVISION, checker_sha256: digest(fs.readFileSync(fileURLToPath(import.meta.url))),
    evidence_kind: "independent-wasm-cooking-and-mathematical-boundary-probes", engine: identity,
    inputs: { manifest_sha256: manifestSha256, census_sha256: sealed.manifest.census_sha256,
      catalog_sha256: sealed.entries.get("catalog.json").sha256, verified_payloads: sealed.payloads.size, verified_payload_bytes: sealed.totalBytes },
    counts: { unique_candidates_wasm_cooked: records.length, temporary_trimesh_cooking_operations: records.length * PLACEMENTS.length,
      boundary_ray_checks: records.reduce((n, r) => n + r.placement_probes.reduce((k, p) => k + p.probes.length, 0), 0),
      native_server_cooked: 0, shape_approved: 0, physical_scale_approved: 0, runtime_installed: 0, runtime_ready: 0,
      open_space_blockers: records.filter(r => r.open_space_blocker).length },
    limits: ["The sealed catalog is unchanged. This is not a runtime activation or promotion receipt.",
      "Source scene and donor GLBs were not opened or rehashed. Source revision bindings come from the independently pinned catalog.",
      "Enclosing cuboid boundaries are tested in provisional source units, without physical-scale or semantic-shape approval.",
      "Boundary rays do not verify openings, hollow spaces, walkability, vehicle contacts, visual fit, or device performance.",
      "Rapier WebAssembly cooking is separate from authoritative Rust native cooking and app registration or reload evidence."],
    records };
  const bytes = encoded(report);
  if (fs.existsSync(destination)) need(fs.readFileSync(destination).equals(bytes), "Existing receipt differs; choose a new immutable receipt path");
  else { fs.mkdirSync(path.dirname(destination), { recursive: true }); fs.writeFileSync(destination, bytes, { flag: "wx", mode: 0o600 }); }
  return { report, receiptSha256: digest(bytes) };
}

async function main() {
  const args = process.argv.slice(2), options = {};
  const keys = { "--catalogdir": "catalogDir", "--catalog-dir": "catalogDir", "--manifest-sha256": "manifestSha256", "--receipt": "receipt" };
  for (let i = 0; i < args.length; i += 2) {
    const key = keys[args[i]];
    need(key && args[i + 1] && !args[i + 1].startsWith("--") && options[key] === undefined, "Usage: --catalogdir DIR --manifest-sha256 SHA256 --receipt FILE");
    options[key] = args[i + 1];
  }
  need(options.catalogDir && options.manifestSha256 && options.receipt, "Usage: --catalogdir DIR --manifest-sha256 SHA256 --receipt FILE");
  const result = await checkCatalog(options);
  process.stdout.write(JSON.stringify({ receipt_sha256: result.receiptSha256, ...result.report.counts }) + "\n");
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch(error => { process.stderr.write(`${error.name}: ${error.message}\n`); process.exitCode = 1; });

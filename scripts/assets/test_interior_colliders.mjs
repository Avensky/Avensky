import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  assertRayAgreement, checkCatalog, cookAndProbe, decodeColliderGlb, digest,
  encoded, loadSealedCatalog, receiptDestination,
} from "./check_interior_colliders.mjs";

const temporary = fs.mkdtempSync(path.join(os.tmpdir(), "interior-collider-check-"));
after(() => fs.rmSync(temporary, { recursive: true, force: true }));
const POINTS = [[-1, 0, -2], [1, 0, -2], [1, 3, -2], [-1, 3, -2], [-1, 0, 2], [1, 0, 2], [1, 3, 2], [-1, 3, 2]];
const INDICES = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5, 0, 1, 5, 0, 5, 4, 3, 7, 6, 3, 6, 2];
const GEOMETRY = { min: [-1, 0, -2], max: [1, 3, 2], vertices: 8, triangles: 12 };

function fixture(mutate = () => {}) {
  const binary = Buffer.alloc(168);
  POINTS.flat().forEach((value, i) => binary.writeFloatLE(value, i * 4));
  INDICES.forEach((value, i) => binary.writeUInt16LE(value, 96 + i * 2));
  const doc = { asset: { version: "2.0" }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, mode: 4 }] }],
    buffers: [{ byteLength: binary.length }], bufferViews: [{ buffer: 0, byteLength: 96 }, { buffer: 0, byteOffset: 96, byteLength: 72 }],
    accessors: [{ bufferView: 0, componentType: 5126, type: "VEC3", count: 8 }, { bufferView: 1, componentType: 5123, type: "SCALAR", count: 36 }] };
  mutate(doc, binary);
  const json = Buffer.from(JSON.stringify(doc)), padded = Buffer.concat([json, Buffer.alloc((4 - json.length % 4) % 4, 32)]);
  const header = Buffer.alloc(20); header.write("glTF"); header.writeUInt32LE(2, 4);
  header.writeUInt32LE(28 + padded.length + binary.length, 8); header.writeUInt32LE(padded.length, 12); header.write("JSON", 16);
  const chunk = Buffer.alloc(8); chunk.writeUInt32LE(binary.length); chunk.write("BIN\0", 4);
  return Buffer.concat([header, padded, chunk, binary]);
}
function sealedFixture(name, alter = () => {}) {
  const root = path.join(temporary, name), catalogDir = path.join(root, "catalog"), receipt = path.join(root, "receipts", "cooking.json");
  fs.mkdirSync(path.join(catalogDir, "colliders"), { recursive: true });
  const sourceSha = digest(Buffer.from("synthetic source, not a licensed model")), colliderName = `colliders/${sourceSha}.glb`, colliderBytes = fixture();
  const candidate = { path: colliderName, sha256: digest(colliderBytes), bytes: colliderBytes.length,
    kind: "enclosing_cuboid_candidate", coordinate_space: "glb_scene_root_y_up",
    attachment_policy: "outer placement root; do not reapply mesh-node transform", source_revision_sha256: sourceSha,
    generated: true, cooked: false, shape_approved: false, runtime_installed: false, simulation_enabled: false,
    open_space_blocker: false, shape_warning: "Synthetic enclosing cuboid; shape approval remains pending.", geometry: GEOMETRY };
  const record = { id: `interior-donor:${sourceSha}`, logical_alias: "synthetic-fixture", kind: "standalone_donor",
    revision_sha256: sourceSha, source_sha256: sourceSha, runtime_ready: false, collision_candidate: candidate,
    promotion_blockers: ["scale_and_shape_review_pending"] };
  const coverage = { catalog_records: 1, collider_artifacts_generated: 1, collider_vertices: 8, collider_triangles: 12, open_space_collision_blockers: 0 };
  const censusSha = digest(Buffer.from("synthetic census"));
  const catalog = { schema_version: 1, generator: "interior-catalog-v1", census_sha256: censusSha, coverage, records: [record] };
  alter({ catalog, record, candidate, coverage });
  const files = { "catalog.json": encoded(catalog), "coverage.json": encoded(coverage), [colliderName]: colliderBytes };
  const manifest = { schema_version: 1, generator: "interior-catalog-v1", census_sha256: censusSha, coverage,
    files: Object.entries(files).map(([filename, bytes]) => ({ path: filename, bytes: bytes.length, sha256: digest(bytes) })) };
  for (const [filename, bytes] of Object.entries(files)) fs.writeFileSync(path.join(catalogDir, filename), bytes);
  const manifestBytes = encoded(manifest); fs.writeFileSync(path.join(catalogDir, "manifest.json"), manifestBytes);
  return { root, catalogDir, receipt, manifest, manifestSha256: digest(manifestBytes), colliderName, colliderBytes, files };
}

test("actual synthetic GLB triangles cook and agree with independent hits, misses, top/floor and transformed placement", async () => {
  const geometry = decodeColliderGlb(fixture(), GEOMETRY);
  assert.deepEqual(geometry.vertices, POINTS);
  assert.deepEqual(geometry.bounds, { min: GEOMETRY.min, max: GEOMETRY.max });
  const results = await cookAndProbe(geometry);
  assert.equal(results.length, 2);
  assert.ok(results.every(result => result.passed && result.probes.length === 8));
  assert.equal(results.flatMap(result => result.probes).filter(probe => probe.expected_hit).length, 12);
  assert.ok(results.every(result => result.probes.some(probe => probe.label === "floor-from-below") && result.probes.some(probe => probe.label === "top-from-above")));
  assert.notDeepEqual(results[0].transformed_bounds, results[1].transformed_bounds);
});

test("GLB root TRS, matrix and parent hierarchy transform the decoded geometry before cooking", async () => {
  const transformedBounds = { ...GEOMETRY, min: [3.5, 2, -5], max: [6.5, 3.5, -1] };
  const trs = fixture(doc => Object.assign(doc.nodes[0], { translation: [5, 2, -3], scale: [2, .5, .75], rotation: [0, Math.SQRT1_2, 0, Math.SQRT1_2] }));
  assert.throws(() => decodeColliderGlb(trs, GEOMETRY), /Recorded bounds/);
  const decoded = decodeColliderGlb(trs, transformedBounds);
  assert.ok(Math.abs(decoded.vertices[0][0] - 3.5) < 1e-10);
  assert.ok((await cookAndProbe(decoded)).every(result => result.passed));
  const matrix = fixture(doc => { doc.nodes[0].matrix = [0, 0, -2, 0, 0, .5, 0, 0, .75, 0, 0, 0, 5, 2, -3, 1]; });
  assert.deepEqual(decodeColliderGlb(matrix, transformedBounds).bounds, { min: transformedBounds.min, max: transformedBounds.max });
  const hierarchy = fixture(doc => { doc.nodes = [{ translation: [11, 0, 7], children: [1] }, { mesh: 0, translation: [5, 2, -3], scale: [2, .5, .75], rotation: [0, Math.SQRT1_2, 0, Math.SQRT1_2] }]; });
  const nested = decodeColliderGlb(hierarchy, { ...GEOMETRY, min: [14.5, 2, 2], max: [17.5, 3.5, 6] });
  assert.equal(nested.nodes, 2);
  assert.throws(() => decodeColliderGlb(fixture(doc => { doc.nodes[0].scale = [-1, 1, 1]; }), GEOMETRY), /Reflected or singular/);
});

test("corrupt GLB structure, accessor ranges, coordinates, indices and recorded bounds fail closed", () => {
  const badLength = fixture(); badLength.writeUInt32LE(badLength.length - 4, 8);
  assert.throws(() => decodeColliderGlb(badLength, GEOMETRY), /header or length/);
  assert.throws(() => decodeColliderGlb(fixture(doc => { doc.accessors[0].count = 9; }), GEOMETRY), /Accessor exceeds/);
  assert.throws(() => decodeColliderGlb(fixture((doc, binary) => { binary.writeFloatLE(NaN, 0); }), GEOMETRY), /Non-finite/);
  assert.throws(() => decodeColliderGlb(fixture((doc, binary) => { binary.writeUInt16LE(8, 96); }), GEOMETRY), /triangle index/);
  assert.throws(() => decodeColliderGlb(fixture(doc => { doc.buffers[0].uri = "private-source.bin"; }), GEOMETRY), /External/);
  assert.throws(() => decodeColliderGlb(fixture(), { ...GEOMETRY, max: [2, 3, 2] }), /Recorded bounds/);
});

test("inward winding, duplicated open faces and cyclic scene transforms cannot be cooked as valid candidates", () => {
  assert.throws(() => decodeColliderGlb(fixture((doc, binary) => { binary.writeUInt16LE(1, 98); binary.writeUInt16LE(2, 100); }), GEOMETRY), /winding is not outward/);
  assert.throws(() => decodeColliderGlb(fixture((doc, binary) => { [0, 2, 1].forEach((v, i) => binary.writeUInt16LE(v, 102 + i * 2)); }), GEOMETRY), /not a closed oriented surface/);
  assert.throws(() => decodeColliderGlb(fixture(doc => { doc.nodes[0].children = [0]; }), GEOMETRY), /Cyclic/);
});

test("ray assertions catch missing contacts, false positives, moved boundaries and reversed normals", () => {
  const hit = { toi: 2, normal: [0, 1, 0] };
  assert.throws(() => assertRayAgreement(hit, null, 1e-4, "probe"), /hit\/miss mismatch/);
  assert.throws(() => assertRayAgreement(null, hit, 1e-4, "probe"), /hit\/miss mismatch/);
  assert.throws(() => assertRayAgreement(hit, { ...hit, toi: 2.2 }, 1e-4, "probe"), /distance mismatch/);
  assert.throws(() => assertRayAgreement(hit, { ...hit, normal: [0, -1, 0] }, 1e-4, "probe"), /normal mismatch/);
  assert.equal(assertRayAgreement(hit, hit, 1e-4, "probe").normal_dot, 1);
});

test("sealed payload tampering, missing independent pin and stale source bindings fail before receipt creation", async () => {
  const input = sealedFixture("tampering");
  assert.throws(() => loadSealedCatalog(input.catalogDir), /independently pinned/);
  assert.throws(() => loadSealedCatalog(input.catalogDir, "0".repeat(64)), /Manifest SHA256/);
  const changed = Buffer.from(input.colliderBytes); changed[changed.length - 1] ^= 1;
  fs.writeFileSync(path.join(input.catalogDir, input.colliderName), changed);
  await assert.rejects(checkCatalog(input), /Payload SHA256 mismatch/);
  assert.equal(fs.existsSync(input.receipt), false);
  fs.appendFileSync(path.join(input.catalogDir, input.colliderName), "x");
  assert.throws(() => loadSealedCatalog(input.catalogDir, input.manifestSha256), /Payload size mismatch/);
  const stale = sealedFixture("stale-source", ({ candidate }) => { candidate.source_revision_sha256 = "1".repeat(64); });
  await assert.rejects(checkCatalog(stale), /source revision mismatch/);
  assert.equal(fs.existsSync(stale.receipt), false);
});

test("catalog traversal paths, duplicate manifest payloads and symlink payloads are rejected", () => {
  const traversal = sealedFixture("traversal");
  traversal.manifest.files[0].path = "../catalog.json";
  const traversalBytes = encoded(traversal.manifest); fs.writeFileSync(path.join(traversal.catalogDir, "manifest.json"), traversalBytes);
  assert.throws(() => loadSealedCatalog(traversal.catalogDir, digest(traversalBytes)), /Unsafe payload path/);
  const duplicate = sealedFixture("duplicate");
  duplicate.manifest.files.push(duplicate.manifest.files[0]);
  const duplicateBytes = encoded(duplicate.manifest); fs.writeFileSync(path.join(duplicate.catalogDir, "manifest.json"), duplicateBytes);
  assert.throws(() => loadSealedCatalog(duplicate.catalogDir, digest(duplicateBytes)), /Duplicate/);
  const symlink = sealedFixture("symlink"), original = path.join(symlink.catalogDir, symlink.colliderName), copied = path.join(symlink.root, "copy.glb");
  fs.renameSync(original, copied); fs.symlinkSync(copied, original);
  assert.throws(() => loadSealedCatalog(symlink.catalogDir, symlink.manifestSha256), /Symlink payload/);
});

test("receipt stays private, deterministic and separate; source files and opening blockers remain unchanged", async () => {
  const input = sealedFixture("receipt", ({ candidate, coverage }) => { candidate.open_space_blocker = true; coverage.open_space_collision_blockers = 1; });
  const before = new Map(Object.keys(input.files).concat("manifest.json").map(name => [name, digest(fs.readFileSync(path.join(input.catalogDir, name)))]));
  const first = await checkCatalog(input), second = await checkCatalog(input);
  assert.equal(first.receiptSha256, second.receiptSha256);
  assert.equal(first.receiptSha256, digest(fs.readFileSync(input.receipt)));
  assert.deepEqual(first.report.counts, { unique_candidates_wasm_cooked: 1, temporary_trimesh_cooking_operations: 2, boundary_ray_checks: 16,
    native_server_cooked: 0, shape_approved: 0, physical_scale_approved: 0, runtime_installed: 0, runtime_ready: 0, open_space_blockers: 1 });
  const record = first.report.records[0];
  assert.equal(record.open_space_blocker, true);
  assert.equal(record.wasm_trimesh_cooked, true);
  assert.ok([record.shape_approved, record.physical_scale_approved, record.negative_space_approved, record.native_server_verified, record.runtime_installed, record.runtime_ready].every(value => value === false));
  assert.equal(first.report.inputs.manifest_sha256, input.manifestSha256);
  assert.equal(fs.readFileSync(input.receipt, "utf8").includes(input.root), false, "receipt does not leak private source paths");
  for (const [name, sha] of before) assert.equal(digest(fs.readFileSync(path.join(input.catalogDir, name))), sha);
  assert.throws(() => receiptDestination(path.join(input.catalogDir, "receipt.json"), input.catalogDir), /outside the sealed catalog/);
  const checkoutPath = fileURLToPath(new URL("../../receipt-must-not-be-created.json", import.meta.url));
  assert.throws(() => receiptDestination(checkoutPath, input.catalogDir), /outside a Git checkout/);
  fs.writeFileSync(input.receipt, "different receipt");
  await assert.rejects(checkCatalog(input), /Existing receipt differs/);
});

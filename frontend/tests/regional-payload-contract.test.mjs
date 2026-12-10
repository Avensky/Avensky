import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { buildRegionalContractDocument, buildRegionalRemoteContractDocument } from "../src/worldBuilder/generation/regionalContractDocument.ts";
import { MAX_REGIONAL_PAYLOAD_BYTES, regionalPayloadUrl, validateRegionalManifestStructure, verifyRegionalManifest } from "../src/world/regionalManifest.ts";
import { canonicalRegionalObject, exportRegionalPayload, verifyRegionalPayload } from "../src/world/regionalPayload.ts";

const localText = await readFile(new URL("./fixtures/regional-contract.json", import.meta.url), "utf8");
const remoteText = await readFile(new URL("./fixtures/regional-remote-contract.json", import.meta.url), "utf8");
const fresh = () => JSON.parse(remoteText);
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const arrayBuffer = bytes => Uint8Array.from(bytes).buffer;
const payloadBytes = sector => readFile(new URL("./fixtures/regional-payloads/" + sector.payload.url.split("/").at(-1), import.meta.url));

async function changedPayload(change) {
  const map = fresh(), sector = map.regional_manifest.sectors[0];
  const decoded = JSON.parse((await payloadBytes(sector)).toString("utf8"));
  change(decoded);
  const bytes = Buffer.from(JSON.stringify(decoded) + "\n");
  Object.assign(sector.payload, { size: bytes.length, sha256: sha256(bytes),
    url: regionalPayloadUrl(map.regional_manifest.world_id, sector.id, sha256(bytes)) });
  return { map, sector, bytes: arrayBuffer(bytes) };
}

test("regional remote export preserves the original v1 fixture and deterministically binds two independent byte objects", async () => {
  assert.equal(JSON.stringify(await buildRegionalContractDocument(), null, 2) + "\n", localText);
  const local = JSON.parse(localText), { map, payloads } = await buildRegionalRemoteContractDocument();
  assert.equal(JSON.stringify(map, null, 2) + "\n", remoteText);
  assert.equal(map.regional_manifest.version, 2);
  assert.equal(map.regional_manifest.source_hash, local.regional_manifest.source_hash);
  assert.deepEqual(map.authored_layout, local.authored_layout);
  assert.deepEqual(map.regional_manifest.artifacts, local.regional_manifest.artifacts);
  const catalog = JSON.parse(await readFile(new URL("../scripts/staging-regional-payloads.json", import.meta.url), "utf8"));
  assert.deepEqual(catalog.filter(row => row.url.startsWith("/models/regional/avensky-u4-pilot/")),
    payloads.map(({ url, sha256, size }) => ({ url, sha256, size })));
  const all = [];
  for (const [index, sector] of map.regional_manifest.sectors.entries()) {
    const saved = await payloadBytes(sector), generated = payloads[index];
    assert.deepEqual(saved, Buffer.from(generated.bytes));
    assert.equal(saved.length, sector.payload.size);
    assert.equal(sha256(saved), sector.payload.sha256);
    assert.notEqual(sector.payload.sha256, sector.source_hash, "byte integrity and derivation inputs are separate hashes");
    const decoded = JSON.parse(saved.toString("utf8"));
    assert.equal(decoded.source_hash, map.regional_manifest.source_hash);
    assert.equal(decoded.input_hash, sector.source_hash);
    assert.equal(Object.hasOwn(decoded, "map_revision"), false);
    assert.equal(Object.hasOwn(decoded, "payload"), false);
    assert.equal(Object.hasOwn(decoded, "url"), false);
    const objects = await verifyRegionalPayload(map, sector, arrayBuffer(saved));
    assert.deepEqual(objects.map(object => object.id).sort(), [...sector.object_ids, ...sector.dependencies].sort());
    all.push(objects);
  }
  const bridges = all.map(objects => objects.find(object => object.id === "u4-bridge-deck"));
  assert.equal(canonicalRegionalObject(bridges[0]), canonicalRegionalObject(bridges[1]));
  assert.equal(new Set(all.flat().map(object => object.id)).size, 8);
});

test("regional v1 and v2 declare incompatible preparation modes without changing source fingerprints", async () => {
  const absent = JSON.parse(localText);
  absent.regional_manifest.version = 2;
  assert.throws(() => validateRegionalManifestStructure(absent), /requires every sector payload/);
  const downgraded = fresh(); downgraded.regional_manifest.version = 1;
  assert.throws(() => validateRegionalManifestStructure(downgraded), /v1 cannot declare/);
  const incomplete = fresh(); delete incomplete.regional_manifest.sectors[1].payload;
  assert.throws(() => validateRegionalManifestStructure(incomplete), /requires every sector payload/);
  for (const version of [1, 2]) {
    const nullPayload = fresh();
    nullPayload.regional_manifest.version = version;
    nullPayload.regional_manifest.sectors[0].payload = null;
    assert.throws(() => validateRegionalManifestStructure(nullPayload));
  }
  const metadata = fresh();
  metadata.regional_manifest.sectors[0].payload.size += 1;
  await verifyRegionalManifest(metadata);
  assert.equal(metadata.regional_manifest.source_hash, JSON.parse(localText).regional_manifest.source_hash);
});

test("regional payload descriptors reject future fields, unsupported versions, unsafe paths and excessive byte budgets", () => {
  for (const change of [
    payload => { payload.format = "future-format"; },
    payload => { payload.version = 2; },
    payload => { payload.future = true; },
    payload => { payload.size = 0; },
    payload => { payload.size = MAX_REGIONAL_PAYLOAD_BYTES + 1; },
    payload => { payload.size = 1.25; },
    payload => { payload.sha256 = "A".repeat(64); },
    payload => { payload.sha256 = "0".repeat(64); },
    payload => { payload.url = "https://external.invalid/sector.bin"; },
    payload => { payload.url = "//external.invalid/sector.bin"; },
    payload => { payload.url += "?revision=1"; },
    payload => { payload.url = payload.url.replace("/u4-west.", "/../u4-west."); },
  ]) {
    const map = fresh(); change(map.regional_manifest.sectors[0].payload);
    assert.throws(() => validateRegionalManifestStructure(map));
  }
});

test("regional payload byte validation rejects corruption, truncation and extra bytes before decoding", async () => {
  const map = fresh(), sector = map.regional_manifest.sectors[0], original = await payloadBytes(sector);
  const corrupt = Buffer.from(original); corrupt[corrupt.length - 2] ^= 1;
  await assert.rejects(verifyRegionalPayload(map, sector, arrayBuffer(corrupt)), /SHA-256/);
  await assert.rejects(verifyRegionalPayload(map, sector, arrayBuffer(original.subarray(0, -1))), /byte count/);
  await assert.rejects(verifyRegionalPayload(map, sector, arrayBuffer(Buffer.concat([original, Buffer.from(" ")]))), /byte count/);
});

test("regional payloads cannot change identity, membership, primitive contracts or geometry by updating their byte descriptor", async () => {
  const mutations = [
    [payload => { payload.version = 2; }, /identity or source/],
    [payload => { payload.world_id = "another-world"; }, /identity or source/],
    [payload => { payload.map_id = "another-map"; }, /identity or source/],
    [payload => { payload.sector_id = "u4-east"; }, /identity or source/],
    [payload => { payload.source_hash = "0".repeat(64); }, /identity or source/],
    [payload => { payload.input_hash = "0".repeat(64); }, /identity or source/],
    [payload => { payload.map_revision = "circular"; }, /unsupported fields/],
    [payload => { payload.objects.pop(); }, /incomplete sector membership/],
    [payload => { payload.objects[0].id = "unexpected-object"; }, /unexpected sector membership/],
    [payload => { payload.objects[1].id = payload.objects[0].id; }, /duplicate piece ID/],
    [payload => { payload.objects[0].model = { asset: "commercial-model" }; }, /unsupported fields/],
    [payload => { payload.objects[0].piece = "canal-lift"; }, /only static primitive/],
    [payload => { payload.objects[0].piece = "highway-guardrail"; }, /only static primitive/],
    [payload => { payload.objects[0].position[1] += .05; }, /decoded sector source hash/],
  ];
  for (const [mutate, expected] of mutations) {
    const { map, sector, bytes } = await changedPayload(mutate);
    await assert.rejects(verifyRegionalPayload(map, sector, bytes), expected);
  }
});

test("regional export copies supported source fields only and shared canonical identities tolerate JSON ordering and f32 spelling", async () => {
  const original = JSON.parse(localText), changed = JSON.parse(localText);
  changed.authored_layout.objects.reverse();
  changed.authored_layout.objects.find(object => object.id === "u4-bridge-deck").private_note = "not part of published primitive geometry";
  const sector = original.regional_manifest.sectors[0], reordered = changed.regional_manifest.sectors[0];
  const a = await exportRegionalPayload(original, sector), b = await exportRegionalPayload(changed, reordered);
  assert.deepEqual(a.bytes, b.bytes);
  assert.equal(new TextDecoder().decode(b.bytes).includes("private_note"), false);
  const object = structuredClone(original.authored_layout.objects.find(object => object.parts.length));
  object.parts[0].solid = true;
  const alternate = Object.fromEntries(Object.entries(structuredClone(object)).reverse());
  alternate.position = alternate.position.map(Math.fround);
  alternate.size = alternate.size.map(Math.fround);
  delete alternate.parts[0].solid;
  assert.equal(canonicalRegionalObject(object), canonicalRegionalObject(alternate));
  alternate.position[1] += .05;
  assert.notEqual(canonicalRegionalObject(object), canonicalRegionalObject(alternate));
});

test("regional payload verification cancels before cached or in-flight bytes can become prepared objects", async () => {
  const map = fresh(), sector = map.regional_manifest.sectors[0], bytes = arrayBuffer(await payloadBytes(sector));
  const prior = new AbortController(); prior.abort();
  await assert.rejects(verifyRegionalPayload(map, sector, bytes, prior.signal), { name: "AbortError" });
  const during = new AbortController(), pending = verifyRegionalPayload(map, sector, bytes, during.signal);
  during.abort();
  await assert.rejects(pending, { name: "AbortError" });
});

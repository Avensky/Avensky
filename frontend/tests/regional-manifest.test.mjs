import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { buildRegionalContractDocument } from "../src/worldBuilder/generation/regionalContractDocument.ts";
import { regionalContractFixture } from "../src/worldBuilder/generation/regionalContractFixture.ts";
import { parseMapDocument } from "../src/worldBuilder/document/mapDocument.ts";
import { regionalCanonical, regionalSourceHash, validateRegionalManifestStructure, verifyRegionalManifest } from "../src/world/regionalManifest.ts";

const source = await readFile(new URL("./fixtures/regional-contract.json", import.meta.url), "utf8");
const fresh = () => JSON.parse(source);

test("U4 generated candidate is reproducible, source-bound, and preserves one shared feature identity", async () => {
  const generated = await buildRegionalContractDocument();
  assert.equal(JSON.stringify(generated, null, 2) + "\n", source);
  const manifest = await verifyRegionalManifest(parseMapDocument(generated));
  assert.equal(manifest.world_id, "avensky-u4-pilot");
  assert.equal(manifest.sectors.length, 2);
  assert.equal(manifest.artifacts.length, 8);
  assert.equal(manifest.shared_features.length, 1);
  assert.equal(generated.authored_layout.objects.filter(o => o.id === "u4-bridge-deck").length, 1);
  assert.equal(generated.team_spawns.red[0].surface_y, 2.8);
});

test("U4 stale road content and individually stale artifact or sector inputs are rejected", async () => {
  const changed = fresh();
  changed.authored_layout.objects.find(o => o.id === "u4-road-east").position[1] += .05;
  await assert.rejects(verifyRegionalManifest(changed), /source hash mismatch/);
  const artifact = fresh();
  artifact.regional_manifest.artifacts[0].input_hash = "f".repeat(64);
  assert.throws(() => parseMapDocument(artifact), /artifact input/);
  const sector = fresh();
  sector.regional_manifest.sectors[0].source_hash = "a".repeat(64);
  for (const a of sector.regional_manifest.artifacts.filter(a => a.sector_id === "u4-west")) a.input_hash = "a".repeat(64);
  await assert.rejects(verifyRegionalManifest(sector), /sector source hash mismatch/);
});

test("U4 fingerprints bind persistent world identity and full-precision frame transforms", async () => {
  for (const change of [
    m => { m.world_id = "another-world"; },
    m => { m.coordinate_frame.id = "another-frame"; },
    m => { m.coordinate_frame.origin[0] = 1e-10; },
    m => { m.coordinate_frame.horizontal_scale = .125; },
  ]) {
    const doc = fresh(); change(doc.regional_manifest);
    await assert.rejects(verifyRegionalManifest(doc), /source hash mismatch/);
  }
});

test("U4 cannot forget a spanning bridge by deleting both dependency and declaration", () => {
  const doc = fresh();
  doc.regional_manifest.sectors[1].dependencies = [];
  assert.throws(() => validateRegionalManifestStructure(doc), /shared dependency/);
  doc.regional_manifest.shared_features = [];
  assert.throws(() => validateRegionalManifestStructure(doc), /spanning object/);
  const duplicate = fresh();
  duplicate.regional_manifest.sectors[1].object_ids.push("u4-bridge-deck");
  assert.throws(() => validateRegionalManifestStructure(duplicate), /duplicate ownership/);
});

test("U4 requires unique sector interiors, complete membership and all four generator contracts", () => {
  const overlap = fresh(); overlap.regional_manifest.sectors[1].bounds[0] = -128;
  assert.throws(() => validateRegionalManifestStructure(overlap), /interiors overlap/);
  const missing = fresh(); missing.regional_manifest.sectors[1].object_ids.pop();
  assert.throws(() => validateRegionalManifestStructure(missing), /sector ownership/);
  const contract = fresh(); contract.regional_manifest.artifacts[0].contract = "unknown-v2";
  assert.throws(() => validateRegionalManifestStructure(contract), /artifact input/);
  const incomplete = fresh(); incomplete.regional_manifest.artifacts.pop();
  assert.throws(() => validateRegionalManifestStructure(incomplete), /missing required artifact/);
});

test("U4 residency includes actual offset and oversized primitive parts", () => {
  const doc = fresh();
  const plot = doc.authored_layout.objects.find(o => o.id === "u4-protected-plot");
  delete plot.terrain;
  Object.assign(plot, { piece: "building", position: [-4, 3, -40], size: [4, 1, 4],
    parts: [{ shape: "box", position: [1.5, .5, 0], size: [1, 1, 1], solid: true }] });
  assert.throws(() => validateRegionalManifestStructure(doc), /spanning object/);
  plot.parts[0].position[0] = 0;
  plot.parts[0].size[0] = 4;
  assert.throws(() => validateRegionalManifestStructure(doc), /spanning object/);
});

test("U4 validates saved reference identity and protected plot metadata without granting ownership", () => {
  const deck = fresh(); deck.regional_manifest.anchors[0].deck_id = "another-deck";
  assert.throws(() => validateRegionalManifestStructure(deck), /deck ID/);
  const surface = fresh(); surface.regional_manifest.anchors[0].surface_id = "missing";
  surface.regional_manifest.anchors[0].deck_id = "missing";
  assert.throws(() => validateRegionalManifestStructure(surface), /anchor reference/);
  const plot = fresh(); plot.authored_layout.objects.find(o => o.id === "u4-protected-plot").locked = false;
  assert.throws(() => validateRegionalManifestStructure(plot), /protected object/);
});

test("U4 canonical hashes survive object reordering and equivalent authoritative f32 numbers", async () => {
  assert.equal(regionalCanonical([0, -0, 1, .1, "1", true, null]), '[f00000000,f00000000,f3f800000,f3dcccccd,"1",true,null]');
  const original = fresh(), changed = fresh();
  changed.authored_layout.objects.reverse();
  for (const o of changed.authored_layout.objects) {
    o.position = o.position.map(Math.fround); o.size = o.size.map(Math.fround);
    if (o.terrain) o.terrain.points = o.terrain.points.map(p => p.map(Math.fround));
  }
  assert.equal(await regionalSourceHash(changed), await regionalSourceHash(original));
  await verifyRegionalManifest(changed);
});

test("U4 bounds contract size and fails closed for unsupported versions or external collision", () => {
  const version = fresh(); version.regional_manifest.version = 3;
  assert.throws(() => parseMapDocument(version), /unsupported version/);
  const oversized = fresh(); oversized.regional_manifest.sectors = Array(65).fill(oversized.regional_manifest.sectors[0]);
  assert.throws(() => validateRegionalManifestStructure(oversized), /oversized list/);
  const unsupported = fresh(); unsupported.authored_layout.objects[0].piece = "kit-unknown";
  assert.throws(() => validateRegionalManifestStructure(unsupported), /primitive contracts/);
  unsupported.authored_layout.objects[0].piece = "canal-lift";
  assert.throws(() => validateRegionalManifestStructure(unsupported), /primitive contracts/);
  unsupported.authored_layout.objects[0].piece = "highway-guardrail";
  assert.throws(() => validateRegionalManifestStructure(unsupported), /primitive contracts/);
});

test("legacy authored maps remain opt-out and keep their serialized form", async () => {
  const map = regionalContractFixture().map;
  const before = JSON.stringify(map);
  assert.equal(validateRegionalManifestStructure(map), undefined);
  assert.equal(await verifyRegionalManifest(map), undefined);
  assert.equal(JSON.stringify(parseMapDocument(map)), before);
  assert.equal(Object.hasOwn(map, "regional_manifest"), false);
});

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { buildRegionalModelContractDocument } from "../src/worldBuilder/generation/regionalContractDocument.ts";
import { roadAsset } from "../src/worldBuilder/roads/roadCatalog.ts";
import { modelAsset } from "../src/worldBuilder/models/modelCatalog.ts";
import { currentRegionalAssetDependencies, regionalAssetCatalogHash, regionalAssetsForObjects, regionalObjectBounds,
  regionalPayloadUrl, regionalSourceHash, sealRegionalMap, validateRegionalManifestStructure, verifyRegionalManifest } from "../src/world/regionalManifest.ts";
import { canonicalRegionalObject, exportRegionalPayload, verifyRegionalPayload } from "../src/world/regionalPayload.ts";

const source = await readFile(new URL("./fixtures/regional-model-contract.json", import.meta.url), "utf8");
const fresh = () => JSON.parse(source);
const bytesFor = sector => readFile(new URL("./fixtures/regional-payloads/" + sector.payload.url.split("/").at(-1), import.meta.url));
const arrayBuffer = value => Uint8Array.from(value).buffer;
const hash = bytes => createHash("sha256").update(bytes).digest("hex");

test("regional v3 deterministically publishes fetched model records and exact per-sector dependencies", async () => {
  const { map, payloads } = await buildRegionalModelContractDocument();
  assert.equal(JSON.stringify(map, null, 2) + "\n", source);
  await verifyRegionalManifest(map);
  assert.equal(map.regional_manifest.version, 3);
  assert.deepEqual(map.regional_manifest.asset_dependencies, await currentRegionalAssetDependencies());
  assert.equal(map.regional_manifest.asset_dependencies.reduce((bytes, row) => bytes + row.size, 0), 1816192);
  const prepared = [];
  for (const [index, sector] of map.regional_manifest.sectors.entries()) {
    const bytes = await bytesFor(sector);
    assert.deepEqual(bytes, Buffer.from(payloads[index].bytes));
    assert.equal(bytes.length, sector.payload.size);
    assert.equal(hash(bytes), sector.payload.sha256);
    assert.equal(sector.payload.version, 2);
    const decoded = JSON.parse(bytes.toString("utf8"));
    assert.equal(decoded.version, 2);
    assert.equal(Object.hasOwn(decoded, "map_revision"), false);
    const objects = await verifyRegionalPayload(map, sector, arrayBuffer(bytes));
    const dependencies = regionalAssetsForObjects(map, objects);
    assert.deepEqual(decoded.asset_dependencies, dependencies);
    assert.deepEqual(dependencies.map(row => row.asset), index === 0 ? ["road_narrow"] : ["commercial-cafe-01-3x2", "road_narrow"]);
    prepared.push(objects);
  }
  const east = prepared[1];
  assert.equal(east.filter(object => object.model?.asset === "commercial-cafe-01-3x2").length, 2);
  assert.equal(regionalAssetsForObjects(map, east).filter(row => row.kind === "model").length, 1);
  const sharedRoad = prepared.map(objects => objects.find(object => object.id === "u4-model-road-east"));
  assert.equal(canonicalRegionalObject(sharedRoad[0]), canonicalRegionalObject(sharedRoad[1]));
});

test("regional v3 binds every road/model mask and traffic intent to the source and shared identity", async () => {
  const mutations = [
    ...["floor", "walls", "roof", "details"].map(key => object => { object.model.visible[key] = false; }),
    ...["floor", "walls", "roof"].map(key => object => { object.model.collision[key] = false; }),
  ];
  for (const change of mutations) {
    const map = fresh(), object = map.authored_layout.objects.find(object => object.model);
    const identity = canonicalRegionalObject(object); change(object);
    assert.notEqual(canonicalRegionalObject(object), identity);
    await assert.rejects(verifyRegionalManifest(map), /source hash mismatch/);
  }
  for (const change of [
    ...["left", "right", "nw", "ne", "sw", "se", "markings", "details"].map(key => object => { object.road.variant[key] = false; }),
    ...["surface", "curbs", "paving"].map(key => object => { object.road.collision[key] = false; }),
    object => { object.road.variant.flow = "one-way-reverse"; },
  ]) {
    const map = fresh(), object = map.authored_layout.objects.find(object => object.road);
    const identity = canonicalRegionalObject(object); change(object);
    assert.notEqual(canonicalRegionalObject(object), identity);
    await assert.rejects(verifyRegionalManifest(map), /source hash mismatch/);
  }
});

test("regional v3 verifies actual installed collision and normalization instead of trusting catalog receipt text", async () => {
  for (const [kind, asset, select] of [
    ["road", "road_narrow", asset => asset.size],
    ["model", "commercial-cafe-01-3x2", asset => asset.colliders[1].vertices[0]],
  ]) {
    const value = kind === "road" ? roadAsset(asset) : modelAsset(asset), vector = select(value), previous = vector[0];
    const before = await regionalAssetCatalogHash(kind, asset);
    try {
      vector[0] += .1;
      assert.notEqual(await regionalAssetCatalogHash(kind, asset), before);
      await assert.rejects(verifyRegionalManifest(fresh()), /catalog fingerprint mismatch/);
    } finally { vector[0] = previous; }
  }
  const cafe = modelAsset("commercial-cafe-01-3x2"), category = cafe.category;
  try {
    cafe.category = "props";
    await assert.rejects(verifyRegionalManifest(fresh()), /catalog fingerprint mismatch/);
  } finally { cafe.category = category; }
});

test("ordinary v3 sealing emits unambiguous f32 source and payload values from natural catalog dimensions", async () => {
  const map = fresh(), naturalHeight = roadAsset("road_narrow").size[1];
  const road = map.authored_layout.objects.find(object => object.road);
  road.size[1] = naturalHeight;
  const flat = map.authored_layout.objects.find(object => object.id === "u4-land-west");
  flat.size[1] = .02;
  map.team_spawns.red[0].yaw = Math.PI / 2;
  const { format, version, map_id, source_hash, artifacts, sectors, ...draft } = map.regional_manifest;
  draft.sectors = sectors.map(({ source_hash, payload, ...sector }) => sector);
  draft.coordinate_frame.origin[0] = 1e-10;
  const before = JSON.stringify(map), sealed = await sealRegionalMap(map, draft, 3);
  assert.equal(JSON.stringify(map), before, "sealing does not rewrite the editor source");
  assert.notEqual(naturalHeight, Math.fround(naturalHeight), "the catalog exercises a real decimal rounding boundary");
  assert.equal(sealed.authored_layout.objects.find(object => object.road).size[1], Math.fround(naturalHeight));
  assert.equal(sealed.authored_layout.objects.find(object => object.id === flat.id).size[1], Math.fround(.02));
  assert.equal(sealed.team_spawns.red[0].yaw, Math.fround(Math.PI / 2));
  assert.equal(sealed.regional_manifest.coordinate_frame.origin[0], 1e-10, "coordinate frames retain f64 meaning");
  const restored = JSON.parse(JSON.stringify(sealed));
  await verifyRegionalManifest(restored);
  const sector = restored.regional_manifest.sectors[0], exported = await exportRegionalPayload(restored, sector);
  sector.payload = { format: "avensky-regional-sector", version: 2, url: exported.url, sha256: exported.sha256, size: exported.size };
  const objects = await verifyRegionalPayload(restored, sector, exported.bytes.buffer);
  assert.equal(objects.find(object => object.road).size[1], Math.fround(naturalHeight));
  assert.equal(objects.find(object => object.id === flat.id).size[1], Math.fround(.02));
});

test("regional model dependency receipts reject extras, stale bytes, unsupported LODs and implicit expansion", () => {
  for (const change of [
    map => { delete map.regional_manifest.asset_dependencies; },
    map => { map.regional_manifest.asset_dependencies = []; },
    map => { map.regional_manifest.asset_dependencies.push(structuredClone(map.regional_manifest.asset_dependencies[0])); },
    map => { map.regional_manifest.asset_dependencies[0].size++; },
    map => { map.regional_manifest.asset_dependencies[0].catalog_hash = "0".repeat(64); },
    map => { map.regional_manifest.asset_dependencies[0].sha256 = "0".repeat(64); },
    map => { map.regional_manifest.asset_dependencies[0].url = "https://external.invalid/model.glb"; },
    map => { map.regional_manifest.asset_dependencies[0].future = true; },
    map => { map.authored_layout.objects.find(object => object.road).road.lod = "auto"; },
    map => { map.authored_layout.objects.find(object => object.road).road.variant.future = true; },
    map => { map.authored_layout.objects.find(object => object.model).model.visible.future = true; },
    map => { map.authored_layout.objects.find(object => object.model).piece = "repair-shop"; },
    map => { map.authored_layout.objects.find(object => object.model).model.asset = "wb-bridgeset-bridge03"; },
    map => { map.authored_layout.objects.find(object => object.model).destruction = { enabled: false }; },
  ]) {
    const map = fresh(); change(map);
    assert.throws(() => validateRegionalManifestStructure(map));
  }
  for (const version of [1, 2]) {
    const map = fresh(); map.regional_manifest.version = version;
    assert.throws(() => validateRegionalManifestStructure(map));
  }
  const unused = fresh();
  unused.authored_layout.objects = unused.authored_layout.objects.filter(object => !object.model);
  assert.throws(() => validateRegionalManifestStructure(unused), /unused regional model dependency/);
});

test("regional model payload receipts cannot smuggle unbound fields or different valid records", async () => {
  for (const mutate of [
    payload => { delete payload.asset_dependencies; },
    payload => { payload.asset_dependencies.pop(); },
    payload => { payload.asset_dependencies[0].catalog_hash = "0".repeat(64); },
    payload => { payload.asset_dependencies[0].size++; },
    payload => { payload.asset_dependencies[0].future = true; },
    payload => { payload.objects.find(object => object.model).model.visible.future = true; },
    payload => { payload.objects.find(object => object.model).model.visible.roof = false; },
    payload => { payload.objects.find(object => object.road).road.variant.flow = "one-way-forward"; },
    payload => { payload.objects.find(object => object.road).road.lod = 1; },
  ]) {
    const map = fresh(), sector = map.regional_manifest.sectors[1], payload = JSON.parse((await bytesFor(sector)).toString("utf8"));
    mutate(payload);
    const bytes = Buffer.from(JSON.stringify(payload) + "\n"), sha256 = hash(bytes);
    Object.assign(sector.payload, { sha256, size: bytes.length, url: regionalPayloadUrl(map.regional_manifest.world_id, sector.id, sha256) });
    await assert.rejects(verifyRegionalPayload(map, sector, arrayBuffer(bytes)));
  }
});

test("measured asphalt joins at y6 and asymmetric full geometry determines borrowed membership", async () => {
  const map = fresh(), asset = roadAsset("road_narrow"), roads = map.authored_layout.objects.filter(object => object.road);
  const ends = roads.map(object => asset.surface.min.map((_, axis) => axis === 2 ?
    [object.position[0] + asset.surface.min[2] * object.size[2] / asset.size[2],
      object.position[0] + asset.surface.max[2] * object.size[2] / asset.size[2]] : null)[2]);
  assert.ok(Math.abs(ends[0][1] - ends[1][0]) < .00002);
  assert.ok(Math.abs(ends[0][1] + .1) < .00002);
  assert.ok(roads.every(object => object.position[1] === 6 && asset.surface.max[1] === 0));
  const bounds = regionalObjectBounds(roads[1]);
  assert.ok(bounds[0] < 0);
  assert.ok(bounds[2] > roads[1].position[0] + roads[1].size[2] / 2 + .02, "measured paving overhang exceeds the centered nominal box");
  const manifest = map.regional_manifest;
  assert.ok(manifest.sectors[0].dependencies.includes(roads[1].id));
  manifest.sectors[0].dependencies = manifest.sectors[0].dependencies.filter(id => id !== roads[1].id);
  manifest.shared_features = manifest.shared_features.filter(feature => feature.object_id !== roads[1].id);
  assert.throws(() => validateRegionalManifestStructure(map), /spanning object|coverage/);
});

test("regional v3 canonical meaning preserves f32 equivalence and dependency order independence", async () => {
  const map = fresh(), before = await regionalSourceHash(map);
  map.authored_layout.objects.reverse();
  map.regional_manifest.asset_dependencies.reverse();
  for (const object of map.authored_layout.objects) {
    object.position = object.position.map(Math.fround);
    object.size = object.size.map(Math.fround);
  }
  assert.equal(await regionalSourceHash(map), before);
  await verifyRegionalManifest(map);
});

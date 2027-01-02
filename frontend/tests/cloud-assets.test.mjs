import { createHash } from "node:crypto";
import { once } from "node:events";
import { readFileSync, mkdirSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import test from "node:test";
import { resolveAssetUrl } from "../src/assets/assetPaths.ts";
import { deliveryModels, verifyStagingGlb, verifyStagingRevision } from "../src/assets/fleetDeliveryCheck.ts";
import { approvedPrivateAssets, collectApprovedPrivateAssets, sealRelease, validateRelease, stagingRelease, sealStagingFleet, trackedAssets } from "../scripts/staging-release.mjs";
import { checkPrebuiltColliders } from "../scripts/prebuilt-colliders.mjs";
import { assetGateway } from "../../deploy/staging-assets/gateway.mjs";
import { checkDependencies, reusableVerifiedObject, verifyObject, verifyStoredObject } from "../../deploy/staging-assets/verify-release.mjs";
import { signedObjectReader, storageKey } from "../../deploy/staging-assets/object-store.mjs";

import { addPiece, emptyLayout, parseLayout, pieceById } from "../src/worldBuilder/document/layoutDocument.ts";

import { stagingScenery } from "../src/worldBuilder/props/stagingScenery.ts";
import { marinaCollectionEnabled } from "../src/vehicles/marinaCollection.ts";
import { normalizedRoad, stagingTestVehicles } from "../src/vehicles/stagingTestVehicles.ts";
import { filterVehicles, vehicleDirectory } from "../src/game/alpha/vehicleDirectory.ts";
import { stagingFlightMap } from "../src/worldBuilder/generation/stagingFlightMap.ts";

const path = "/models/city/a, b.glb";

test("staging scenery prefabs round-trip through an editor draft and all driving assets resolve", () => {
  const release = stagingRelease();
  const scenery = stagingScenery.filter(piece => !piece.urls[0].startsWith("/models/staging-air-water/"));
  assert.deepEqual(Object.fromEntries(["prop", "tree", "industrial"].map(kind =>
    [kind, scenery.filter(piece => piece.kind === kind).length])), { prop: 246, tree: 30, industrial: 1 });
  let draft = emptyLayout("harbor_loop");
  for (const piece of stagingScenery) {
    for (const url of piece.urls) assert.ok(release.assets[url], url);
    draft = addPiece(draft, piece.id, [0, 0, 0], 0);
  }
  assert.equal(new Set(stagingScenery.map(piece => piece.id)).size, stagingScenery.length);
  assert.equal(parseLayout(JSON.parse(JSON.stringify(draft)), "harbor_loop").objects.length, stagingScenery.length);
  assert.equal(stagingTestVehicles.filter(vehicle => vehicle.motion === "ground").length, 14);
  assert.ok(stagingTestVehicles.every(vehicle => release.assets[vehicle.url]));
});

test("collection art, fleet choices and solid berths follow the approved catalog together", () => {
  const release = stagingRelease(), prefix = "/models/staging-air-water/marina-fleet/";
  const catalog = JSON.parse(readFileSync(new URL("../scripts/staging-marina-fleet.json", import.meta.url), "utf8"));
  const registry = JSON.parse(readFileSync(new URL("../scripts/staging-private-asset-catalogs.json", import.meta.url), "utf8"));
  assert.equal(marinaCollectionEnabled, registry.includes("frontend/scripts/staging-marina-fleet.json"));
  const urls = Object.keys(release.assets).filter(url => url.startsWith(prefix));
  assert.deepEqual(urls.sort(), marinaCollectionEnabled ? catalog.map(row => row.url).sort() : []);
  const fleet = stagingTestVehicles.filter(craft => craft.url.startsWith(prefix));
  const berths = stagingFlightMap().authored_layout.objects.filter(piece => piece.piece.startsWith("stage-marina-"));
  assert.equal(fleet.length, marinaCollectionEnabled ? 8 : 0);
  assert.equal(berths.length, fleet.length);
  assert.deepEqual(berths.map(row => row.piece).sort(), fleet.map(craft => craft.id).sort());
});

test("aircraft and marine models use the private asset gateway and place as scenery", () => {
  const release = stagingRelease();
  const catalog = JSON.parse(readFileSync(new URL("../scripts/staging-air-water-models.json", import.meta.url), "utf8"));
  const runtime = { id: release.id, paths: release.assets };
  assert.deepEqual(Object.fromEntries(["aircraft", "boat", "cargo"].map(kind =>
    [kind, catalog.filter(model => model.placement.kind === kind).length])), { aircraft: 5, boat: 8, cargo: 1 });
  assert.equal(new Set(catalog.map(model => model.url)).size, 14);
  for (const { url, sha256, size, placement } of catalog) {
    assert.ok(url.startsWith("/models/staging-air-water/"), url);
    assert.deepEqual(release.assets[url], { sha256, size });
    assert.equal(resolveAssetUrl(url, runtime), "/__staging-assets/" + release.id + url);
    const piece = pieceById(placement.id);
    assert.equal(piece?.category, placement.kind === "boat" ? "boats" : "props", placement.id);
    assert.equal(piece.source, url);
    assert.equal(piece.solid, false);
    assert.ok(piece.parts.every(part => part.solid === false));
  }
});

test("the staging flight and marina draft supplies a launch for every test craft", () => {
  const testCraft = stagingTestVehicles.filter(vehicle => vehicle.motion !== "ground");
  assert.deepEqual(Object.fromEntries(["plane", "helicopter", "drone", "boat"].map(motion =>
    [motion, testCraft.filter(vehicle => vehicle.motion === motion).length])), { plane: 5, helicopter: 3, drone: 3, boat: marinaCollectionEnabled ? 24 : 16 });
  assert.equal(new Set(stagingTestVehicles.map(vehicle => vehicle.id)).size, stagingTestVehicles.length);
  const source = stagingFlightMap();
  assert.equal(source.map_id, "harbor_loop");
  const pieces = source.authored_layout.objects;
  assert.equal(pieces.filter(piece => piece.solid && piece.piece === "runway").length, 1);
  assert.ok(pieces.some(piece => piece.solid && piece.piece === "harbor-helipad"));
  assert.deepEqual(pieces.filter(piece => !piece.solid && piece.piece === "naval-berth").map(piece => piece.id).sort(),
    ["naval-berth-blue", "naval-berth-red"]);
  for (const vehicle of testCraft) {
    assert.ok(pieceById(vehicle.id));
    assert.ok(vehicle.transform.rawSize.every(size => size > 0));
    assert.deepEqual(vehicle.wheels, []);
  }
});

test("staging automatically includes all approved private hair and fitted wardrobe assets", () => {
  const release = stagingRelease();
  const hair = JSON.parse(readFileSync(new URL("../../packages/wardrobe-catalog/fitted-hair.json", import.meta.url), "utf8"));
  const fitted = JSON.parse(readFileSync(new URL("../scripts/staging-fitted-assets.json", import.meta.url), "utf8"));
  const tops = JSON.parse(readFileSync(new URL("../../packages/wardrobe-catalog/pack7-top-exports.json", import.meta.url), "utf8"));
  assert.deepEqual(tops.map(top => top.id), ["top-01", "top-02", "top-03", "top-04", "top-05"]);
  for (const { url, sha256, size } of tops) assert.deepEqual(release.assets[url], { sha256, size });
  // File previews also cover repairs of the original character hair. Only the
  // native curve collection is authored by these fifteen curve recipes.
  const nativeIds = ["Amber_01", "Bridget_01", "Camille_01", "Elara_01", "Flora_01", "Hazel_01", "Iris_01", "Isabelle_01",
    "Jasmine_01", "Luna_01", "Pixie_01", "Ruby_01", "Scarlett_01", "Sophie_01", "Yuki_01"];
  const nativeStyles = hair.filter(cut => nativeIds.includes(cut.id));
  assert.equal(nativeStyles.length, 15);
  assert.deepEqual(nativeStyles.map(style => style.id).sort(), nativeIds);
  for (const style of nativeStyles) {
    assert.equal(style.previewFromFile, true, style.id);
    const recipe = new URL("../../scripts/hair/curves/" + style.id.split("_")[0].toLowerCase() + ".json", import.meta.url);
    const source = JSON.parse(readFileSync(recipe, "utf8"));
    assert.equal(source.mesh, style.mesh);
    assert.equal(source.name, style.label);
  }
  const classic = hair.find(style => style.id === "Village_Braid_01");
  assert.ok(classic);
  assert.equal(classic.label, "Classic Braid");
  assert.equal(classic.mesh, "Village_Braid_01");
  assert.equal(classic.url, "/models/characters/female/wardrobe/alpha/village-braid.glb");
  assert.equal(classic.previewFromFile, true);
  assert.equal(classic.editableGroom, undefined);
  const paths = Object.keys(release.assets).filter(url => url.startsWith("/models/characters/female/hair/"));
  const retired = JSON.parse(readFileSync(new URL("../../packages/wardrobe-catalog/retired-hair.json", import.meta.url), "utf8"));
  assert.deepEqual(hair.filter(style => !style.previewFromFile).map(style => style.id).sort(), ["Mia_01", "Space_Buns"]);
  assert.ok(hair.every(style => !Object.hasOwn(retired, style.id)));
  assert.deepEqual(paths, []);
  for (const id of ["Curly_01", "Curly_02", "Curly_03"]) assert.equal(retired[id], "natural");
  assert.equal(hair.find(style => style.id === "Jasmine_01")?.label, "Bow-Tied Ribbon Curls");
  const braided = hair.find(style => style.id === "Mia_01");
  assert.equal(braided?.label, "Braided Ponytail");
  assert.equal(braided?.editableGroom, true);
  const flora = hair.find(style => style.id === "Flora_01");
  assert.equal(flora?.label, "Crown Braid & Cascading Waves");
  assert.equal(flora.mesh, "Flora_01");
  for (const { url, sha256, size } of hair) {
    assert.deepEqual(release.assets[url], { sha256, size });
  }
  for (const [url, entry] of Object.entries(fitted)) {
    assert.deepEqual(release.assets[url], entry);
  }
  assert.ok(Object.keys(release.assets).length >= 535);
});

test("the seven departure clips resolve through the private release gateway", () => {
  const release = stagingRelease();
  const catalog = JSON.parse(readFileSync(new URL("../scripts/staging-garage-departure-audio.json", import.meta.url), "utf8"));
  assert.equal(Object.keys(catalog).length, 7);
  for (const [url, entry] of Object.entries(catalog)) {
    assert.deepEqual(release.assets[url], entry);
    assert.equal(resolveAssetUrl(url, { id: release.id, paths: release.assets }), "/__staging-assets/" + release.id + url);
  }
});

test("the verified BRZ bank resolves only through the private release gateway on staging", () => {
  const release = stagingRelease();
  const url = "/models/vehicle-audio/brz-recordings.bin";
  assert.deepEqual(release.assets[url], {
    sha256: "a7e3ee4455cc7e8e93dae72266fff30eac8eb1f3b2b63528072270922e176eb4",
    size: 253100,
  });
  assert.equal(resolveAssetUrl(url, { id: release.id, paths: release.assets }), "/__staging-assets/" + release.id + url);
});

test("fleet names omit the game prefix while make and model searches still work", () => {
  const entries = vehicleDirectory([], [...stagingTestVehicles, ...normalizedRoad]);
  for (const entry of entries) assert.doesNotMatch(entry.name, /^Avensky\b/i);
  const editions = filterVehicles(entries, "all", "Avensky");
  assert.deepEqual(editions.map(entry => entry.name).sort(), [
    "Marisma R", "Mesa 86", "Mission 500", "Palomar R", "Solana Apex", "Solana GT", "Solana GT-S", "Torrey V8",
  ]);
  for (const [alias, name] of [["Honda Civic", "Marisma R"], ["Toyota GR Supra LB Silhouette", "Solana Apex"]]) {
    assert.ok(filterVehicles(entries, "all", alias).some(entry => entry.name === name));
  }
  for (const entry of editions) {
    assert.equal(entry.craft.label, entry.name);
    assert.ok(filterVehicles(entries, "all", entry.name).includes(entry));
  }
});

const ae86Sources = ["1985", "project-d", "pandem-v1"]
  .map(name => "/models/staging-evaluation/vehicles/normalized/trueno-ae86-" + name + ".glb");
const ae86Retired = [...ae86Sources,
  "/models/staging-driving/trueno-ae86-1985-lossless.bin",
  "/models/staging-driving/trueno-ae86-project-d-2k.glb"];

test("all 96 World Builder and 34 active normalized models resolve while all 37 source pins survive", () => {
  const release = stagingRelease();
  const catalog = JSON.parse(readFileSync(new URL("../scripts/staging-world-models.json", import.meta.url), "utf8"));
  const prefix = "/models/staging-evaluation/";
  const vehicles = JSON.parse(readFileSync(new URL("../scripts/pending-fleet.json", import.meta.url), "utf8"));
  assert.equal(vehicles.length, 37);
  assert.equal(new Set(vehicles.map(item => item.sha256)).size, 37);
  assert.ok(vehicles.every(item => item.url.startsWith(prefix + "vehicles/normalized/")));
  const approved = approvedPrivateAssets();
  for (const { url, sha256, size } of vehicles) assert.deepEqual(approved[url], { sha256, size });
  const active = vehicles.filter(row => !ae86Sources.includes(row.url));
  assert.equal(active.length, 34);
  const miata = JSON.parse(readFileSync(new URL("../scripts/staging-miata-base.json", import.meta.url), "utf8"));
  for(const {url,sha256,size} of miata) assert.deepEqual(release.assets[url], {sha256,size});
  const evaluation = [...catalog, ...active, ...miata.filter(row=>row.url.startsWith(prefix))];
  const runtime = { id: release.id, paths: release.assets };
  assert.equal(catalog.length, 96);
  assert.equal(new Set(catalog.map(item => item.url)).size, 96);
  assert.deepEqual(
    Object.keys(release.assets).filter(url => url.startsWith(prefix)).sort(),
    evaluation.map(item => item.url).sort(),
  );
  for (const { url, sha256, size } of evaluation) {
    assert.deepEqual(release.assets[url], { sha256, size });
    assert.equal(resolveAssetUrl(url, runtime), "/__staging-assets/" + release.id + url);
  }
  const treeTiers = catalog.filter(model => model.family === "Animated trees");
  assert.equal(treeTiers.length, 84);
  assert.equal(new Set(treeTiers.filter(model => model.lod === 0).map(model => model.label)).size, 30);
  assert.equal(new Set(treeTiers.map(model => model.label + "/" + model.lod)).size, 84);
});

test("Three Cities placement models match their private staging release entries", () => {
  const release = stagingRelease();
  const runtime = { id: release.id, paths: release.assets };
  const models = JSON.parse(readFileSync(new URL("../../avenlab-server/src/assets/models/tricity-buildings.json", import.meta.url)));
  const lods = models.assets.flatMap(model => model.lods);
  const published = Object.keys(release.assets).filter(url => url.startsWith("/models/buildings/tricities/"));
  assert.equal(lods.length, 46);
  assert.deepEqual(published.sort(), lods.map(lod => lod.url).sort());
  for (const { url, sha256 } of lods) {
    assert.equal(release.assets[url].sha256, sha256, url);
    assert.equal(resolveAssetUrl(url, runtime), "/__staging-assets/" + release.id + url);
  }
});

test("private asset catalogs accept both mapping and list formats without per-pack flags", () => {
  const first = { "/models/a.glb": { sha256: "a".repeat(64), size: 42 } };
  const second = [{ id: "foo", url: "/models/b.glb", sha256: "b".repeat(64), size: 80 }];
  assert.deepEqual(collectApprovedPrivateAssets([first, second]), {
    "/models/a.glb": { sha256: "a".repeat(64), size: 42 },
    "/models/b.glb": { sha256: "b".repeat(64), size: 80 },
  });
  assert.deepEqual(collectApprovedPrivateAssets([first, first]), first);
  assert.throws(() => collectApprovedPrivateAssets([first, { "/models/a.glb": { sha256: "b".repeat(64), size: 42 } }]), /Conflicting/);
  assert.throws(() => collectApprovedPrivateAssets([[{ url: "/models/../secret.glb", sha256: "a".repeat(64), size: 42 }]]), /Invalid/);
  assert.throws(() => collectApprovedPrivateAssets([[{ url: "/models/c.glb", sha256: "invalid", size: 42 }]]), /Invalid/);
  assert.throws(() => collectApprovedPrivateAssets([[{ url: "/models/c.glb", sha256: "a".repeat(64), size: 0 }]]), /Invalid/);
  assert.throws(() => collectApprovedPrivateAssets([]), /Expected/);
});

test("the fourteen Loft release paths match full private readback and preserve all 22 furniture identities", () => {
  const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
  const catalog = read("../scripts/staging-loft-interior-13.json");
  const proofBytes = readFileSync(new URL("../../docs/assets/loft-publication-readback.json", import.meta.url));
  const proof = JSON.parse(proofBytes), release = stagingRelease();
  assert.equal(createHash("sha256").update(proofBytes).digest("hex"),
    "a6af25a4892c0c39780e40257096e911ab0ee4131dafb2a950c8a01393be931a");
  assert.equal(proof.format, "avensky-private-loft-readback-v1");
  assert.equal(proof.complete, true);
  assert.equal(proof.sourceCommit, "5fd91a3236a02fb4235c42578be9fa371810d8b1");
  assert.equal(proof.requestId, "loft13-016e4b32727c8bd69327");
  assert.equal(proof.destination, "s3://caring-vegan/staging/objects/");
  assert.equal(proof.verification, "full GET SHA-256 and exact byte count");
  const canonical = Object.fromEntries(catalog.map(({ url, sha256, size }) => [url, { sha256, size }])
    .sort(([a], [b]) => a.localeCompare(b)));
  assert.equal(createHash("sha256").update(JSON.stringify(canonical)).digest("hex"), proof.catalogSha256);
  assert.equal(catalog.length, 14);
  assert.equal(proof.verifiedObjects.length, 14);
  assert.equal(proof.assetCount, 14);
  assert.equal(proof.objectCount, 14);
  assert.equal(proof.bytes, 29_039_800);
  const verified = new Map(proof.verifiedObjects.map(row => [row.url, row]));
  assert.equal(verified.size, 14);
  assert.deepEqual(Object.keys(release.assets).filter(url => url.startsWith("/models/interiors/loft13/")).sort(),
    catalog.map(row => row.url).sort());
  for (const { url, sha256, size } of catalog) {
    const row = verified.get(url);
    assert.equal(row?.verified, true, url);
    assert.equal(row.key, "staging/objects/" + sha256);
    assert.equal(row.expectedSha256, sha256);
    assert.equal(row.observedSha256, sha256);
    assert.equal(row.expectedBytes, size);
    assert.equal(row.observedBytes, size);
    assert.ok(Number.isFinite(Date.parse(row.verifiedAt)));
    assert.deepEqual(release.assets[url], { sha256, size });
    assert.equal(resolveAssetUrl(url, { id: release.id, paths: release.assets }), "/__staging-assets/" + release.id + url);
  }
  const furniture = read("../../packages/world-catalog/interior-furniture-items.json").items;
  assert.equal(furniture.length, 22);
  assert.equal(furniture.filter(item => item.garage.code !== undefined).length, 16);
  for (const item of furniture) assert.equal(release.assets[item.source.url]?.sha256, item.source.sha256, item.id);
});

const nextLod = "/models/city/a-low.glb";
const texture = "/textures/a.webp";
const etag = '"' + "a".repeat(32) + '"';

function glb(document) {
  const json = JSON.stringify(document);
  const padded = Buffer.from(json.padEnd(Math.ceil(json.length / 4) * 4));
  const header = Buffer.alloc(20);
  header.write("glTF");
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(header.length + padded.length, 8);
  header.writeUInt32LE(padded.length, 12);
  header.writeUInt32LE(0x4e4f534a, 16);
  return Buffer.concat([header, padded]);
}

function entry(bytes) {
  return { sha256: createHash("sha256").update(bytes).digest("hex"), size: bytes.length };
}
const bytes = glb({ asset: { version: "2.0" }, images: [{ uri: "../../textures/a.webp" }] });
const release = sealRelease({ assets: { [path]: entry(bytes), [nextLod]: entry(Buffer.from("lod")), [texture]: entry(Buffer.from("texture")) } });
const config = { id: release.id, paths: release.assets };
const url = resolveAssetUrl(path + "?v=old", config);

test("staging uses versioned same-origin URLs and preserves authored tier selection", () => {
  assert.equal(url, "/__staging-assets/" + release.id + "/models/city/a%2C%20b.glb");
  assert.equal(resolveAssetUrl(path, config), url);
  assert.notEqual(resolveAssetUrl(nextLod, config), url);
  assert.equal(new URL("../../textures/a.webp", "https://staging.invalid" + url).pathname, resolveAssetUrl(texture, config));
  assert.equal(resolveAssetUrl("/draco/draco_decoder.wasm", config), "/draco/draco_decoder.wasm");
  assert.equal(resolveAssetUrl(path + "?v=old", null), path + "?v=old");
  assert.throws(() => resolveAssetUrl("/models/retired.glb", config), /missing from release/);
});

test("internal staging streams assets directly from an installed catalog without approval", async () => {
  const dir = mkdtempSync(join(tmpdir(), "avensky-stage-"));
  const commit = "c".repeat(40);
  const candidate = sealRelease({ assets: { [path]: entry(bytes), [texture]: entry(Buffer.from("texture")) } });
  const folder = join(dir, "releases", commit);
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "bundle.json"), JSON.stringify({
    environment: "staging", commit, assetRelease: candidate.id,
  }));
  writeFileSync(join(folder, "asset-release.json"), JSON.stringify(candidate));
  const requests = [];
  const reader = async (key, { range, etag: pinned } = {}) => {
    requests.push({ key, range, pinned });
    if (key !== storageKey(path, entry(bytes).sha256, "digest")) return new Response(null, { status: 404 });
    return new Response(bytes.subarray(0, 4), { status: 206, headers: {
      etag, "content-length": "4", "content-range": "bytes 0-3/" + bytes.length,
    } });
  };
  const server = assetGateway([], reader, { runtimeRoot: dir });
  try {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const base = "http://127.0.0.1:" + server.address().port;
    const route = resolveAssetUrl(path, { id: candidate.id, paths: candidate.assets });
    const result = await fetch(base + route, { headers: { Range: "bytes=0-3" } });
    assert.equal(result.status, 206);
    assert.equal(await result.text(), "glTF");
    assert.equal(requests[0].pinned, undefined);
    const invalid = await fetch(base + "/__staging-assets/" + "0".repeat(64) + "/models/a.glb");
    assert.equal(invalid.status, 404);
  } finally {
    server.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the pointer checkout has a valid release and checked collision data", () => {
  const baseline = stagingRelease();
  assert.ok(Object.keys(baseline.assets).length > 500);
  assert.ok(baseline.assets["/models/world/garage_special.glb"].size > 1000);
  assert.deepEqual(validateRelease(baseline), baseline);
  assert.doesNotThrow(checkPrebuiltColliders);
  assert.throws(() => validateRelease({ ...release, assets: { ...release.assets, [path]: { ...release.assets[path], size: 1 } } }), /digest/);
  assert.throws(() => validateRelease(sealRelease({ assets: release.assets, previews: { brz: "/models/heroes-generated/brz.glb" } })), /preview/);
});

test("publication verification checks the GLB, external texture, length, ETag, and SHA-256", async () => {
  const resource = () => new Response(bytes, { headers: { etag } });
  assert.equal(await verifyObject(resource(), path, entry(bytes), release.assets), etag);
  await assert.rejects(verifyObject(resource(), path, { ...entry(bytes), sha256: "0".repeat(64) }, release.assets), /SHA-256/);
  await assert.rejects(verifyObject(resource(), path, entry(bytes), {}), /missing from the release/);
  await assert.rejects(verifyObject(new Response(bytes), path, entry(bytes), release.assets), /ETag/);
  assert.throws(() => checkDependencies(path, { images: [{ uri: "https://example.com/a.png" }] }, release.assets), /relative/);
  assert.throws(() => checkDependencies(path, { images: [{ uri: "../../../../textures/a.webp" }] }, release.assets), /missing/);
});

test("verification reuses the existing model-root keys and falls back only when a key is unavailable", async () => {
  const keys = [];
  const model = release.assets[path];
  const rootKey = "staging/city/a, b.glb";
  const digestKey = "staging/objects/" + model.sha256;
  const read = async key => {
    keys.push(key);
    return key === rootKey ? new Response(bytes, { headers: { etag } }) : new Response(null, { status: 403 });
  };
  const expected = { layout: "models-root", etag };
  assert.deepEqual(await verifyStoredObject(read, path, model, release.assets, {}), expected);
  assert.deepEqual(keys.splice(0), [digestKey, rootKey]);
  assert.deepEqual(
    await verifyStoredObject(read, path, model, release.assets, { preferModelsRoot: true }), expected,
  );
  assert.deepEqual(keys.splice(0), [rootKey]);
  const corrupt = async key => {
    keys.push(key);
    return new Response(bytes.subarray(0, 4), { headers: { etag } });
  };
  await assert.rejects(verifyStoredObject(corrupt, path, model, release.assets, {}), /SHA-256 or byte count/);
  assert.deepEqual(keys, [digestKey]);
  assert.throws(() => storageKey(texture, release.assets[texture].sha256, "models-root"), /Unsupported storage layout/);
});

test("unchanged private objects reuse trusted ETag proofs; changes need verification", () => {
  const prior = {
    assets: { [path]: entry(bytes) },
    objects: { [path]: { layout: "models-root", etag } },
  };
  assert.deepEqual(reusableVerifiedObject(prior, path, entry(bytes)), { layout: "models-root", etag });
  assert.equal(reusableVerifiedObject(prior, path, { ...entry(bytes), size: bytes.length + 1 }), null);
  assert.equal(reusableVerifiedObject(prior, path, { ...entry(bytes), sha256: "f".repeat(64) }), null);
  assert.equal(reusableVerifiedObject(prior, texture, entry(Buffer.from("other"))), null);
  assert.equal(reusableVerifiedObject({ ...prior, objects: { [path]: { layout: "wrong", etag } } }, path, entry(bytes)), null);
  assert.equal(reusableVerifiedObject({ ...prior, objects: { [path]: { layout: "models-root", etag: "invalid" } } }, path, entry(bytes)), null);
});

test("private object reader coalesces signing and pins the verified storage ETag", async () => {
  let signCalls = 0;
  const read = signedObjectReader(async () => {
    signCalls++;
    return new URL("https://private.invalid/object?signature=server-only");
  }, async (target, options) => {
    assert.equal(target.hostname, "private.invalid");
    assert.equal(options.headers["If-Match"], etag);
    assert.equal(options.redirect, "error");
    return new Response(bytes);
  });
  await Promise.all([read("hash", { etag }), read("hash", { etag })]);
  assert.equal(signCalls, 1);
});

test("gateway serves only verified assets and keeps failures and redirects out of cache", async t => {
  let calls = 0;
  let outcome = "ok";
  const server = assetGateway([{ ...release, objects: { [path]: { etag, layout: "models-root" } } }], async (key, request) => {
    calls++;
    assert.equal(key, "staging/city/a, b.glb");
    assert.equal(request.etag, etag);
    if (outcome === "missing") return new Response(null, { status: 404 });
    if (outcome === "redirect") return Response.redirect("https://private.invalid/object?secret=1");
    const selected = request.range?.match(/^bytes=(\d+)-(\d+)$/);
    const start = selected ? Number(selected[1]) : 0;
    const end = selected ? Number(selected[2]) : bytes.length - 1;
    const payload = bytes.subarray(start, end + 1);
    const headers = { "Content-Length": String(payload.length), etag: outcome === "changed" ? '"different"' : etag };
    if (selected) headers["Content-Range"] = outcome === "wrong-range"
      ? `bytes ${start + 1}-${end + 1}/${bytes.length}`
      : `bytes ${start}-${end}/${bytes.length}`;
    return new Response(payload, { status: request.range ? 206 : 200, headers });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const base = "http://127.0.0.1:" + server.address().port;
  assert.equal((await fetch(base + url + "?bad=1")).status, 404);
  assert.equal((await fetch(base + url.replace(release.id, "0".repeat(64)))).status, 404);
  assert.equal((await fetch(base + url, { method: "POST" })).status, 405);
  assert.equal((await fetch(base + url, { headers: { Range: "bytes=0-1,3-4" } })).status, 416);
  assert.equal((await fetch(base + url, { headers: { Range: "bytes=-0" } })).status, 416);
  const outside = await fetch(base + url, { headers: { Range: `bytes=${bytes.length}-` } });
  assert.equal(outside.status, 416);
  assert.equal(outside.headers.get("content-range"), `bytes */${bytes.length}`);
  assert.equal(calls, 0);
  const model = await fetch(base + url);
  assert.equal(model.status, 200);
  assert.equal(model.headers.get("content-type"), "model/gltf-binary");
  assert.match(model.headers.get("cache-control"), /^private, /);
  assert.deepEqual(Buffer.from(await model.arrayBuffer()), bytes);
  const head = await fetch(base + url, { method: "HEAD" });
  assert.equal(head.headers.get("content-length"), String(bytes.length));
  assert.equal(await head.text(), "");
  const range = await fetch(base + url, { headers: { Range: "bytes=0-3" } });
  assert.equal(range.status, 206);
  assert.equal(await range.text(), "glTF");
  for (const header of ["bytes=-4", `bytes=${bytes.length - 4}-`, `bytes=${bytes.length - 4}-99999`]) {
    const tail = await fetch(base + url, { headers: { Range: header } });
    assert.equal(tail.status, 206);
    assert.deepEqual(Buffer.from(await tail.arrayBuffer()), bytes.subarray(-4));
  }
  const conditional = await fetch(base + url, { headers: { Range: "bytes=0-3", "If-Range": etag } });
  assert.equal(conditional.status, 200);
  assert.deepEqual(Buffer.from(await conditional.arrayBuffer()), bytes);
  outcome = "wrong-range";
  const wrongRange = await fetch(base + url, { headers: { Range: "bytes=0-3" } });
  assert.equal(wrongRange.status, 502);
  assert.equal(wrongRange.headers.get("cache-control"), "no-store");
  for (const [result, status] of [["missing", 404], ["redirect", 502], ["changed", 502]]) {
    outcome = result;
    const response = await fetch(base + url);
    assert.equal(response.status, status);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(response.headers.get("location"), null);
    assert.doesNotMatch(await response.text(), /secret|private.invalid/);
  }
});


test("staging Mini pins the original in every source and substitutes exactly one verified GLB", () => {
  const load = name => JSON.parse(readFileSync(new URL(name, import.meta.url), "utf8"));
  const receipt = load("../scripts/staging-mini-receipt.json");
  const catalog = load("../src/vehicles/generated/assetCatalog.json");
  const source = receipt.source;
  const mini = receipt.url;
  const tracked = trackedAssets();
  const approved = collectApprovedPrivateAssets(load("../scripts/staging-private-asset-catalogs.json")
    .map(p => load("../../" + p)));
  const base = sealRelease({ assets: tracked });
  const previous = sealRelease({ assets: { ...tracked, ...approved } });
  const runtime = stagingRelease();
  assert.equal(mini, catalog.assets.mini.model);
  assert.equal(mini, load("../public/models/vehicles/catalog.json").assets.mini.model);
  assert.deepEqual(tracked[mini], source);
  assert.deepEqual(approved[mini], source);
  assert.deepEqual(runtime.assets[mini], receipt.derived);
  assert.equal(source.size - runtime.assets[mini].size, 388820);
  assert.deepEqual(validateRelease(previous), previous);
  assert.notEqual(previous.id, runtime.id);
  const expectedAssets = { ...previous.assets, [mini]: receipt.derived };
  for (const url of ae86Retired) delete expectedAssets[url];
  assert.deepEqual(runtime.assets, expectedAssets);
  assert.deepEqual(sealStagingFleet(base, tracked, approved, receipt, catalog), runtime);
  assert.deepEqual(base.assets[mini], source);
  for (const expected of deliveryModels) {
    assert.deepEqual(runtime.assets[expected.url], { sha256: expected.sha256, size: expected.size });
    assert.equal(resolveAssetUrl(expected.url, { id: runtime.id, paths: runtime.assets }),
      "/__staging-assets/" + runtime.id + expected.url);
  }
  const changed = { ...source, size: source.size + 1 };
  const withMini = (entries, value) => ({ ...entries, [mini]: value });
  const select = (b=base, t=tracked, a=approved, r=receipt, c=catalog) => sealStagingFleet(b, t, a, r, c);
  assert.throws(() => select(base, withMini(tracked, changed)), /Mini source/);
  assert.throws(() => select(base, tracked, withMini(approved, changed)), /conflicts/);
  assert.throws(() => select(base, tracked, approved, { ...receipt, source: changed }), /Mini source/);
  assert.throws(() => select(base, tracked, approved, { ...receipt, derived: changed }), /Mini derivative/);
  assert.throws(() => select(base, tracked, approved, { ...receipt, readbackVerified: false }), /Mini derivative/);
  assert.throws(() => select(base, tracked, approved, receipt, {}), /Mini source/);
  assert.throws(() => select(sealRelease({ assets: withMini(tracked, changed) })), /conflicts/);
  // The overlap must stay explicit even after unrelated fleet LFS retirements.
  const other = "/models/vehicles/land/compact-cars/conflict-fixture/model.glb";
  const withOther = { ...tracked, [other]: source };
  const otherBase = sealRelease({ assets: withOther });
  assert.throws(() => select(otherBase, withOther, { ...approved, [other]: changed }), /conflicts/);
});

test("AE86 retires exactly five private files from new releases only with the verified hero and both packs", () => {
  const load = name => JSON.parse(readFileSync(new URL(name, import.meta.url), "utf8"));
  const receipt = load("../scripts/staging-mini-receipt.json");
  const catalog = load("../src/vehicles/generated/assetCatalog.json");
  const tracked = trackedAssets(), approved = approvedPrivateAssets();
  const base = sealRelease({ assets: tracked });
  const previous = sealRelease({ assets: { ...tracked, ...approved, [receipt.url]: receipt.derived } });
  const select = (pins, models = catalog) => sealStagingFleet(base, tracked, pins, receipt, models);
  const runtime = select(approved);
  assert.deepEqual(Object.keys(previous.assets).filter(url => !runtime.assets[url]).sort(), [...ae86Retired].sort());
  assert.equal(ae86Retired.reduce((sum, url) => sum + approved[url].size, 0), 49330230);
  assert.deepEqual(validateRelease(previous), previous);
  assert.notEqual(previous.id, runtime.id);
  for (const url of ae86Retired) {
    assert.deepEqual(previous.assets[url], approved[url]);
    assert.throws(() => resolveAssetUrl(url, { id:runtime.id, paths:runtime.assets }), /missing from release/);
    assert.equal(resolveAssetUrl(url, { id:previous.id, paths:previous.assets }), "/__staging-assets/" + previous.id + url);
    const missing = { ...approved };
    delete missing[url];
    assert.throws(() => select(missing), /AE86 source catalog/);
    const conflicts = sealRelease({ assets:{ ...tracked, [url]:{ ...approved[url], size:1 } } });
    assert.throws(() => sealStagingFleet(conflicts, tracked, approved, receipt, catalog), /conflicts/);
  }
  const packs = load("../scripts/staging-ae86-parts.json");
  assert.deepEqual(packs.map(p => p.url).sort(), ["mesa","pandem"].map(name =>
    "/models/vehicles/land/sports-cars/ae86-" + name + "/model.glb"));
  const hero = "/models/vehicles/land/sports-cars/ae86/model.glb";
  assert.equal(catalog.assets.ae86.model, hero);
  assert.deepEqual(runtime.assets[hero], tracked[hero]);
  assert.throws(() => select(approved, { assets:{ ...catalog.assets, ae86:catalog.assets.brz } }), /AE86 hero/);
  for (const { url, size, sha256 } of [{ url:hero, ...tracked[hero] }, ...packs]) {
    assert.deepEqual(runtime.assets[url], { size, sha256 });
    const missing = { ...approved };
    delete missing[url];
    assert.throws(() => select(missing), /AE86 hero/);
    for (const changed of [{ size:size + 1, sha256 }, { size, sha256:"0".repeat(64) }]) {
      assert.throws(() => select({ ...approved, [url]:changed }), url === hero ? /conflicts/ : /AE86 hero/);
    }
  }
});

test("fleet delivery probes verify active revision, ranges, full digest, and reject stale or partial bytes", async () => {
  const commit = "c".repeat(40), id = "a".repeat(64);
  const garage = "/__staging-assets/" + id + "/models/world/garage_special.glb";
  const metadata = async url => Response.json(url === "/review-build.json" ? {commit} : {model: garage});
  await verifyStagingRevision(commit, garage, metadata);
  await assert.rejects(verifyStagingRevision("d".repeat(40), garage, metadata), /revision/);
  await assert.rejects(verifyStagingRevision(commit, garage + "x", metadata), /revision/);
  const glb = Buffer.alloc(24);
  glb.write("glTF"); glb.writeUInt32LE(2, 4); glb.writeUInt32LE(glb.length, 8);
  glb.writeUInt32LE(4, 12); glb.write("JSON{}  ", 16);
  const pin = { ...deliveryModels[0], size: glb.length, sha256: createHash("sha256").update(glb).digest("hex") };
  function requestFor(scenario) {
    return async (url, options) => {
      assert.equal(url, "/__staging-assets/" + id + pin.url);
      assert.equal(options.redirect, "error");
      assert.equal(options.mode, "same-origin");
      assert.equal(options.credentials, "same-origin");
      assert.equal(options.cache, "no-store");
      if (options.headers?.Range === "bytes=0-19") {
        return new Response(glb.subarray(0,20), {
          status: 206, headers: { "Content-Range": "bytes 0-19/" + (scenario === "bad-range" ? 99 : glb.length),
            "Content-Length": "20" },
        });
      }
      const full = Buffer.from(glb);
      if (scenario === "corrupt") full[23] ^= 1;
      return new Response(full, { status: scenario === "partial" ? 206 : 200,
        headers: { "Content-Length": String(full.length) } });
    };
  }
  assert.deepEqual(await verifyStagingGlb(pin, id, requestFor("valid")), { size: glb.length, sha256: pin.sha256 });
  await assert.rejects(verifyStagingGlb(pin, id, requestFor("bad-range")), /Range request/);
  await assert.rejects(verifyStagingGlb(pin, id, requestFor("partial")), /Full request/);
  await assert.rejects(verifyStagingGlb(pin, id, requestFor("corrupt")), /SHA-256/);
});

test("the Ninja driving model is independently pinned and the 4K fleet source remains selected", () => {
  const release = stagingRelease();
  const source = JSON.parse(readFileSync(new URL("../scripts/pending-fleet.json", import.meta.url), "utf8"))
    .find(row => row.id === "review-kawasaki-ninja-cyberpunk");
  const models = JSON.parse(readFileSync(new URL("../scripts/staging-ninja-drive.json", import.meta.url), "utf8"));
  assert.equal(models.length, 1);
  const drive = models[0];
  assert.equal(source.url, "/models/staging-evaluation/vehicles/normalized/kawasaki-ninja-cyberpunk.glb");
  assert.equal(drive.url, "/models/staging-driving/kawasaki-ninja-cyberpunk-2k.glb");
  assert.deepEqual(release.assets[source.url], {
    size: 141721848, sha256: "025186e20adb714de26f63d9a39637f3103e4258bcb2edfe604fd452d4a7cfe7",
  });
  assert.deepEqual(release.assets[drive.url], {
    size: 53048624, sha256: "6ade644f8e5ee46adac04564bb07eb5b66af6597707541787507facad1e4e33a",
  });
  assert.notEqual(drive.sha256, source.sha256);
  assert.ok(drive.size < source.size);
});

test("Ninja frame comparison measures visible pixels, including alpha and silhouette changes", async () => {
  const { compareNinjaFrames } = await import("../src/assets/inspectNinjaDrive.ts");
  function frame(value, alpha) {
    const pixels = new Uint8Array(400);
    pixels.set([value, value, value, alpha]);
    return pixels;
  }
  const source = frame(40, 255);
  assert.deepEqual(compareNinjaFrames(source, frame(44, 253)), {
    source: 1, drive: 1, colorError: 4, alphaError: 2, maskError: 0, pass: true,
  });
  assert.equal(compareNinjaFrames(source, frame(45, 255)).pass, false);
  assert.equal(compareNinjaFrames(source, frame(40, 252)).pass, false);
  const missing = frame(40, 255);
  missing.set([0, 0, 0, 1], 4);
  const result = compareNinjaFrames(missing, source);
  assert.equal(result.maskError, .5);
  assert.equal(result.pass, false);
  assert.throws(() => compareNinjaFrames(source, frame(0, 0)), /Empty frame/);
  assert.throws(() => compareNinjaFrames(source, new Uint8Array(4)), /dimensions/);
});

test("fleet driving comparisons keep each approved source and its separate candidate pinned", async () => {
  const { fleetDrivingPlan } = await import("../src/assets/inspectFleetDriving.ts");
  const release = stagingRelease(), plan = fleetDrivingPlan();
  assert.equal(plan.length, 4);
  assert.equal(plan.reduce((n, item) => n + Object.keys(item.profile.resize).length, 0), 14);
  assert.deepEqual(plan.map(({ drive }) => [drive.size, drive.sha256]), [
    [11119012, "58e9b1e0c9d3c4d062c4be60dc558984db485c582f190b1b990289a18e9601bb"],
    [47179664, "39159d377d5df12493af2b49f110a80233adaf38b8b5f9855ff66deefad02283"],
    [49778228, "884cdef2778bb4dda03cfd5d7a5615e0983dc84759d00da21d7df58b2dcd1eb5"],
    [53066576, "27e656555f1993dbd114507a94ba7c86e351ce296bae53840bde9a0ffa1771ae"],
  ]);
  for (const { source, vehicle, drive } of plan) {
    assert.equal(vehicle.url, source.url);
    assert.equal(drive.url, "/models/staging-driving/" + source.url.split("/").at(-1).replace(".glb", "-2k.glb"));
    for (const { url, sha256, size } of [source, drive]) assert.deepEqual(release.assets[url], { sha256, size });
  }
  const { source, drive } = plan[0];
  assert.throws(() => fleetDrivingPlan([]), /Missing/);
  assert.throws(() => fleetDrivingPlan([drive, drive]), /duplicate/);
  assert.throws(() => fleetDrivingPlan([{ ...drive, url: source.url }]), /Unexpected/);
  assert.throws(() => fleetDrivingPlan([{ ...drive, sha256: source.sha256 }]), /pin/);
  assert.throws(() => fleetDrivingPlan([{ ...drive, size: source.size }]), /pin/);
});

test("fleet GLB checks isolate resized offsets while retaining geometry, small images and texture transforms", async () => {
  const { fleetGlbSignature } = await import("../src/assets/inspectFleetDriving.ts");
  const profile = { prefix: 4, first: 1, count: 2, resize: { 0: 4096 }, palette: 0 };
  // Synthetic GLB containing image header fields only. WebGL and real image
  // decoding are exercised separately on signed-in staging.
  function sample(candidate, { geometry = 1, small = 3, offset = 0, type = candidate ? 2 : 3,
      edge = candidate ? 2048 : 4096, width = edge, height = edge, jpeg = false, aliasOffset, layout = profile } = {}) {
    const n = candidate ? 36 : 44;
    const doc = {
      asset: { version: "2.0" }, buffers: [{ byteLength: n + 8 }],
      bufferViews: [
        { buffer: 0, byteLength: 4 },
        { buffer: 0, byteOffset: 4, byteLength: n },
        { buffer: 0, byteOffset: 4 + n, byteLength: 4 },
      ],
      images: [{ bufferView: 1, mimeType: jpeg ? "image/jpeg" : "image/png" }, { bufferView: 2, mimeType: "image/jpeg" }],
      textures: [{ source: 0 }],
      materials: [{ pbrMetallicRoughness: { baseColorTexture: {
        index: 0, extensions: { KHR_texture_transform: { offset: [offset, 0] } },
      } } }],
    };
    if (aliasOffset !== undefined) {
      doc.images[1].mimeType = "image/png";
      doc.images.push({ bufferView: 3, mimeType: "image/png" });
      doc.bufferViews.push({ ...doc.bufferViews[2], byteOffset: n + 4 + aliasOffset });
    }
    const text = JSON.stringify(doc), length = 4 * Math.ceil(text.length / 4);
    const bin = 28 + length, png = bin + 4;
    const bytes = Buffer.alloc(bin + 8 + n);
    bytes.write("glTF");
    bytes.writeUInt32LE(2, 4);
    bytes.writeUInt32LE(bytes.length, 8);
    bytes.writeUInt32LE(length, 12);
    bytes.write("JSON", 16);
    bytes.write(text.padEnd(length), 20);
    bytes.writeUInt32LE(8 + n, bin - 8);
    bytes.write("BIN", bin - 4);
    bytes[bin] = geometry;
    if (jpeg) {
      // Progressive source, baseline candidate, with one metadata segment.
      bytes.set([255, 216, 255, 225, 0, 4, 0, 0, 255, candidate ? 192 : 194, 0, 17, 8], png);
      bytes.writeUInt16BE(height, png + 13);
      bytes.writeUInt16BE(width, png + 15);
      bytes[png + 17] = 3;
    } else {
      bytes.writeUInt32BE(0x89504e47, png);
      bytes.writeUInt32BE(0x0d0a1a0a, png + 4);
      bytes.write("IHDR", png + 12);
      bytes.writeUInt32BE(width, png + 16);
      bytes.writeUInt32BE(height, png + 20);
      bytes[png + 25] = type;
    }
    bytes[png + n] = small;
    return fleetGlbSignature(bytes.buffer, layout, candidate);
  }
  const shared = { ...profile, count: 3, target: 1024, aliases: { 2: 1 } };
  assert.deepEqual(await sample(false, { layout: shared, aliasOffset: 0 }),
    await sample(true, { layout: shared, aliasOffset: 0, edge: 1024 }));
  await assert.rejects(sample(true, { layout: shared, aliasOffset: 0 }), /dimensions/);
  await assert.rejects(sample(false, { layout: shared, aliasOffset: -4 }), /shared PNG/);
  await assert.rejects(sample(false, { layout: { ...shared, aliases: {} }, aliasOffset: 0 }), /image range/);
  const baseline = await sample(false);
  assert.deepEqual(await sample(true), baseline);
  assert.deepEqual(await sample(true, { type: 3 }), baseline);
  assert.notEqual((await sample(true, { geometry: 2 })).geometry, baseline.geometry);
  assert.notEqual((await sample(true, { small: 4 })).retained, baseline.retained);
  assert.notEqual((await sample(true, { offset: .5 })).layout, baseline.layout);
  await assert.rejects(sample(true, { edge: 1024 }), /dimensions/);
  await assert.rejects(sample(true, { type: 6 }), /color type/);
  const rectangle = { ...profile, palette: undefined, blends: [0], resize: { 0: [1600, 3200] } };
  assert.deepEqual(await sample(false, { layout: rectangle, width: 1600, height: 3200, type: 6 }),
    await sample(true, { layout: rectangle, width: 1024, height: 2048, type: 6 }));
  await assert.rejects(sample(true, { layout: rectangle, type: 6 }), /PNG dimensions/);
  const jpeg = { jpeg: true, layout: { ...profile, palette: undefined, jpeg: [0] } };
  assert.deepEqual(await sample(false, jpeg), await sample(true, jpeg));
  await assert.rejects(sample(true, { ...jpeg, edge: 4096 }), /JPEG dimensions/);
  await assert.rejects(sample(true, { ...jpeg, jpeg: false }), /JPEG dimensions/);
});

test("every driving view must pass geometry, RGB, alpha and mask limits independently", async () => {
  const { compareFleetViews } = await import("../src/assets/inspectFleetDriving.ts");
  const view = (value = 0, alpha = 255, edge = 0) => ({
    pixels: Uint8Array.of(value, value, value, alpha, 0, 0, 0, edge), triangles: 12, calls: 3,
  });
  const baseline = [view(), view(), view()];
  const check = v => compareFleetViews(baseline, [view(), view(), v]);
  assert.deepEqual(check(view(4, 253)), { pass: true, rgb: 4, alpha: 2, mask: 0 });
  assert.equal(check(view(5)).pass, false);
  assert.equal(check(view(0, 252)).pass, false);
  assert.equal(check(view(0, 255, 1)).pass, false);
  assert.throws(() => check({ ...view(), triangles: 10 }), /Draw counts/);
  assert.throws(() => compareFleetViews(baseline, baseline.slice(1)), /Incomplete/);
});

test("the three detail candidates are independently registered and isolated from the previous driving set", async () => {
  const { fleetDetailPlan, fleetDrivingPlan } = await import("../src/assets/inspectFleetDriving.ts");
  const release = stagingRelease(), jobs = fleetDetailPlan();
  const approved = approvedPrivateAssets();
  assert.deepEqual(jobs.map(({ profile, drive }) => [profile.slug, drive.size, drive.sha256]), [
    ["kawasaki-ninja-zx-6r", 12572380, "903657da84b3acab616ac965e2af8c8172031d4afbc827659fed9b6a9d9b3b2b"],
    ["corvette-stingray-harlows", 17618792, "b47183b646accf965636932300077411c95c165bf7a12f3322f767c5dbf3c438"],
    ["trueno-ae86-project-d", 4819904, "bc078d8f3495fbfd1da7d5ddca5f9d1fa2a83fc2943c7dfcf5ab78a5cfdb1fb0"],
  ]);
  assert.equal(jobs.reduce((n, j) => n + Object.keys(j.profile.resize).length, 0), 20);
  assert.equal(jobs.reduce((n, j) => n + j.profile.count, 0), 68);
  for (const { vehicle, drive, source } of jobs) {
    assert.equal(vehicle.url, source.url);
    assert.equal(drive.url, "/models/staging-driving/" + source.url.split("/").at(-1).replace(".glb", "-2k.glb"));
    for (const { url, sha256, size } of [source, drive]) {
      assert.deepEqual(approved[url], { sha256, size });
      if (vehicle.id === "review-trueno-ae86-project-d") assert.equal(release.assets[url], undefined);
      else assert.deepEqual(release.assets[url], { sha256, size });
    }
    assert.throws(() => fleetDrivingPlan([drive]), /Unexpected/);
  }
  assert.throws(() => fleetDetailPlan([fleetDrivingPlan()[0].drive]), /Unexpected/);
});

test("fleet detail respects alpha cutoffs and requires distinct motorcycle axles", async () => {
  const { checkFleetAlpha, checkFleetHubs } = await import("../src/assets/inspectFleetDriving.ts");
  const cutout = { alphaTest: .5, transparent: false, depthWrite: true };
  checkFleetAlpha(cutout, "MASK");
  checkFleetAlpha({ ...cutout, alphaTest: .7 }, "MASK", .7);
  checkFleetAlpha({ ...cutout, alphaTest: 0 }, "OPAQUE");
  checkFleetAlpha({ alphaTest: 0, transparent: true, depthWrite: false }, "BLEND");
  assert.throws(() => checkFleetAlpha(cutout, "BLEND"), /Alpha binding/);
  assert.throws(() => checkFleetAlpha({ ...cutout, alphaTest: 0 }, "MASK"), /Alpha binding/);
  assert.throws(() => checkFleetAlpha(cutout, "MASK", .6), /Alpha binding/);
  const hub = (steers, left = false) => ({ definition: { left, steers }, spin: { children: [{}] } });
  const bike = [hub(true), hub(false)];
  checkFleetHubs(bike, true);
  checkFleetHubs([...bike, hub(true, true), hub(false, true)], false);
  assert.throws(() => checkFleetHubs(bike, false), /steering/);
  assert.throws(() => checkFleetHubs([hub(false), hub(false, true)], true), /steering/);
  assert.throws(() => checkFleetHubs([hub(true), { ...hub(false), spin: { children: [] } }], true), /steering/);
});

test("selective road textures keep separate source models, lamp images and reviewed driving pins", async () => {
  const { fleetRoadPlan, fleetDetailPlan, fleetDrivingPlan } = await import("../src/assets/inspectFleetDriving.ts");
  const release = stagingRelease(), jobs = fleetRoadPlan();
  assert.deepEqual(jobs.map(({ profile }) => [profile.slug, Object.keys(profile.resize).map(Number)]), [
    ["bmw-m3-e46-m2-motoring", [5]],
    ["wrx-sti-spec-c", [0]],
    ["civic-ek9-spoon", [10]],
    ["wrangler-rubicon-4xe-2024", [14, 25]],
    ["wrangler-sport-s-1941-2025", [56]],
  ]);
  for (const { vehicle, profile, source, drive } of jobs) {
    assert.equal(vehicle.url, source.url);
    assert.equal(profile.target, 1024);
    assert.equal(drive.url, "/models/staging-driving/" + profile.slug + "-1k.glb");
    for (const { url, sha256, size } of [source, drive]) assert.deepEqual(release.assets[url], { sha256, size });
    assert.throws(() => fleetDetailPlan([drive]), /Unexpected/);
    assert.throws(() => fleetDrivingPlan([drive]), /Unexpected/);
  }
  assert.throws(() => fleetRoadPlan([jobs[0].drive, jobs[0].drive]), /duplicate/);
  assert.throws(() => fleetRoadPlan([fleetDetailPlan()[0].drive]), /Unexpected/);
});

test("the staging comparison loads the production lamp renderer without starting the client", async () => {
  const { prepareReviewLampDraw } = await import("../src/vehicles/tools/reviewLampDraw.ts");
  const { Group } = await import("three");
  assert.equal(prepareReviewLampDraw("review-unknown", new Group()), undefined);
  assert.equal(prepareReviewLampDraw("review-wrx-sti-spec-c", new Group()), undefined);
});

// Inventory for this pull request. Report tracked paths and sizes only.
if (process.env.GITHUB_EVENT_NAME === "pull_request") {
  const { execFileSync } = await import("node:child_process");
  const { root } = await import("../scripts/staging-release.mjs");
  const { basename } = await import("node:path");
  const git = (...args) => execFileSync("git", args, {cwd:root,encoding:"utf8",maxBuffer:10_000_000}).split("\0").filter(Boolean);
  const paths = git("ls-files","-z");
  const report = (label, names) => console.log("Inventory", label, JSON.stringify(names));
  const scripts = paths.filter(f => /^(frontend\/)?scripts\/.*\.(mjs|mts|js|sh|py)$/.test(f));
  const icons = paths.filter(f => /^frontend\/public\/images\/[^/]+\.(svg|png|webp|mp4|jpg)$/.test(f));
  const used = new Set(), mentions = [], headers = [], dynamic = [], research = [], linked = new Set();
  const baseline = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH)).pull_request.base.sha;
  let retired = [];
  try {
    retired = git("diff","--diff-filter=D","--name-only","-z",baseline,"HEAD");
  } catch { /* The separate build job uses a single commit checkout. */ }
  const names = retired.map(f => f.includes("README") || f.endsWith("manifest.json") ? f.replace(/^frontend\/public/,"") : basename(f));
  const marks = retired.filter(f => f.endsWith(".jpg")).map(f => basename(f).split(".")[0].replace(/[0-9]+$/,"").toLowerCase());
  const content = paths.filter(f => /\.(?:[cm]?[jt]sx?|rs|sh|ps1|py|cmd|css|html|svg|gltf|json|toml|md|txt|ya?ml|csv)$/.test(f));
  for (const file of content) {
    const value = readFileSync(join(root,file),"utf8");
    const lower = value.toLowerCase();
    if (marks.some(mark => mark && lower.includes(mark))) mentions.push(file);
    if ((/\b(?:research\w*|canbus|can[ _-]bus|candump|socketcan)\b/i.test(value) || /\bCAN\b/.test(value))
        && !/\.json$/.test(file)) research.push(file);
    if (/\.(?:[cm]?[jt]sx?|rs|sh|py|css|html|svg)$/.test(file) &&
        /(?:@company|@author|@organization|\b(?:copyright|sponsor(?:ed)?|corporation|affiliation|incorporated|prepared for|developed (?:by|for)|department of|university|avenlab\b(?![-._/:])|llc)\b)/i.test(value.slice(0,1300))) headers.push(file);
    const refs = names.filter(n => value.includes(n));
    if (refs.length) report("deleted-ref", [file, refs.filter(n => /[a-z]{5}/.test(n))]);
    if (/\/images\/[^"'\n ]{0,70}(?:\$\{|["']\s*\+)|\$\{[^}]{1,60}\}\.svg/.test(value)) dynamic.push(file);
    for (const m of value.matchAll(/[a-z0-9_.-]+\.(?:mjs|mts|py|js|sh)\b/gi)) if (m[0] !== basename(file)) linked.add(m[0]);
    if (!file.endsWith(".svg") && !file.includes("/tests/") && !file.endsWith(".md") && !file.endsWith(".yml")) {
      for (const m of value.matchAll(/[a-z0-9_.-]+\.(?:png|svg|jpg|webp|mp4|mp3)\b/gi)) used.add(m[0]);
    }
  }
  report("totals", [paths.length, content.length, retired.length, scripts.length]);
  report("marks", mentions);
  report("headers", headers);
  report("topic", research);
  report("dynamic", dynamic);
  report("loose", icons.filter(f => !used.has(basename(f))).map(basename => basename.split("/").pop()));
  report("unlinked",scripts.filter(f => !linked.has(basename(f)) && !f.includes("test") && !f.includes("/lib/")).map(f => f.split("/").pop()));
  await import("./game-boundary.test.mjs");
}

import { createHash } from "node:crypto";
import { once } from "node:events";
import { readFileSync, mkdirSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import test from "node:test";
import { resolveAssetUrl } from "../src/assets/assetPaths.ts";
import { deliveryModels, verifyStagingGlb, verifyStagingRevision } from "../src/assets/fleetDeliveryCheck.ts";
import { collectApprovedPrivateAssets, sealRelease, validateRelease, stagingRelease, sealStagingFleet, trackedAssets } from "../scripts/staging-release.mjs";
import { checkPrebuiltColliders } from "../scripts/prebuilt-colliders.mjs";
import { assetGateway } from "../../deploy/staging-assets/gateway.mjs";
import { checkDependencies, reusableVerifiedObject, verifyObject, verifyStoredObject } from "../../deploy/staging-assets/verify-release.mjs";
import { signedObjectReader, storageKey } from "../../deploy/staging-assets/object-store.mjs";

import { addPiece, emptyLayout, parseLayout, pieceById } from "../src/worldBuilder/document/layoutDocument.ts";

import { stagingScenery } from "../src/worldBuilder/props/stagingScenery.ts";
import { marinaCollectionEnabled } from "../src/vehicles/marinaCollection.ts";
import { stagingTestVehicles } from "../src/vehicles/stagingTestVehicles.ts";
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
  assert.equal(stagingTestVehicles.filter(vehicle => vehicle.motion === "ground").length, 15);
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

test("the 96 World Builder and 37 normalized fleet models are addressable in the private staging release", () => {
  const release = stagingRelease();
  const catalog = JSON.parse(readFileSync(new URL("../scripts/staging-world-models.json", import.meta.url), "utf8"));
  const prefix = "/models/staging-evaluation/";
  const vehicles = JSON.parse(readFileSync(new URL("../scripts/pending-fleet.json", import.meta.url), "utf8"));
  assert.equal(vehicles.length, 37);
  assert.equal(new Set(vehicles.map(item => item.sha256)).size, 37);
  assert.ok(vehicles.every(item => item.url.startsWith(prefix + "vehicles/normalized/")));
  const evaluation = [...catalog, ...vehicles];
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
  assert.deepEqual(runtime.assets, { ...previous.assets, [mini]: receipt.derived });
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
    size: 141501840, sha256: "91aa141131eb53269b8aa7931f9860fe821a9a5024a636e7424f1e50ad9de7a9",
  });
  assert.deepEqual(release.assets[drive.url], {
    size: 49684852, sha256: "cba431add890a0ae5befd1c30199053575ff9fa71d1bc9893f2ebed20482e512",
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

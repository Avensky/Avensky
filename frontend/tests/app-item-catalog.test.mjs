import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { appItemCatalog, appItem, appItemAvailability, auditAppItemCatalog, searchAppItems } from "../src/assets/appItemCatalog.ts";
import { PIECES } from "../src/worldBuilder/document/layoutDocument.ts";
import { garageWorkshopAssets } from "../src/worldBuilder/models/garageWorkshop.ts";
import { shopModels } from "../src/game/preview/garageShop.ts";
import { SURFACE_FINISH_CATALOG } from "../src/assets/surfaceFinishCatalog.ts";
import { kitAsset } from "../src/worldBuilder/mapKit/catalog.ts";
import { stagingSceneryFor } from "../src/worldBuilder/props/stagingScenery.ts";
import { CORNER_HOTEL_ASSET_IDS, cornerHotelDescriptor, cornerHotelRequiredModels } from "../src/worldBuilder/models/cornerHotelAccess.ts";

test("every world piece, garage item, base fixture and applicable finish is represented once", () => {
  const entries = appItemCatalog(), world = searchAppItems("", { kind: "object", context: "world-layout" });
  assert.deepEqual(world.map(item => item.id).sort(), PIECES.map(piece => piece.id).sort());
  assert.equal(new Set(entries.map(item => item.id)).size, entries.length);
  assert.equal(entries.filter(item => item.id.startsWith("garage-fixture:")).length, 6);
  assert.equal(searchAppItems("", { kind: "finish" }).length, SURFACE_FINISH_CATALOG.length);
  for (const code of shopModels.keys()) assert.equal(entries.filter(item => item.kind === "object" && item.bindings.some(binding => binding.context === "personal-garage" && binding.reference === String(code))).length, 1, String(code));
  const audit = auditAppItemCatalog();
  assert.deepEqual(audit.issues, []);
});

test("workshop entries preserve both save bindings and distinguish world physics from garage placement footprints", () => {
  for (const asset of garageWorkshopAssets) {
    const entry = appItem("prefab-" + asset.id);
    assert.deepEqual(entry.bindings, [
      { context: "world-layout", reference: entry.id, collision: "authored-proxy" },
      { context: "personal-garage", reference: String(asset.shop_code), collision: "placement-footprint" },
    ]);
    assert.deepEqual(entry.sizeM, shopModels.get(asset.shop_code).size);
    assert.equal(appItem("garage-shop:" + asset.shop_code), entry, "legacy catalog alias resolves without a duplicate row");
  }
});

test("existing source-node aliases keep both contexts and composite display lifts keep distinct identities", () => {
  const audit = auditAppItemCatalog();
  assert.equal(audit.counts.sharedSourceItems, 101);
  assert.equal(audit.counts.sharedWorkshopItems, 19);
  assert.equal(audit.counts.sharedInteriorFurnitureItems, 16);
  assert.equal(audit.counts.restrictedInteriorFurnitureItems, 6);
  // Roundabout tooling adds planting, park and industrial pieces. Keep
  // the shared-source counts fixed and verify the new groups independently.
  assert.equal(audit.counts.entries, 1120);
  for (const id of ["works-access-ladder", "park-monkey-bars", "park-slide",
    "park-big-top", "plant-hedge-row", "plant-bed"]) {
    assert.equal(appItem(id)?.id, id);
  }
  const house = appItemCatalog().filter(entry => entry.id.startsWith("prefab-modern16-"));
  assert.equal(house.length, 13);
  assert.ok(house.every(entry => entry.requiredAssets.includes("/models/interiors/modern-homes/House16.glb")));
  for (const [code, model] of shopModels) {
    const entry = appItem("garage-shop:" + code);
    assert.ok(entry, "lookup alias for " + code);
    assert.equal(entry.bindings.filter(binding => binding.context === "personal-garage" && binding.reference === String(code)).length, 1);
    if (model.displayLift) {
      assert.equal(entry.id, "garage-shop:" + code);
      assert.ok(entry.artId.startsWith("garage-display-lift:"));
    }
  }
  const source = appItem("stage-prop-100");
  assert.equal(appItem("garage-shop:100"), source);
  assert.equal(source.bindings.find(binding => binding.context === "world-layout").collision, "authored-parts");
  assert.equal(source.bindings.find(binding => binding.context === "personal-garage").collision, "placement-footprint");
});

test("all registered bindings can report availability and procedural trees have no undefined dependency", () => {
  const entries = appItemCatalog();
  const installedLocalPieces = new Set(entries.filter(entry => entry.localPack).flatMap(entry => entry.bindings.map(binding => binding.reference)));
  const verifiedCollisionHashes = new Set(entries.flatMap(entry => entry.privateCollision ? [entry.privateCollision.sha256] : []));
  for (const entry of entries) {
    for (const path of [...entry.requiredAssets, ...entry.optionalAssets, ...(entry.alternativeAssets ?? []).flat()]) {
      assert.equal(typeof path, "string", entry.id);
      assert.ok(path.startsWith("/") || path.startsWith("local:"), entry.id);
    }
    for (const binding of entry.bindings) {
      assert.doesNotThrow(() => appItemAvailability(entry, binding.context), entry.id);
      const available = appItemAvailability(entry, binding.context, { hasAsset: () => true, installedLocalPieces, verifiedCollisionHashes });
      assert.equal(available.status, entry.privateCollision?.active === false ? "activation-pending" : "available", entry.id);
    }
  }
  for (const id of ["stage-tree-pine-torrey", "stage-tree-pine-torrey-bluff"]) {
    const entry = appItem(id);
    assert.deepEqual(entry.requiredAssets, []);
    assert.equal(entry.artId, "prefab:" + id);
    assert.equal(appItemAvailability(entry, "world-layout").status, "available");
  }
});

test("external glTF resources, fixed kit levels and alternate scenery sources have separate delivery checks", () => {
  for (const [code, expectedCount] of [[1001, 5], [1002, 4], [1003, 5]]) {
    const item = appItem("garage-shop:" + code);
    assert.equal(item.requiredAssets.length, expectedCount);
    const geometry = item.requiredAssets.find(path => path.endsWith(".bin"));
    const texture = item.requiredAssets.find(path => path.endsWith(".jpg"));
    assert.ok(geometry); assert.ok(texture);
    for (const missing of [geometry, texture]) {
      const availability = appItemAvailability(item, "personal-garage", { hasAsset: path => path !== missing });
      assert.equal(availability.status, "missing-assets");
      assert.deepEqual(availability.missingAssets, [missing]);
    }
  }
  const kit = appItemCatalog().find(item => kitAsset(item.id));
  const source = kitAsset(kit.id);
  for (const file of [...source.lodFiles, source.collisionFile]) {
    assert.ok(kit.requiredAssets.includes("/models/roads/" + file));
  }
  const scenery = appItem("stage-tree-fir-1"), urls = stagingSceneryFor(scenery.id).urls;
  assert.deepEqual(scenery.alternativeAssets, [urls]);
  assert.equal(appItemAvailability(scenery, "world-layout").status, "delivery-unverified");
  assert.equal(appItemAvailability(scenery, "world-layout", { hasAsset: path => path === urls.at(-1) }).status, "available");
  assert.equal(appItemAvailability(scenery, "world-layout", { hasAsset: () => false }).status, "missing-assets");
  const unknown = { ...scenery, dependencyStatus: "unverified" };
  assert.equal(appItemAvailability(unknown, "world-layout", { hasAsset: () => true }).status, "dependencies-unverified");
});

test("source registration never substitutes for installed delivery or context compatibility", () => {
  const entry = appItem("prefab-" + garageWorkshopAssets[0].id);
  assert.equal(appItemAvailability(entry, "world-layout").status, "delivery-unverified");
  assert.deepEqual(appItemAvailability(entry, "world-layout", { hasAsset: () => false }).missingAssets, entry.requiredAssets);
  assert.equal(appItemAvailability(entry, "personal-garage", { hasAsset: () => true }).status, "available");
  assert.equal(appItemAvailability(appItem("wall"), "personal-garage").status, "unsupported-context");
  const local = appItemCatalog().find(item => item.localPack);
  assert.ok(local);
  assert.equal(appItemAvailability(local, "world-layout").status, "needs-local-pack");
  assert.equal(appItemAvailability(local, "world-layout", { installedLocalPieces: new Set([local.id]) }).status, "available");
  const bad = { ...entry, bindings: [{ context: "world-layout", reference: entry.id, collision: "missing" }] };
  assert.equal(appItemAvailability(bad, "world-layout", { hasAsset: () => true }).status, "needs-collider");
});

test("finishes inherit host collision, retain working fallbacks and reject unsupported targets", () => {
  for (const target of ["wall", "floor", "ceiling"]) assert.equal(searchAppItems("", { context: "world-layout", kind: "finish", target }).length, 7);
  const wood = appItem("finish:wood");
  assert.equal(wood.bindings[0].collision, "inherit-host");
  assert.equal(wood.requiredAssets.length, 0);
  assert.equal(wood.optionalAssets.length, 1);
  assert.equal(appItemAvailability(wood, "world-layout", { hasAsset: () => false, target: "floor" }).status, "available");
  assert.equal(appItemAvailability(wood, "personal-garage").status, "unsupported-context");
  assert.equal(appItemAvailability(appItem("finish:garage-metal"), "personal-garage", { target: "wall" }).status, "unsupported-context");
  assert.deepEqual(searchAppItems("metal cabinet").map(item => item.label), ["Metal cabinet"]);
});

test("externally stored collision stays separate from missing collision and requires its exact verified revision", () => {
  const mall = appItem("prefab-shopping-mall-galleria");
  assert.equal(mall.bindings[0].collision, "private-catalog");
  assert.ok(mall.requiredAssets.includes(mall.privateCollision.url));
  const active = { ...mall, privateCollision: { ...mall.privateCollision, active: true } };
  const inactive = { ...mall, privateCollision: { ...mall.privateCollision, active: false } };
  assert.equal(appItemAvailability(inactive, "world-layout", { hasAsset: () => true }).status, "activation-pending");
  assert.equal(appItemAvailability(active, "world-layout", { hasAsset: () => true }).status, "collision-unverified");
  assert.equal(appItemAvailability(active, "world-layout", { hasAsset: () => true, verifiedCollisionHashes: new Set(["wrong"]) }).status, "collision-unverified");
  assert.equal(appItemAvailability(active, "world-layout", { hasAsset: () => true, verifiedCollisionHashes: new Set([mall.privateCollision.sha256]) }).status, "available");
  assert.equal(appItemAvailability(active, "world-layout", { hasAsset: url => url !== mall.privateCollision.url, verifiedCollisionHashes: new Set([mall.privateCollision.sha256]) }).status, "missing-assets");
});

test("Corner Hotel inventory declares pending private collision and the complete runtime dependency boundary", () => {
  const collision = cornerHotelDescriptor.collision;
  const required = [...cornerHotelRequiredModels.map(asset => asset.lods[0].url), collision.url];
  assert.equal(new Set(required).size, 17);
  for (const id of CORNER_HOTEL_ASSET_IDS) {
    const entry = appItem("prefab-" + id);
    assert.deepEqual(entry.bindings, [{ context: "world-layout", reference: entry.id, collision: "private-catalog" }]);
    assert.deepEqual(new Set(entry.requiredAssets), new Set(required));
    assert.deepEqual(entry.privateCollision, { sha256: collision.sha256, url: collision.url, active: false });
    const verifiedCollisionHashes = new Set([collision.sha256]);
    assert.equal(appItemAvailability(entry, "world-layout", { hasAsset: () => true, verifiedCollisionHashes }).status,
      "activation-pending", "registered metadata must not activate the candidate");
    assert.equal(appItemAvailability(entry, "personal-garage", { hasAsset: () => true, verifiedCollisionHashes }).status,
      "unsupported-context");
    const active = { ...entry, privateCollision: { ...entry.privateCollision, active: true } };
    for (const missing of required) {
      const result = appItemAvailability(active, "world-layout", { hasAsset: url => url !== missing, verifiedCollisionHashes });
      assert.equal(result.status, "missing-assets");
      assert.deepEqual(result.missingAssets, [missing]);
    }
    assert.equal(appItemAvailability(active, "world-layout", { hasAsset: () => true }).status, "collision-unverified");
    assert.equal(appItemAvailability(active, "world-layout", { hasAsset: () => true, verifiedCollisionHashes: new Set(["wrong"]) }).status,
      "collision-unverified");
    assert.equal(appItemAvailability(active, "world-layout", { hasAsset: () => true, verifiedCollisionHashes }).status, "available");
  }
});

test("CLI exports the same shared metadata and fails invalid requests", () => {
  const script = fileURLToPath(new URL("../../scripts/app-item-catalog.mjs", import.meta.url));
  const run = (...args) => JSON.parse(execFileSync(process.execPath, [script, ...args], { encoding: "utf8" }));
  const result = run("--kind", "finish", "--context", "world-layout", "--target", "floor");
  assert.equal(result.count, 7);
  assert.ok(result.records.every(item => item.availability.status === "available"));
  assert.deepEqual(run("--check"), auditAppItemCatalog());
  assert.throws(() => run("--context", "unknown"));
  assert.throws(() => run("--id", "not-registered"));
});

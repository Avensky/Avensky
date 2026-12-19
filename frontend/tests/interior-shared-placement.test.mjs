import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Box3, BoxGeometry, Group, Mesh, MeshBasicMaterial, Vector3 } from "three";
import { appItem, appItemAvailability, searchAppItems } from "../src/assets/appItemCatalog.ts";
import { garageInteriorFurniture, interiorFurnitureItems } from "../src/assets/interiorFurnitureCatalog.ts";
import { garageShopModel } from "../src/game/preview/garageShopModel.ts";
import { isShopId, shopModels } from "../src/game/preview/garageShop.ts";
import { DEFAULT_GARAGE_LAYOUT, findGarageSpace, garagePose, garagePropFootprint, placeGarageObject, validateGarageRoomLayout } from "../src/game/preview/garageServiceLayout.ts";
import { addPiece, emptyLayout, layoutJSON, parseLayoutText, pieceById, updatePiece } from "../src/worldBuilder/document/layoutDocument.ts";
import { modelAsset } from "../src/worldBuilder/models/modelCatalog.ts";
import { inspectionCatalog } from "../src/worldBuilder/panels/inspectionCatalog.ts";

const releases = new Map(["staging-gray-house.json", "staging-loft-interior-13.json"].flatMap(name =>
  JSON.parse(readFileSync(new URL("../scripts/" + name, import.meta.url), "utf8")).map(entry => [entry.url, entry])));

test("all 22 interior identities retain exact model revisions, world collision policy and explicit placement support", () => {
  assert.equal(interiorFurnitureItems.length, 22);
  assert.equal(garageInteriorFurniture.length, 16);
  assert.equal(new Set(interiorFurnitureItems.map(item => item.id)).size, 22);
  for (const item of interiorFurnitureItems) {
    const asset = modelAsset(item.id), piece = pieceById(item.worldPieceId), shared = appItem(item.worldPieceId);
    const lod = asset.lods.find(lod => lod.lod === 0);
    assert.equal(piece.model.asset, item.id);
    assert.deepEqual(item.sizeM, asset.size);
    assert.deepEqual(item.source, { url: lod.url, sha256: lod.sha256 });
    assert.equal(releases.get(lod.url).sha256, item.source.sha256, item.id);
    assert.equal(shared.artId, "sha256:" + item.source.sha256);
    assert.equal(shared.bindings[0].collision, item.worldCollision);
    assert.equal(shared.placementSupport, item.support);
    assert.ok(shared.requiredAssets.includes(item.source.url));
    if (item.worldCollision === "intentional-none") {
      assert.equal(item.id, "loft13-rug");
      assert.equal(piece.solid, false);
      assert.deepEqual(asset.colliders, []);
    } else {
      assert.equal(item.worldCollision, "authored-proxy", "single/compound body boxes are not exact render-mesh collision");
      assert.ok(asset.colliders.length > 0, item.id);
      assert.ok(asset.colliders.every(shape => shape.vertices.length && shape.indices.length));
    }
  }
  assert.equal(appItem("prefab-loft13-shell").bindings.length, 1, "architecture remains world-only");
});

test("16 floor objects share world and garage identities while absent private bytes stay unavailable", () => {
  for (const item of garageInteriorFurniture) {
    const code = item.garage.code, shop = shopModels.get(code), shared = appItem(item.worldPieceId);
    assert.equal(item.support, "floor");
    assert.equal(shop.normalization, "authored-meters");
    assert.equal(shop.url, item.source.url);
    assert.deepEqual(shop.size, item.sizeM);
    assert.ok(isShopId(`shop-${code}-1`));
    assert.equal(appItem("garage-shop:" + code), shared);
    assert.deepEqual(shared.bindings, [
      { context: "world-layout", reference: item.worldPieceId, collision: item.worldCollision },
      { context: "personal-garage", reference: String(code), collision: "placement-footprint" },
    ]);
    for (const context of ["personal-garage", "world-layout"]) {
      assert.equal(appItemAvailability(shared, context).status, "delivery-unverified");
      assert.deepEqual(appItemAvailability(shared, context, { hasAsset: () => false }), {
        status: "missing-assets", missingAssets: [item.source.url],
        collision: context === "personal-garage" ? "placement-footprint" : item.worldCollision,
      });
    }
  }
});

test("mounting and rug layering restrictions remain visible and cannot bypass the floor-only save contract", () => {
  const restricted = interiorFurnitureItems.filter(item => item.garage.reason);
  const garage = new Set(searchAppItems("", { context: "personal-garage" }).map(item => item.id));
  const inspected = inspectionCatalog(interiorFurnitureItems.map(item => modelAsset(item.id)), [], () => false, false);
  assert.equal(restricted.length, 6);
  for (const item of restricted) {
    const shared = appItem(item.worldPieceId);
    assert.equal(garage.has(shared.id), false);
    assert.equal(shared.bindings.length, 1);
    assert.deepEqual(appItemAvailability(shared, "personal-garage", { hasAsset: () => true }), {
      status: "unsupported-context", missingAssets: [], reason: item.garage.reason,
    });
    assert.ok(inspected.find(entry => entry.id === item.worldPieceId).description.includes(item.garage.reason));
  }
  const placed = findGarageSpace(DEFAULT_GARAGE_LAYOUT, garageInteriorFurniture[0].garage.code, () => false);
  const pose = garagePose(placed.layout, placed.id);
  assert.equal(validateGarageRoomLayout(placeGarageObject(placed.layout, placed.id, { ...pose, y: 1 })), false);
});

test("garage placement retains metre geometry and immutable resources without stretching a bounding-box mismatch", () => {
  const scene = new Group(), parent = new Group(), geometry = new BoxGeometry(.8, .61, 1.6);
  const material = new MeshBasicMaterial(), mesh = new Mesh(geometry, material);
  scene.position.set(2.5, -3, 8); parent.position.set(-.2, .03, .5);
  mesh.position.set(.15, .32, -.1); parent.add(mesh); scene.add(parent);
  const original = new Box3().setFromObject(scene, true), originalSize = original.getSize(new Vector3());
  const model = shopModels.get(1304);
  const a = garageShopModel({ scene }, model), b = garageShopModel({ scene }, model);
  const bounds = new Box3().setFromObject(a, true);
  assert.ok(bounds.getSize(new Vector3()).distanceTo(originalSize) < 1e-6, "no per-axis rescaling to catalog footprint");
  assert.ok(bounds.getCenter(new Vector3()).distanceTo(new Vector3(0, originalSize.y / 2, 0)) < 1e-6);
  assert.deepEqual(a.scale.toArray(), [1, 1, 1]);
  let copyA, copyB;
  a.traverse(object => { if (object.isMesh) copyA = object; });
  b.traverse(object => { if (object.isMesh) copyB = object; });
  assert.notEqual(copyA, copyB);
  assert.equal(copyA.geometry, geometry); assert.equal(copyB.material, material);
  assert.equal(mesh.parent, parent); assert.equal(parent.parent, scene);
  geometry.dispose(); material.dispose();
});

test("every shared furniture copy survives both placement formats and keeps its original world collision revision", () => {
  for (const item of garageInteriorFurniture) {
    const first = findGarageSpace(DEFAULT_GARAGE_LAYOUT, item.garage.code, () => false);
    assert.ok(first, item.id);
    const restored = JSON.parse(JSON.stringify(first.layout));
    assert.ok(validateGarageRoomLayout(restored), item.id);
    const pose = garagePose(restored, first.id), footprint = garagePropFootprint(first.id, pose);
    assert.deepEqual([footprint.x, footprint.z, footprint.yaw], [pose.x, pose.z, pose.yaw]);
    assert.equal(footprint.halfWidth, Math.max(item.sizeM[0], .18) / 2);
    assert.equal(footprint.halfLength, Math.max(item.sizeM[2], .18) / 2);
    let doc = addPiece(emptyLayout("shared_furniture_review"), item.worldPieceId, [11, 3, -7], 90);
    const original = doc.objects[0].model;
    doc = updatePiece(doc, doc.objects[0].id, { size: item.sizeM.map(size => size * 1.1) });
    const [object] = parseLayoutText(layoutJSON(doc)).objects;
    assert.deepEqual(object.position, [11, 3, -7]);
    assert.equal(object.yaw, 90);
    assert.deepEqual(object.model, original);
    assert.equal(object.model.source_sha256, item.source.sha256);
    assert.ok(object.model.collision.walls);
    assert.equal(JSON.stringify(restored).includes(".glb"), false, "account saves contain IDs and poses only");
  }
});

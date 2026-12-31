import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { Box3, BoxGeometry, Group, Mesh, MeshBasicMaterial, SphereGeometry, Vector3 } from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import { garageCategories, isShopId, shopModels } from "../src/game/preview/garageShop.ts";
import { garageShopModel } from "../src/game/preview/garageShopModel.ts";
import { addPiece, emptyLayout, layoutJSON, parseLayoutText, pieceById, updatePiece } from "../src/worldBuilder/document/layoutDocument.ts";
import { modelAsset, modelSolid, validateModel } from "../src/worldBuilder/models/modelCatalog.ts";
import { garageWorkshopAssets, nearbyGarageWorkshop } from "../src/worldBuilder/models/garageWorkshop.ts";
import { worldProp } from "../src/worldBuilder/props/worldPropCatalog.ts";
import { inspectionCatalog } from "../src/worldBuilder/panels/inspectionCatalog.ts";

const catalog = JSON.parse(readFileSync(new URL("../../avenlab-server/src/assets/models/garage-workshop.json", import.meta.url), "utf8"));
const release = JSON.parse(readFileSync(new URL("../scripts/staging-garage-workshop-models.json", import.meta.url), "utf8"));
let vite, modelDraws, releaseModelDraws;
before(async () => {
  await RAPIER.init();
  vite = await createServer({ root: fileURLToPath(new URL("../", import.meta.url)), configFile: false,
    appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false, ws: false } });
  ({ modelDraws, releaseModelDraws } = await vite.ssrLoadModule("/src/worldBuilder/models/modelDraws.ts"));
});
after(async () => { await vite?.close(); });

test("all 19 workshop items share garage metadata, world placement, inspection and pinned source revisions", () => {
  assert.equal(catalog.assets.length, 19);
  assert.equal(garageWorkshopAssets.length, 19);
  assert.equal(new Set(catalog.assets.map(a => a.id)).size, 19);
  for (const asset of catalog.assets) {
    const shop = shopModels.get(asset.shop_code), piece = pieceById("prefab-" + asset.id);
    assert.ok(isShopId(`shop-${asset.shop_code}-1`), "legacy garage instance IDs are unchanged");
    assert.equal(shop.node, asset.source_node);
    assert.equal(shop.url, asset.lods[0].url);
    assert.equal(shop.label, asset.label);
    assert.deepEqual(shop.size, asset.size);
    assert.ok(garageCategories.some(group => group.label === asset.shop_category && group.models.includes(shop)));
    assert.equal(asset.lods[0].sha256, release[shop.url].sha256);
    assert.equal(asset.source_bytes, release[shop.url].size);
    assert.equal(piece.model.asset, asset.id);
    assert.deepEqual(piece.size, shop.size);
    assert.equal(asset.collision_kind, "authored-proxy");
    assert.equal(worldProp(piece.id).collision_kind, "authored-proxy");
    assert.equal(worldProp(piece.id).collision, "authored-proxy");
    assert.ok(worldProp(piece.id).artId.endsWith("#node:" + shop.node));
    assert.deepEqual(worldProp(piece.id).sameArtIds, [], "neighboring roots in a bundle are distinct art");
    assert.throws(() => validateModel({ ...piece.model, source_sha256: "0".repeat(64) }), /revision/);
  }
  const hidden = inspectionCatalog(garageWorkshopAssets, [], () => false, false);
  const visible = inspectionCatalog(garageWorkshopAssets, [], () => true, false);
  assert.equal(hidden.length, 19);
  assert.ok(hidden.every(entry => !entry.available), "catalog registration does not claim delivery");
  assert.ok(visible.every(entry => entry.available && /conservative/.test(entry.description)));
});

test("shared bundle roots stay isolated, keep garage normalization and never reuse a neighbor's cached draw", () => {
  const scene = new Group(), first = new Group(), second = new Group();
  scene.position.set(11, -5, 7); scene.rotation.y = .3;
  const a = catalog.assets[0], b = catalog.assets[1];
  first.name = a.source_node; second.name = b.source_node;
  first.position.set(-7, 4, 3); first.rotation.y = .8;
  second.position.set(20, -2, 10); second.scale.set(2, .8, 1.3);
  const cube = new Mesh(new BoxGeometry(2, 3, 4), new MeshBasicMaterial({ color: "red" }));
  const sphere = new Mesh(new SphereGeometry(1, 12, 8), new MeshBasicMaterial({ color: "blue" }));
  cube.position.set(.4, 1, .6); first.add(cube); second.add(sphere); scene.add(first, second);
  const originalPositions = Array.from(cube.geometry.attributes.position.array);
  const drawsA = modelDraws(scene, modelAsset(a.id)), drawsB = modelDraws(scene, modelAsset(b.id));
  assert.notEqual(drawsA, drawsB);
  assert.equal(modelDraws(scene, modelAsset(a.id)), drawsA, "instances of one item share prepared draws");
  assert.ok(drawsA.every(draw => draw.material === cube.material));
  assert.ok(drawsB.every(draw => draw.material === sphere.material));
  assert.ok(drawsA.every(draw => draw.role === "walls"), "visual and collision masks match");
  for (const [asset, draws] of [[a, drawsA], [b, drawsB]]) {
    const world = new Group(); world.scale.fromArray(asset.size);
    for (const draw of draws) world.add(new Mesh(draw.geometry, draw.material));
    const actual = new Box3().setFromObject(world, true);
    const garage = new Box3().setFromObject(garageShopModel({ scene }, shopModels.get(asset.shop_code)), true);
    assert.ok(actual.min.distanceTo(garage.min) < .00001 && actual.max.distanceTo(garage.max) < .00001);
  }
  assert.deepEqual(Array.from(cube.geometry.attributes.position.array), originalPositions);
  assert.equal(first.parent, scene); assert.equal(cube.parent, first);
  releaseModelDraws(scene);
  cube.geometry.dispose(); sphere.geometry.dispose(); cube.material.dispose(); sphere.material.dispose();
});

test("missing, duplicated or empty named roots fail explicitly instead of rendering an entire source bundle", () => {
  const asset = modelAsset(catalog.assets[0].id);
  assert.throws(() => modelDraws(new Group(), asset), /Missing or ambiguous/);
  const duplicate = new Group();
  for (let i = 0; i < 2; i++) { const node = new Group(); node.name = asset.source_node; duplicate.add(node); }
  assert.throws(() => modelDraws(duplicate, asset), /Missing or ambiguous/);
  const empty = new Group(), node = new Group(); node.name = asset.source_node; empty.add(node);
  assert.throws(() => modelDraws(empty, asset), /Empty model root/);
});

function collisionWorld(item) {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 }), asset = modelAsset(item.model.asset);
  const halfYaw = item.yaw * Math.PI / 360;
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(...item.position)
    .setRotation({ x: 0, y: Math.sin(halfYaw), z: 0, w: Math.cos(halfYaw) }));
  if (item.solid) for (const shape of asset.colliders.filter(shape => modelSolid(shape.role, item.model))) {
    const vertices = shape.vertices.flatMap(vertex => vertex.map((value, axis) => value * item.size[axis] / asset.size[axis]));
    world.createCollider(RAPIER.ColliderDesc.trimesh(Float32Array.from(vertices), Uint32Array.from(shape.indices.flat())), body);
  }
  world.step();
  return world;
}

test("all authored proxy colliders cook and follow saved translation, yaw, scale and collision masks", () => {
  for (const asset of garageWorkshopAssets) {
    let doc = addPiece(emptyLayout("workshop_item_review"), "prefab-" + asset.id, [8, 2, -6], 90);
    const original = doc.objects[0];
    doc = updatePiece(doc, original.id, { size: asset.size.map((n, axis) => n * [1.5, 1.25, .75][axis]) });
    const item = parseLayoutText(layoutJSON(doc)).objects[0];
    assert.deepEqual(item.model, original.model);
    const world = collisionWorld(item);
    try {
      const down = (x, z) => world.castRay(new RAPIER.Ray({ x, y: 8, z }, { x: 0, y: -1, z: 0 }), 12, true);
      const hit = down(8, -6); assert.ok(hit, asset.id);
      assert.ok(Math.abs(8 - hit.toi - (2 + item.size[1])) < .0001, asset.id);
      assert.ok(down(8, -6 + item.size[0] * .49), "the rotated long side follows placement scale");
      assert.equal(down(8, -6 + item.size[0] * .51), null);
      assert.equal(down(8 + item.size[2] * .51, -6), null);
      assert.equal(down(0, 0), null, "no stale collision remains at the source origin");
    } finally { world.free(); }
    const disabled = structuredClone(item); disabled.model.collision.walls = false;
    const masked = collisionWorld(disabled);
    try { assert.equal(masked.colliders.len(), 0); } finally { masked.free(); }
  }
});

test("all 19 nearby furnishings draw without consuming the two-building budget", () => {
  const items = garageWorkshopAssets.map((asset, index) => ({ id: asset.id, distance: index / 2 }));
  assert.deepEqual(new Set(nearbyGarageWorkshop(items, "auto", new Set())), new Set(items.map(item => item.id)));
  assert.equal(nearbyGarageWorkshop(items, "low", new Set()).length, 12);
  assert.equal(nearbyGarageWorkshop([{ id: "retained", distance: 42 }], "auto", new Set(["retained"])).length, 1);
  assert.equal(nearbyGarageWorkshop([{ id: "unseen", distance: 42 }], "auto", new Set()).length, 0);
});

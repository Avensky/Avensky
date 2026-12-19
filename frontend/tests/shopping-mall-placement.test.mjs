import test from "node:test";
import assert from "node:assert/strict";
import { addPiece, emptyLayout, layoutJSON, parseLayoutText, PIECES } from "../src/worldBuilder/document/layoutDocument.ts";
import { placeSceneKit, sceneKits, SHOPPING_MALL_SCENE_ID } from "../src/worldBuilder/generation/sceneKits.ts";
import { shoppingMallReviewAnchors, shoppingMallReviewLayout, shoppingMallReviewRoute } from "../src/worldBuilder/generation/shoppingMallScene.ts";
import { SHOPPING_MALL_ID, shoppingMallAssets } from "../src/worldBuilder/models/shoppingMallCatalog.ts";

function nearPoint(actual, expected) {
  assert.equal(actual.length, 3);
  actual.forEach((value, i) => assert.ok(Math.abs(value - expected[i]) < 1e-6, `${actual} != ${expected}`));
}

test("the mall kit keeps native metres and appends an independent editable placement without changing roads", () => {
  const asset = shoppingMallAssets[0];
  assert.equal(asset?.id, SHOPPING_MALL_ID);
  const kit = sceneKits.find(entry => entry.id === SHOPPING_MALL_SCENE_ID);
  assert.equal(kit.name, "Shopping mall");
  assert.equal(sceneKits[0].id, "fountain-park");
  const road = PIECES.find(piece => piece.road);
  assert.ok(road);
  const original = addPiece(emptyLayout("road_precision"), road.id, [400, 0, 0]);
  const before = structuredClone(original);
  const first = placeSceneKit(original, SHOPPING_MALL_SCENE_ID, null, [0, 0, 0]);
  const mall = first.layout.objects[1];
  assert.deepEqual(original, before);
  assert.deepEqual(first.layout.objects[0], before.objects[0]);
  assert.equal(mall.model.asset, SHOPPING_MALL_ID);
  assert.equal(mall.model.source_sha256, asset.lods[0].sha256);
  assert.deepEqual(mall.size, asset.size);
  assert.ok(mall.size[0] > 280 && mall.size[0] < 281);
  assert.equal(mall.size[2], 360);
  assert.equal(mall.locked, false);
  assert.deepEqual(mall.model.collision, { floor: true, walls: true, roof: true });
  const second = placeSceneKit(first.layout, SHOPPING_MALL_SCENE_ID, null, [700, 2, 100], 90);
  assert.deepEqual(second.layout.objects.slice(0, 2), first.layout.objects);
  assert.notEqual(second.groupId, first.groupId);
  assert.equal(new Set(second.layout.objects.map(o => o.id)).size, 3);
  assert.deepEqual(parseLayoutText(layoutJSON(second.layout)), second.layout);
});

test("the review layout preserves entrance, ramp and upper-gallery anchors through rotation and reload", () => {
  const layout = shoppingMallReviewLayout({ origin: [200, 7, -300], yaw: 90 });
  assert.equal(layout.map_id, "road_precision");
  assert.equal(layout.base, "replace");
  assert.equal(layout.ground, false);
  assert.equal(layout.repeat, false);
  assert.equal(layout.objects.length, 1);
  const route = shoppingMallReviewRoute(layout);
  const points = new Map(route.anchors.map(anchor => [anchor.id, anchor.position]));
  nearPoint(points.get("south-approach"), [270, 7, -304]);
  nearPoint(points.get("north-approach"), [130, 7, -304]);
  nearPoint(points.get("south-upper-landing"), [233, 12.5, -299.1]);
  nearPoint(points.get("east-gallery-south"), [233, 12.5, -305.5]);
  nearPoint(points.get("north-upper-bridge"), [180, 12.5, -300]);
  assert.deepEqual(layout.spawns.map(spawn => spawn.yaw), [-90, 90]);
  nearPoint(layout.spawns[0].position, points.get("south-approach"));
  nearPoint(layout.spawns[1].position, points.get("north-approach"));
  assert.deepEqual(route.review, { controller_walk: "required", two_player_walk: "required", physical_phone: "required" });
  const reloaded = parseLayoutText(layoutJSON(layout));
  assert.deepEqual(reloaded, layout);
  assert.deepEqual(shoppingMallReviewRoute(reloaded), route);
});

test("review landmarks follow saved size edits and reject a different model revision", () => {
  const layout = shoppingMallReviewLayout({ mapId: "harbor_gate" });
  const object = layout.objects[0];
  const edited = { ...object, size: object.size.map((n, i) => n * [1.5, 2, .75][i]) };
  const loaded = parseLayoutText(layoutJSON({ ...layout, objects: [edited] })).objects[0];
  const points = new Map(shoppingMallReviewAnchors(loaded).map(anchor => [anchor.id, anchor.position]));
  nearPoint(points.get("east-gallery-south"), [8.25, 11, 24.75]);
  nearPoint(points.get("south-approach"), [6, 0, 52.5]);
  assert.throws(() => shoppingMallReviewAnchors({ ...loaded, model: { ...loaded.model, source_sha256: "0".repeat(64) } }), /revision/);
  assert.throws(() => shoppingMallReviewRoute({ ...layout, objects: [] }), /exactly one/);
  assert.throws(() => shoppingMallReviewLayout({ origin: [NaN, 0, 0] }), /finite/);
});

test("review waypoints bypass the information desk and cross the atrium only on authored bridges", () => {
  const route = shoppingMallReviewRoute(shoppingMallReviewLayout());
  const entry = route.routes.find(part => part.id === "south-entry").waypoints;
  assert.deepEqual(entry.slice(-3).map(point => point.position), [[4, 0, 57], [4, 0, 50], [-.9, 0, 50]]);
  const upper = route.routes.find(part => part.id === "upper-gallery").waypoints;
  assert.ok(upper.every(point => point.position[1] === 5.5));
  const central = upper.filter(point => Math.abs(point.position[0]) < 4);
  assert.deepEqual(central.map(point => point.position), [[0, 5.5, -20], [0, 5.5, 20]]);
  const southAscent = route.routes.find(part => part.id === "south-ascent").waypoints;
  nearPoint(southAscent.find(point => point.id === "south-escalator-head").position, [-.9, 5.508, 34.57946]);
  assert.ok(southAscent.every(point => point.position[1] >= 0));
  assert.deepEqual(route.routes.find(part => part.id === "north-entry").waypoints.at(-1).position, [4, 0, -57]);
});

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Box3, BoxGeometry, Group, Mesh, Vector3 } from "three";
import { garageShopModel } from "../src/game/preview/garageShopModel.ts";
import { garageCategories, isShopId, MAX_GARAGE_EXTRAS, shopModels } from "../src/game/preview/garageShop.ts";
import { stagingSceneryFor } from "../src/worldBuilder/props/stagingScenery.ts";
import {
  DEFAULT_GARAGE_LAYOUT as initial, garageObjectIds, garageParkingObstacles,
  findGarageSpace, garagePose, garagePropFootprint, placeGarageObject, removeGarageObject, validateGarageRoomLayout,
} from "../src/game/preview/garageServiceLayout.ts";

const free = () => false;
test("every shop item matches the measured scene and server allowlist, and fits the default room", () => {
  const rust = readFileSync(new URL("../../avenlab-server/src/social/garage.rs", import.meta.url), "utf8");
  const codes = rust.match(/SHOP_CODES: &\[u16\] = &\[([^\]]+)/)[1].match(/\d+/g).map(Number);
  assert.equal(Number(rust.match(/MAX_EXTRAS: usize = (\d+)/)[1]), MAX_GARAGE_EXTRAS);
  assert.deepEqual([...shopModels.keys()].sort((a, b) => a - b), codes);
  assert.equal(garageCategories.flatMap(g => g.models).length, codes.length);
  const workshopCatalog = JSON.parse(readFileSync(new URL("../scripts/staging-garage-workshop-models.json", import.meta.url), "utf8"));
  for (const model of shopModels.values()) {
    if (typeof model.node === "number") {
      const source = stagingSceneryFor("stage-prop-" + model.node);
      assert.deepEqual(model.size, source.size);
      assert.equal(model.url, source.urls[0]);
    } else if (typeof model.node === "string") {
      assert.ok(workshopCatalog[model.url], model.label);
    }
    const { id, layout } = findGarageSpace(initial, model.code, free);
    assert.ok(isShopId(id));
    assert.ok(validateGarageRoomLayout(layout), model.label);
    assert.equal(garageObjectIds(layout).length, 7);
    assert.deepEqual(garageParkingObstacles(layout).at(-1), garagePropFootprint(id, garagePose(layout, id)));
  }
});

test("independent copies reject overlaps, cars, reserved lanes, invalid keys and overflowing drafts", () => {
  const first = findGarageSpace(initial, 217, free);
  const second = findGarageSpace(first.layout, 217, free);
  assert.notEqual(first.id, second.id);
  assert.ok(validateGarageRoomLayout(second.layout));
  for (const pose of [garagePose(first.layout, first.id), { x: 0, z: 0, yaw: 0 }, { x: 7, z: 8, yaw: 0 },
    { x: 7, z: 5, yaw: NaN }, { x: 7, z: 5, yaw: 0, url: "other" }])
    assert.ok(!validateGarageRoomLayout(placeGarageObject(second.layout, second.id, pose)));
  assert.equal(findGarageSpace(initial, 217, () => true), undefined);
  assert.deepEqual(removeGarageObject(second.layout, second.id), first.layout);
  assert.deepEqual(removeGarageObject(first.layout, first.id), initial);
  for (const key of ["shop-999-1", "shop-217-0", "shop-217-33", "shop-0217-1", "constructor", "__proto__"])
    assert.ok(!validateGarageRoomLayout({ ...initial, extras: { [key]: initial.jack } }));
  for (const extras of [null, [], false, "bad"]) assert.ok(!validateGarageRoomLayout({ ...initial, extras }));
  let room = initial;
  for (let i = 0; i < MAX_GARAGE_EXTRAS; i++) room = findGarageSpace(room, 104, free).layout;
  assert.ok(validateGarageRoomLayout(room));
  assert.equal(findGarageSpace(room, 211, free), undefined);
  assert.ok(!validateGarageRoomLayout(placeGarageObject(room, "shop-211-1", { x: 2, z: 5, yaw: 0 })));
});

test("model copies preserve nested transforms, center on the floor and share immutable buffers", () => {
  const scene = new Group(), parent = new Group(), source = new Mesh(new BoxGeometry(1, 2, 3));
  scene.add(parent); parent.add(source); parent.position.set(30, 20, -25); parent.rotation.y = .8;
  source.position.set(1, 1, -2);
  const gltf = { scene, parser: { associations: new Map([[source, { nodes: 217 }]]) } };
  const model = shopModels.get(217);
  const a = garageShopModel(gltf, model), b = garageShopModel(gltf, model);
  assert.notEqual(a.children[0], b.children[0]);
  assert.equal(a.children[0].geometry, source.geometry);
  assert.equal(source.parent, parent);
  const bounds = new Box3().setFromObject(a, true);
  assert.ok(bounds.getSize(new Vector3()).distanceTo(new Vector3(...model.size)) < 1e-6);
  assert.ok(bounds.getCenter(new Vector3()).distanceTo(new Vector3(0, model.size[1] / 2, 0)) < 1e-6);
});

test("workshop bundles select the stable named prop and leave adjacent pieces out", () => {
  const scene = new Group();
  const model = shopModels.get(1106);
  const shelf = new Group();
  shelf.name = model.node;
  shelf.position.set(20, -5, 9);
  shelf.add(new Mesh(new BoxGeometry(1, 2, 3)));
  const neighbor = new Mesh(new BoxGeometry(25, 25, 25));
  scene.add(neighbor, shelf);
  const gltf = { scene };
  const copy = garageShopModel(gltf, model);
  const bounds = new Box3().setFromObject(copy, true);
  assert.ok(bounds.getSize(new Vector3()).distanceTo(new Vector3(...model.size)) < 1e-6);
  assert.ok(Math.abs(bounds.min.y) < 1e-6);
  assert.equal(copy.children[0].name, model.node);
  assert.equal(neighbor.parent, scene);
});

test("display-lift cars rest on their decks and their assembly stays within the reserved footprint", () => {
  const source = new Group();
  const geometry = new BoxGeometry(2.3, 1.4, 5.1);
  const body = new Mesh(geometry);
  source.position.set(7, -4, 3);
  source.add(body);
  for (const code of [1201, 1202]) {
    const model = shopModels.get(code);
    const lift = garageShopModel({ scene: source }, model);
    const car = lift.getObjectByName("lift-display-car");
    const bounds = new Box3().setFromObject(car, true);
    assert.ok(Math.abs(bounds.min.y - 1.18) < 1e-6);
    const size = new Box3().setFromObject(lift, true).getSize(new Vector3());
    assert.ok(size.x <= model.size[0] + 1e-6 && size.z <= model.size[2] + 1e-6);
    assert.ok(size.y <= model.size[1] + 1e-6);
    assert.equal(car.children[0].geometry, geometry);
    assert.equal(body.parent, source);
  }
  geometry.dispose();
});

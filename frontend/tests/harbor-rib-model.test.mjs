import assert from "node:assert/strict";
import test from "node:test";
import { Box3, BoxGeometry, Group, Mesh, MeshStandardMaterial, Vector3 } from "three";
import { prepareHarborRib } from "../src/vehicles/harborRibModel.ts";

test("one keel-centered tender keeps its outboard at the stern and leaves the ship intact", () => {
  const ship = new Group(), cradle = new Group();
  ship.position.set(300, 4, -82);
  ship.rotation.y = 1.3;
  cradle.position.set(6, 2, -5);
  ship.add(cradle);
  const addPart = (name, width, height, length, y, z) => {
    const part = new Mesh(new BoxGeometry(width, height, length), new MeshStandardMaterial());
    part.name = name;
    part.position.set(0, y, z);
    cradle.add(part);
    return part;
  };
  const hull = addPart("boat_rubber", 3, 1.6, 8, 0, 0);
  addPart("boat_floor", 1.8, .2, 6, .1, 0);
  addPart("boat_engine", .35, 1.1, 1, 0, -3.25);
  addPart("boat_rubber_2", 3, 1.6, 8, 0, -9);
  addPart("boats_holders", 20, 3, 17, -1, 0);

  const rib = prepareHarborRib(ship);
  const bounds = new Box3().setFromObject(rib, true);
  assert.ok(bounds.min.distanceTo(new Vector3(-1.5, 0, -4)) < 1e-5);
  assert.ok(bounds.max.distanceTo(new Vector3(1.5, 1.6, 4)) < 1e-5);
  assert.ok(rib.getObjectByName("boat_engine").getWorldPosition(new Vector3()).z < -3);
  assert.equal(rib.getObjectByName("boat_rubber_2"), undefined);
  assert.equal(rib.getObjectByName("boats_holders"), undefined);
  assert.equal(hull.parent, cradle);
  const extracted = rib.getObjectByName("boat_rubber");
  assert.notEqual(extracted, hull);
  assert.equal(extracted.geometry, hull.geometry);
  assert.equal(extracted.material, hull.material);

  cradle.remove(ship.getObjectByName("boat_floor"));
  assert.throws(() => prepareHarborRib(ship), /boat_floor/);
});

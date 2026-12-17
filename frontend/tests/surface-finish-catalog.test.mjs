import test from "node:test";
import assert from "node:assert/strict";
import { MeshStandardMaterial, Texture } from "three";
import {
  SURFACE_FINISH_CATALOG, ROOM_FINISH_IDS, surfaceFinish,
  compatibleSurfaceFinishes, resolveFinishTexture, garageFloorFinish,
} from "../src/assets/surfaceFinishCatalog.ts";
import { materials, initialFinish, paintable, paintFaces, validFinish } from "../src/worldBuilder/document/roomFinishes.ts";
import { addPiece, emptyLayout, layoutJSON, parseLayoutText } from "../src/worldBuilder/document/layoutDocument.ts";
import { setFloorFinish } from "../src/game/preview/mechanicsFloor.ts";

test("catalog preserves all saved room IDs and declares each real application context", () => {
  const legacy = ["paint", "plaster", "wood", "marble", "tile", "planks", "brick"];
  assert.deepEqual(ROOM_FINISH_IDS, legacy);
  assert.equal(materials, ROOM_FINISH_IDS);
  assert.equal(new Set(SURFACE_FINISH_CATALOG.map(finish => finish.id)).size, 9);
  for (const target of ["wall", "floor", "ceiling"]) {
    assert.deepEqual(compatibleSurfaceFinishes("world-layout", target).map(finish => finish.id), legacy);
  }
  assert.deepEqual(compatibleSurfaceFinishes("personal-garage", "floor").map(finish => finish.id),
    ["garage-concrete", "garage-metal"]);
  assert.deepEqual(compatibleSurfaceFinishes("personal-garage", "wall"), []);
  assert.deepEqual(compatibleSurfaceFinishes("world-layout", "model-slot"), []);
  assert.deepEqual(compatibleSurfaceFinishes("world-layout", "prop"), []);
  assert.equal(surfaceFinish("unregistered-material"), undefined);
  assert(SURFACE_FINISH_CATALOG.every(finish => finish.collision === "inherit-host"));
  assert.equal(validFinish({ ...initialFinish, material: "garage-concrete" }), false);
  assert.equal(validFinish({ ...initialFinish, material: "garage-metal" }), false);
});

test("optional installed photos resolve only when usable, while every finish retains its fallback", () => {
  const wood = "/textures/interiors/gray-house/wood.jpg";
  const seen = [];
  const available = { enabled: true, hasAsset: path => { seen.push(path); return path === wood; } };
  assert.equal(resolveFinishTexture("wood", available), wood);
  assert.equal(resolveFinishTexture("marble", available), undefined);
  assert.equal(resolveFinishTexture("paint", available), undefined);
  assert.equal(resolveFinishTexture("garage-metal", available), undefined);
  assert.equal(resolveFinishTexture("unregistered-material", available), undefined);
  assert.deepEqual(seen, [wood, "/textures/interiors/gray-house/marble.jpg"]);
  assert.equal(resolveFinishTexture("wood", { enabled: false, hasAsset: () => { throw Error("must not query disabled storage"); } }), undefined);
  assert.equal(surfaceFinish("paint").fallback, "tint");
  assert(SURFACE_FINISH_CATALOG.filter(finish => finish.id !== "paint").every(finish => finish.fallback === "procedural"));
});

test("catalog finishes round-trip through real layouts without changing host collision geometry", () => {
  let original = emptyLayout("finish_catalog_test");
  for (const piece of ["wall", "floor", "ceiling", "wall", "crate"]) original = addPiece(original, piece, [0, 0, 0]);
  original.objects[3].locked = true;
  const savedOriginal = layoutJSON(original);
  const [wall, floor, ceiling, locked, prop] = original.objects;
  assert.equal(paintable(prop), false);
  const targets = new Map([[wall.id, "front"], [floor.id, "front"], [ceiling.id, "back"], [locked.id, "front"], [prop.id, "front"]]);
  for (const material of ROOM_FINISH_IDS) {
    const finish = { ...initialFinish, material, tint: "#aabbcc", scale: 2, angle: 90, roughness: .3 };
    const painted = paintFaces(original, targets, finish);
    const restored = parseLayoutText(layoutJSON(painted));
    assert.deepEqual(restored.objects[0].finishes, { front: finish });
    assert.deepEqual(restored.objects[1].finishes, { front: finish });
    assert.deepEqual(restored.objects[2].finishes, { back: finish });
    assert.equal(restored.objects[3].finishes, undefined);
    assert.equal(restored.objects[4].finishes, undefined);
    for (let i = 0; i < original.objects.length; i++) {
      assert.equal(painted.objects[i].parts, original.objects[i].parts);
      assert.equal(painted.objects[i].position, original.objects[i].position);
      assert.equal(painted.objects[i].size, original.objects[i].size);
      assert.equal(painted.objects[i].solid, original.objects[i].solid);
      assert.equal(painted.objects[i].yaw, original.objects[i].yaw);
    }
    const reset = paintFaces(painted, targets);
    assert.equal(layoutJSON(reset), savedOriginal);
  }
  assert.equal(layoutJSON(original), savedOriginal);
});

test("garage adapters preserve existing saved values, material response and assigned maps", () => {
  assert.equal(garageFloorFinish("concrete").id, "garage-concrete");
  assert.equal(garageFloorFinish("concrete").garage.savedValue, "concrete");
  assert.equal(garageFloorFinish("metal").id, "garage-metal");
  assert.equal(garageFloorFinish("metal").garage.savedValue, "metal");
  const map = new Texture();
  const material = new MeshStandardMaterial({ map });
  for (const [metal, reflection, color, roughness, metalness] of [
    [false, 0, "646363", 1, .025], [false, 1, "646363", .4, .025],
    [true, 0, "868685", 1, 0], [true, 1, "868685", .31, .75],
  ]) {
    setFloorFinish(material, metal, reflection);
    assert.equal(material.color.getHexString(), color);
    assert(Math.abs(material.roughness - roughness) < 1e-12);
    assert.equal(material.metalness, metalness);
    assert.equal(material.envMapIntensity, reflection);
    assert.equal(material.map, map);
  }
  material.dispose();
  map.dispose();
});

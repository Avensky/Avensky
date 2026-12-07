import assert from "node:assert/strict";
import test from "node:test";
import { makePieceObject, parseLayout, pieceById } from "../src/worldBuilder/document/layoutDocument.ts";
import { timesSquareModel, timesSquareScenery } from "../src/worldBuilder/props/stagingCityBackdrop.ts";
import { nearScenery } from "../src/worldBuilder/props/sceneryDetail.ts";
import { stagingScenery } from "../src/worldBuilder/props/stagingScenery.ts";

test("the Times Square preview and saved backdrop share one credited staging asset", () => {
  const piece = pieceById(timesSquareScenery.id);
  assert.equal(piece.source, timesSquareModel.url);
  assert.equal(piece.category, "structures");
  assert.equal(timesSquareModel.credit.author, "abhayexe");
  assert.equal(timesSquareModel.credit.license, "CC BY 4.0");
  assert.deepEqual(stagingScenery.filter(model => model.kind === "backdrop").flatMap(model => model.urls), [timesSquareModel.url]);
  const item = makePieceObject(piece, "my-city", "Times Square", [28, 12, -8], 90);
  const layout = { format: "avenlab-world-layout", version: 1, map_id: "test", title: "Backdrop", base: "overlay", objects: [item] };
  const [restored] = parseLayout(JSON.parse(JSON.stringify(layout))).objects;
  assert.deepEqual(restored, item);
  assert.equal(restored.solid, false);
  assert.equal(restored.parts.length, 16);
  assert.ok(restored.parts.every(part => part.solid === false && part.size[0] < .25 && part.size[2] < .2));
  timesSquareScenery.rawSize.forEach((dimension, axis) => assert.ok(Math.abs(restored.size[axis] / dimension - 8.5) < .00001));
  // After a quarter turn, the long street runs along X.
  const eye = distance => ({ x: 28 + restored.size[2] / 2 + distance, y: 25, z: -8 });
  assert.ok(nearScenery(item, eye(259), false));
  assert.equal(nearScenery(item, eye(270), false), false);
  assert.ok(nearScenery(item, eye(270), true));
  assert.equal(nearScenery(item, eye(286), true), false);
});

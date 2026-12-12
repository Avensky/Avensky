import test from "node:test";
import assert from "node:assert/strict";
import { addPiece, emptyLayout, layoutJSON, parseLayoutText, updatePiece } from "../src/worldBuilder/document/layoutDocument.ts";
import { modelAsset } from "../src/worldBuilder/models/modelCatalog.ts";
import release from "../scripts/staging-gray-house.json" with {type:"json"};

test("Gray House bed retains placement and collision revision after draft reload", () => {
  const asset = modelAsset("gray-house-bed");
  assert.deepEqual(asset.lods.map(({url,sha256}) => ({url,sha256})), release.slice(0,2).map(({url,sha256}) => ({url,sha256})));
  const first = addPiece(emptyLayout("gray_house_review"), "prefab-gray-house-bed", [0,0,0]);
  const edited = updatePiece(first, first.objects[0].id, {position:[4,0,2], yaw:90});
  const [bed] = parseLayoutText(layoutJSON(edited)).objects;
  assert.deepEqual(bed.position,[4,0,2]);
  assert.equal(bed.yaw,90);
  assert.equal(bed.model.source_sha256,release[0].sha256);
  assert.ok(bed.solid && bed.model.collision.walls);
});

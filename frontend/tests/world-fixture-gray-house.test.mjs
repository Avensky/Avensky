import { nearbyGrayHouse } from "../src/worldBuilder/models/grayHouse.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { addPiece, emptyLayout, layoutJSON, parseLayoutText, updatePiece } from "../src/worldBuilder/document/layoutDocument.ts";
import { modelAsset } from "../src/worldBuilder/models/modelCatalog.ts";
import release from "../scripts/staging-gray-house.json" with {type:"json"};

import catalog from "../../avenlab-server/src/assets/models/gray-house.json" with {type:"json"};

test("Gray House furnishings keep their own placement and verified model revision", () => {
  let doc = emptyLayout("gray_house_review");
  const urls = new Map(release.map(row => [row.url, row.sha256]));
  assert.equal(urls.size, 18);
  for (const {id} of catalog.assets) {
    const asset = modelAsset(id);
    assert.equal(asset.lods.length, 2);
    for (const lod of asset.lods) {
      assert.equal(urls.get(lod.url), lod.sha256);
      urls.delete(lod.url);
    }
    assert.ok(asset.colliders.length);
    doc = addPiece(doc, "prefab-" + id, [0,0,0]);
    const item = doc.objects.at(-1);
    doc = updatePiece(doc, item.id, {position:[doc.objects.length * 3,0,2], yaw:90});
  }
  assert.equal(urls.size, 0);
  assert.deepEqual(parseLayoutText(layoutJSON(doc)), doc);
});

test("low detail still draws a complete Gray House set and caps repeated furniture", () => {
  const pieces = catalog.assets.map(({id},distance) => ({id,distance}));
  assert.equal(nearbyGrayHouse(pieces, "low", new Set()).length, 9);
  assert.equal(nearbyGrayHouse([...pieces,...pieces], "low", new Set()).length, 12);
  assert.deepEqual(nearbyGrayHouse([{id:"far",distance:50}], "high", new Set()), []);
});

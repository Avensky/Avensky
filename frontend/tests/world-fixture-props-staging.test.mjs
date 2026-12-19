import test from "node:test";
import assert from "node:assert/strict";
import { sceneryInPalette } from "../src/worldBuilder/props/sceneryInPalette.ts";
import { torreyPinePieces } from "../src/worldBuilder/props/torreyPines.ts";
import { hasAssetUrl } from "../src/assets/assetPaths.ts";

test("Props can scan procedural pines with a live staging release", () => {
  const release = { id: "test", paths: { "/models/prop.glb": true } };
  const available = url => hasAssetUrl(url, release);
  for (const pine of torreyPinePieces) {
    assert.equal(sceneryInPalette(pine, true, available), true);
    assert.equal(sceneryInPalette(pine, false, available), true);
  }
  const prop = { id: "example", urls: ["/models/prop.glb"] };
  assert.ok(sceneryInPalette(prop, true, available));
  assert.ok(!sceneryInPalette(prop, false, available));
  assert.ok(!sceneryInPalette({ ...prop, urls: [] }, true, available));
  assert.ok(!sceneryInPalette({ ...prop, urls: ["/models/missing.glb"] }, true, available));
});

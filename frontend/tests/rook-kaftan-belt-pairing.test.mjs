import assert from "node:assert/strict";
import test from "node:test";
import layerCatalog from "../../packages/wardrobe-catalog/rook-layer-pieces.json" with { type: "json" };
import hoodHair from "../../packages/wardrobe-catalog/rook-layer-support.json" with { type: "json" };
import { createServer } from "vite";

test("each kaftan equips its matching belt without merging the two editable slots", async () => {
  const vite = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error",
    define: {
      __ROOK_DORIAN_ENABLED__: "true",
      __DRESSING_ROOM_IMPORTED_IDS__: JSON.stringify(["dorian-original-06"]),
      __ROOK_LAYER_ASSET_PATHS__: JSON.stringify([hoodHair.url,
        ...layerCatalog.filter(item => item.source === "medieval").map(item => item.url)]),
    },
  });
  try {
    const { withRookLayer, previewRookPiece, rookLayersFor, withRookDye } =
      await vite.ssrLoadModule("/src/game/characters/rookWardrobe.ts");
    const { getRookLayer, validRookWardrobe } =
      await vite.ssrLoadModule("/src/game/characters/rookWardrobeValidation.ts");
    const base = { id: "jules-okafor", outfit: "dorian-original-06",
      rookWardrobe: { slots: { top: "rook-base:shirt", belt: "rook-base:belt",
        pants: "rook-base:pants", shoes: "rook-base:shoes" } } };
    for (let n = 1; n <= 5; n++) {
      const topId = "rook-medieval:kaftan-0" + n;
      const beltId = "rook-medieval:belt-kaftan-0" + n;
      const top = getRookLayer(topId), belt = getRookLayer(beltId);
      assert.equal(belt.requires.top[0], top.id);
      const dressed = previewRookPiece(base, top);
      assert.equal(dressed.rookWardrobe.slots.top, topId);
      assert.equal(dressed.rookWardrobe.slots.belt, beltId);
      assert.equal(validRookWardrobe(dressed.rookWardrobe), true);
      const dyed = withRookDye(dressed, beltId, belt.channels[0], "#aabbcc");
      assert.equal(dyed.rookWardrobe.dyes[beltId][belt.channels[0]], "#aabbcc");
      const bare = withRookLayer(dyed, "belt");
      assert.equal(bare.rookWardrobe.slots.belt, undefined);
      assert.equal(bare.rookWardrobe.slots.top, topId);
      assert.equal(withRookLayer(bare, "top", topId), bare,
        "reselecting the same kaftan must not re-add a deliberately removed belt");
      const swapped = withRookLayer(dressed, "top", "rook-medieval:kaftan-01");
      assert.equal(swapped.rookWardrobe.slots.belt, "rook-medieval:belt-kaftan-01");
      assert.equal(validRookWardrobe(swapped.rookWardrobe), true);
      const removedTop = withRookLayer(dressed, "top", "rook-base:shirt");
      assert.equal(removedTop.rookWardrobe.slots.belt, undefined,
        "switching off the kaftan releases its dependent belt");
      assert.equal(validRookWardrobe(removedTop.rookWardrobe), true);
      assert.deepEqual(rookLayersFor(base), base.rookWardrobe, "preview cannot rewrite equipped look");
    }
  } finally {
    await vite.close();
  }
});

test("kaftan top still previews alone when matching belt has not been installed", async () => {
  const vite = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error",
    define: { __ROOK_DORIAN_ENABLED__: "true", __DRESSING_ROOM_IMPORTED_IDS__: "[]",
      __ROOK_LAYER_ASSET_PATHS__: JSON.stringify(layerCatalog.filter(item =>
        item.id === "rook-medieval:kaftan-01").map(item => item.url)) },
  });
  try {
    const { previewRookPiece } = await vite.ssrLoadModule("/src/game/characters/rookWardrobe.ts");
    const { getRookLayer } = await vite.ssrLoadModule("/src/game/characters/rookWardrobeValidation.ts");
    const choice = { id: "jules-okafor", outfit: "dorian-original-06",
      rookWardrobe: { slots: { top: "rook-base:shirt", pants: "rook-base:pants" } } };
    const next = previewRookPiece(choice, getRookLayer("rook-medieval:kaftan-01"));
    assert.equal(next.rookWardrobe.slots.top, "rook-medieval:kaftan-01");
    assert.equal(next.rookWardrobe.slots.belt, undefined);
  } finally {
    await vite.close();
  }
});

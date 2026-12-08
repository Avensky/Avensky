import assert from "node:assert/strict";
import test from "node:test";
import layerCatalog from "../../packages/wardrobe-catalog/rook-layer-pieces.json" with { type: "json" };
import hoodHair from "../../packages/wardrobe-catalog/rook-layer-support.json" with { type: "json" };
import { createServer } from "vite";

test("kaftan-family belts interchange without changing the wearer or the other accessories", async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false },
    appType: "custom", logLevel: "error",
    define: { __ROOK_DORIAN_ENABLED__: "true",
      __ROOK_LAYER_ASSET_PATHS__: JSON.stringify([hoodHair.url,
        ...layerCatalog.filter(item => item.source === "medieval").map(item => item.url)]),
      __DRESSING_ROOM_IMPORTED_IDS__: JSON.stringify(["dorian-original-06", "rook-leather-jacket"]) } });
  try {
    const { rookOuterwearTop, rookLayerRequirementMissing, validRookWardrobe, getRookLayer } =
      await vite.ssrLoadModule("/src/game/characters/rookWardrobeValidation.ts");
    const { withRookLayer, previewRookPiece, rookLayersFor } =
      await vite.ssrLoadModule("/src/game/characters/rookWardrobe.ts");
    const original = { id: "jules-okafor", outfit: "dorian-original-06",
      rookWardrobe: { slots: { top: "dorian-original-06:shirt", harness: "dorian-original-06:harness",
        pants: "dorian-original-06:pants", shoes: "dorian-original-06:shoes",
        outer: "dorian-original-03:coat" }, dyes: { "dorian-original-06:shirt": { color: "#ccbb99" } } } };
    const kaftan = withRookLayer(original, "top", "rook-medieval:kaftan-02");
    assert.equal(kaftan.rookWardrobe.slots.outer, undefined);
    assert.equal(kaftan.rookWardrobe.slots.harness, undefined);
    assert.equal(kaftan.rookWardrobe.slots.belt, "rook-medieval:belt-kaftan-02");
    assert.equal(validRookWardrobe(kaftan.rookWardrobe), true);
    for (let i = 1; i <= 5; i++) {
      const belt = getRookLayer("rook-medieval:belt-kaftan-0" + i);
      assert.equal(rookLayerRequirementMissing(kaftan.rookWardrobe.slots, belt), undefined);
      const variant = previewRookPiece(kaftan, belt);
      assert.equal(variant.rookWardrobe.slots.top, "rook-medieval:kaftan-02",
        "changing belt cannot silently change kaftan");
      assert.equal(variant.rookWardrobe.slots.belt, belt.id);
      assert.equal(validRookWardrobe(variant.rookWardrobe), true);
      assert.deepEqual(variant.rookWardrobe.dyes, original.rookWardrobe.dyes);
      const bare = withRookLayer(variant, "belt");
      assert.equal(bare.rookWardrobe.slots.top, "rook-medieval:kaftan-02");
      assert.equal(bare.rookWardrobe.slots.belt, undefined);
      assert.equal(validRookWardrobe(bare.rookWardrobe), true);
    }
    const vest = previewRookPiece(original, getRookLayer("rook-medieval:vest-outfit-04"));
    assert.equal(vest.rookWardrobe.slots.top, "rook-medieval:outfit-04");
    assert.equal(vest.rookWardrobe.slots.outer, "rook-medieval:vest-outfit-04");
    assert.equal(vest.rookWardrobe.slots.harness, undefined);
    assert.equal(validRookWardrobe(vest.rookWardrobe), true);
    const coat = withRookLayer(kaftan, "outer", "dorian-original-03:coat");
    assert.equal(coat.rookWardrobe.slots.top, "rook-base:shirt");
    assert.equal(coat.rookWardrobe.slots.belt, undefined);
    assert.equal(coat.rookWardrobe.slots.outer, "dorian-original-03:coat");
    assert.equal(validRookWardrobe(coat.rookWardrobe), true);
    assert.deepEqual(rookLayersFor(original).slots, {
      top: "dorian-original-06:shirt", pants: "dorian-original-06:pants",
      shoes: "dorian-original-06:shoes", outer: "dorian-original-03:coat",
    }, "legacy harness is visually hidden under a saved long coat");
    const { characterLook } = await vite.ssrLoadModule("/src/game/characters/characterCatalog.ts");
    assert.equal(characterLook(original).rookWardrobe.slots.harness, undefined,
      "the actual renderer receives the same covered-harness projection");
    assert.equal(original.rookWardrobe.slots.harness, "dorian-original-06:harness",
      "legacy save must not be rewritten by the projection");
  } finally { await vite.close(); }
});

test("outerwear classification preserves native catalog IDs and avoids moving kilts into trousers", async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false },
    appType: "custom", logLevel: "error" });
  try {
    const { rookOuterwearTop, getRookLayer } =
      await vite.ssrLoadModule("/src/game/characters/rookWardrobeValidation.ts");
    for (const item of layerCatalog.filter(item => /^rook-medieval:(gambeson-|kaftan-|jacket-01|outfit-07)/.test(item.id)
      && !item.id.includes("belt-"))) {
      if (/^rook-medieval:kaftan-0[1-5]$/.test(item.id) || /^rook-medieval:gambeson-/.test(item.id)
        || item.id === "rook-medieval:jacket-01" || item.id === "rook-medieval:outfit-07")
        assert.equal(rookOuterwearTop(item.id), true, item.id);
    }
    assert.equal(rookOuterwearTop("rook-medieval:outfit-04"), false,
      "under-vest tunic remains a top");
    for (let i = 1; i <= 5; i++) {
      const kilt = getRookLayer("rook-medieval:kilt-0" + i + "-vol-2");
      assert.equal(kilt.slot, "waist", "kilt stays over pants pending seated fit audit");
    }
  } finally { await vite.close(); }
});

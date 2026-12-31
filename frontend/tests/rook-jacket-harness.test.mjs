import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

test("leather jacket and harness are mutually exclusive in Rook's equipped slots", async () => {
  const vite = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: "custom", logLevel: "error",
    define: { __ROOK_DORIAN_ENABLED__: "true",
      __DRESSING_ROOM_IMPORTED_IDS__: JSON.stringify(["dorian-original-03", "dorian-original-06", "rook-leather-jacket"]) },
  });
  try {
    const { withRookLayer, rookLayersFor } =
      await vite.ssrLoadModule("/src/game/characters/rookWardrobe.ts");
    const { validRookWardrobe, rookLayerConflict, ROOK_LEATHER_JACKET_ID } =
      await vite.ssrLoadModule("/src/game/characters/rookWardrobeValidation.ts");
    const original = {
      id: "jules-okafor", outfit: "dorian-original-06",
      rookWardrobe: { slots: {
        top: "dorian-original-06:shirt",
        harness: "dorian-original-06:harness",
        pants: "dorian-original-06:pants",
      }, dyes: { "dorian-original-06:shirt": { color: "#abcdef" } } },
    };
    const jacket = withRookLayer(original, "outer", ROOK_LEATHER_JACKET_ID);
    assert.equal(jacket.rookWardrobe.slots.outer, ROOK_LEATHER_JACKET_ID);
    assert.equal(jacket.rookWardrobe.slots.harness, undefined);
    assert.equal(jacket.rookWardrobe.slots.top, original.rookWardrobe.slots.top);
    assert.deepEqual(jacket.rookWardrobe.dyes, original.rookWardrobe.dyes);
    assert.equal(rookLayerConflict(jacket.rookWardrobe.slots), false);
    assert.equal(validRookWardrobe(jacket.rookWardrobe), true);

    const harness = withRookLayer(jacket, "harness", "dorian-original-06:harness");
    assert.equal(harness.rookWardrobe.slots.outer, undefined);
    assert.equal(harness.rookWardrobe.slots.harness, "dorian-original-06:harness");
    assert.equal(validRookWardrobe(harness.rookWardrobe), true);

    // A legacy malformed combination is rendered safely, not rewritten on read.
    const legacy = { ...original, rookWardrobe: {
      ...original.rookWardrobe, slots: {
        ...original.rookWardrobe.slots, outer: ROOK_LEATHER_JACKET_ID,
      },
    } };
    const unchanged = structuredClone(legacy);
    assert.equal(rookLayersFor(legacy).slots.harness, undefined);
    assert.deepEqual(legacy, unchanged);

    const withOtherCoat = withRookLayer(original, "outer", "dorian-original-03:coat");
    assert.equal(withOtherCoat.rookWardrobe.slots.harness, undefined,
      "current fitted torso policy suppresses an unverified harness under other coats too");
  } finally {
    await vite.close();
  }
});

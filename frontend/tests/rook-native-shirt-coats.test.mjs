import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

test("Rook's original dress shirt uses the coat's authored cut without changing the saved selection", async () => {
  const vite = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: "custom", logLevel: "error",
  });
  try {
    const { rookNativeShirtDonor } =
      await vite.ssrLoadModule("/src/game/characters/rookWardrobeLayers.ts");
    const shirt = "dorian-original-06:shirt";
    assert.equal(rookNativeShirtDonor(shirt), shirt);
    assert.equal(rookNativeShirtDonor(shirt, "dorian-original-03:coat"), "dorian-original-03:shirt");
    assert.equal(rookNativeShirtDonor(shirt, "dorian-original-04:coat"), "dorian-original-04:shirt");
    assert.equal(rookNativeShirtDonor(shirt, "rook-leather-jacket:coat"), shirt);
    assert.equal(rookNativeShirtDonor("dorian-original-03:shirt", "dorian-original-03:coat"), "dorian-original-03:shirt");
    assert.equal(rookNativeShirtDonor("dorian-original-03:shirt"), shirt);
    assert.equal(rookNativeShirtDonor("dorian-original-01:shirt", "dorian-original-01:coat"), "dorian-original-01:shirt");
    assert.equal(rookNativeShirtDonor("dorian-original-01:shirt", "rook-leather-jacket:coat"), "dorian-original-07:shirt");

    const { ROOK_LAYER_PIECES } = await vite.ssrLoadModule("/src/game/characters/rookWardrobeValidation.ts");
    const byId = new Map(ROOK_LAYER_PIECES.map(row => [row.id, row]));
    for (const coat of ["03", "04"]) {
      const outer = "dorian-original-" + coat + ":coat";
      const donor = rookNativeShirtDonor(shirt, outer);
      assert.equal(byId.get(donor)?.donorOutfit, "dorian-original-" + coat);
      assert.equal(byId.get(donor)?.slot, "top");
    }
  } finally {
    await vite.close();
  }
});

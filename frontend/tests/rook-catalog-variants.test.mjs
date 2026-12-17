import assert from "node:assert/strict";
import test from "node:test";
import original from "../../packages/wardrobe-catalog/rook-layer-pieces.json" with { type: "json" };
import { createServer } from "vite";

test("collapse similar-looking Dorian jeans and shoes without losing saved IDs or non-Dorian choices", async () => {
  const vite = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: "custom", logLevel: "error",
  });
  try {
    const { visibleRookCatalogVariants } =
      await vite.ssrLoadModule("/src/game/characters/rookCatalogVariants.ts");
    for (const slot of ["pants", "shoes"]) {
      const rows = original.filter(row => row.slot === slot);
      const expanded = visibleRookCatalogVariants(rows, undefined, true);
      assert.deepEqual(expanded.map(row => row.id), rows.map(row => row.id));
      const compact = visibleRookCatalogVariants(rows);
      const Dorian = compact.filter(row => row.id.startsWith("dorian-original-"));
      assert.deepEqual(Dorian.map(row => row.id), ["dorian-original-06:" + slot]);
      const previous = "dorian-original-02:" + slot;
      assert.deepEqual(visibleRookCatalogVariants(rows, previous)
        .filter(row => row.id.startsWith("dorian-original-")).map(row => row.id),
        [previous, "dorian-original-06:" + slot]);
      assert.deepEqual(compact.filter(row => !row.id.startsWith("dorian-original-")).map(row => row.id),
        rows.filter(row => !row.id.startsWith("dorian-original-")).map(row => row.id));
    }
  } finally { await vite.close(); }
});

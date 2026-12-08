import assert from "node:assert/strict";
import test from "node:test";
import { BoxGeometry, Mesh } from "three";
import { createServer } from "vite";

test("Rook garment clearance distinguishes box overlap from actual triangle crossing", async () => {
  const vite = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error",
  });
  try {
    const { inspectGarmentClearance, inspectRookLeatherJacket } =
      await vite.ssrLoadModule("/src/game/characters/rookGarmentClearance.ts");
    const shirt = new Mesh(new BoxGeometry(1, 1, 1)); shirt.name = "shirt";
    const jacket = new Mesh(new BoxGeometry(1, 1, 1)); jacket.name = "jacket";
    jacket.position.x = 0.5;
    assert.equal(inspectGarmentClearance([shirt], [jacket])[0].trianglesIntersect, true);
    jacket.position.x = 3;
    assert.deepEqual(inspectGarmentClearance([shirt], [jacket]), [{
      inner: "shirt", outer: "jacket", boundsOverlap: false, trianglesIntersect: false,
    }]);
    // Two nested, closed shells have overlapping bounds but do not intersect.
    jacket.position.x = 0;
    jacket.geometry = new BoxGeometry(1.4, 1.4, 1.4);
    const enclosed = inspectGarmentClearance([shirt], [jacket])[0];
    assert.equal(enclosed.boundsOverlap, true);
    assert.equal(enclosed.trianglesIntersect, false);
    assert.throws(() => inspectRookLeatherJacket(shirt, jacket), /must both be loaded/);
  } finally { await vite.close(); }
});

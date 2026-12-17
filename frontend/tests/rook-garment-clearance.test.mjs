import assert from "node:assert/strict";
import test from "node:test";
import { Bone, BoxGeometry, Float32BufferAttribute, Mesh, MeshStandardMaterial, Skeleton, SkinnedMesh, Uint16BufferAttribute } from "three";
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

test("Rook clearance follows the animated joint pose rather than only the bind geometry", async () => {
  const vite = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error",
  });
  try {
    const { inspectGarmentClearance } =
      await vite.ssrLoadModule("/src/game/characters/rookGarmentClearance.ts");
    const geometry = new BoxGeometry(0.8, 0.8, 0.8);
    const vertices = geometry.getAttribute("position").count;
    geometry.setAttribute("skinIndex", new Uint16BufferAttribute(Array.from({ length: vertices }, () => [0, 0, 0, 0]).flat(), 4));
    geometry.setAttribute("skinWeight", new Float32BufferAttribute(Array.from({ length: vertices }, () => [1, 0, 0, 0]).flat(), 4));
    const shirt = new SkinnedMesh(geometry, new MeshStandardMaterial());
    shirt.name = "animated-shirt";
    const joint = new Bone();
    shirt.add(joint);
    shirt.bind(new Skeleton([joint]));
    const jacket = new Mesh(new BoxGeometry(0.8, 0.8, 0.8));
    assert.equal(inspectGarmentClearance([shirt], [jacket])[0].trianglesIntersect, true);
    joint.position.x = 2;
    joint.updateMatrixWorld(true);
    assert.equal(inspectGarmentClearance([shirt], [jacket])[0].trianglesIntersect, false);
    joint.position.x = 0;
    joint.updateMatrixWorld(true);
    assert.equal(inspectGarmentClearance([shirt], [jacket])[0].trianglesIntersect, true);
  } finally { await vite.close(); }
});

import assert from "node:assert/strict";
import test from "node:test";
import { Box3, InstancedMesh, Matrix4, Mesh, Texture } from "three";
import { createServer } from "vite";

test("furnishing stills own their resources and leave the live room intact", async t => {
  const vite = await createServer({ appType: "custom", logLevel: "error",
    server: { middlewareMode: true, hmr: false, ws: false },
    plugins: [{
      name: "portrait-map-fixture", enforce: "pre",
      resolveId(id) { if (id === "./garageRoutePlan") return "\0portrait-map"; },
      load(id) { if (id === "\0portrait-map") return 'import { Texture } from "three"; export const garageRoutePlan = () => new Texture();'; },
    }],
  });
  t.after(() => vite.close());
  const { buildFurnishings } = await vite.ssrLoadModule("/src/game/preview/garageFurnishings.ts");
  const { DEFAULT_GARAGE_LAYOUT, GARAGE_PROP_IDS } = await vite.ssrLoadModule("/src/game/preview/garageServiceLayout.ts");
  const live = buildFurnishings();
  t.after(() => live.dispose());
  live.apply(DEFAULT_GARAGE_LAYOUT);
  const liveResources = new Set(), matrices = new Map();
  let disposedLive = 0;
  live.group.traverse(child => {
    if (!(child instanceof Mesh)) return;
    liveResources.add(child.geometry);
    for (const material of Array.isArray(child.material) ? child.material : [child.material]) {
      liveResources.add(material);
      for (const value of Object.values(material)) if (value instanceof Texture) liveResources.add(value);
    }
    if (child instanceof InstancedMesh && child.count) {
      const matrix = new Matrix4(); child.getMatrixAt(0, matrix); matrices.set(child, matrix);
    }
  });
  for (const resource of liveResources) resource.addEventListener("dispose", () => disposedLive++);
  for (const id of GARAGE_PROP_IDS) {
    const still = buildFurnishings(id);
    const bounds = new Box3().setFromObject(still.group);
    assert.ok(!bounds.isEmpty(), id);
    assert.ok(bounds.min.x > -3 && bounds.max.x < 3 && bounds.min.z > -3 && bounds.max.z < 3,
      `${id} is framed in local space instead of including the rest of the room`);
    still.group.traverse(child => {
      if (child instanceof Mesh) {
        assert.ok(!liveResources.has(child.geometry), id);
        for (const material of Array.isArray(child.material) ? child.material : [child.material]) assert.ok(!liveResources.has(material), id);
      }
    });
    still.dispose();
    assert.equal(disposedLive, 0, `disposing ${id}'s still does not release the live room`);
  }
  for (const [mesh, expected] of matrices) {
    const current = new Matrix4(); mesh.getMatrixAt(0, current);
    assert.deepEqual(current.elements, expected.elements, "rendering a still preserves saved live placements");
  }
});

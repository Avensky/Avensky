import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createServer } from "vite";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { vehicleLodUrl } from "../src/vehicles/assetCatalog.ts";

test("BRZ side and rear windows use glass without changing cached near or medium trim", async t => {
  const vite = await createServer({ configFile: false, appType: "custom", logLevel: "error",
    optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false } });
  try {
    const { prepareGarageFleetVehicle } = await vite.ssrLoadModule("/src/game/preview/prepareGarageFleetVehicle.ts");
    for (const [tier, expected] of [["near", [465, 372]], ["medium", [255, 99]]]) {
      const bytes = await readFile(new URL("../public" + vehicleLodUrl("brz", tier), import.meta.url));
      if (bytes.toString("ascii", 0, 4) !== "glTF") return t.skip("Install the BRZ exteriors through Git LFS");
      const { scene } = await loadVehicleGeometry(bytes);
      const original = scene.getObjectByName("trim").geometry;
      const indices = original.index.array.slice();
      const preview = prepareGarageFleetVehicle(scene, "brz"), other = prepareGarageFleetVehicle(scene, "ae86");
      const trim = preview.root.getObjectByName("trim");
      try {
        assert.equal(other.root.getObjectByName("trim").geometry, original);
        assert.notEqual(trim.geometry, original);
        assert.equal(trim.geometry.index, original.index);
        assert.deepEqual(original.index.array, indices);
        for (const [key, attribute] of Object.entries(original.attributes))
          assert.equal(trim.geometry.attributes[key], attribute);
        assert.deepEqual(original.groups, []);
        const [solid, glass] = trim.material;
        assert.equal(solid.transparent, false);
        assert.ok(glass.transparent && !glass.depthWrite && glass.forceSinglePass);
        assert.ok(Math.abs(1 - (1 - glass.opacity) ** 2 - .24) < .01);
        const groups = trim.geometry.groups;
        assert.deepEqual(groups.map(g => g.materialIndex), [0, 1, 0, 1, 0]);
        assert.deepEqual(groups.filter(g => g.materialIndex === 1).map(g => g.count), expected);
        let next = 0;
        for (const { start, count } of groups) {
          assert.equal(start, next);
          assert.equal(count % 3, 0);
          next += count;
        }
        assert.equal(next, original.index.count);
        let releases = 0;
        trim.geometry.addEventListener("dispose", () => releases++);
        preview.dispose();
        assert.equal(releases, 0);
        original.dispose();
        assert.equal(releases, 1);
      } finally { other.dispose(); }
    }
  } finally { await vite.close(); }
});

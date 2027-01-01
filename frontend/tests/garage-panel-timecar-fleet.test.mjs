import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { BufferAttribute, BufferGeometry } from "three";
import seeds from "../src/vehicles/fleetSeeds.json" with { type: "json" };
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { vehicleLodUrl, vehicleModelUrl } from "../src/vehicles/assetCatalog.ts";
import { prepareAdventureFleetTrim } from "../src/vehicles/tools/adventureSurfaces.ts";

test("Timecar startup trim keeps the radiator and drops just the console sheet", () => {
  const { data, vertices: n } = seeds.timecar.find(part => part.name === "trim");
  const bytes = Uint8Array.from(atob(data), ch => ch.charCodeAt(0)).buffer;
  const p = Float32Array.from(new Int16Array(bytes, 0, 3*n), mm => mm/1000);
  const ids = new Uint16Array(bytes, 12*n);
  const trim = new BufferGeometry();
  trim.setAttribute("position", new BufferAttribute(p, 3));
  trim.setAttribute("color", new BufferAttribute(new Uint8Array(bytes, 9*n, 3*n), 3, true));
  trim.setIndex(new BufferAttribute(ids, 1));
  prepareAdventureFleetTrim("timecar", trim);
  const outside = ids.filter(v => Math.abs(p[v*3]) > .085 ||
    (Math.abs(p[v*3+2] + .531) > .004 && Math.abs(p[v*3+2] + .273) > .002));
  assert.equal(ids.length - outside.length, 12);
  assert.deepEqual(trim.index.array, outside);
});

test("Timecar traffic drops only triangles from the two net sheets at every distance", async t => {
  const tiers = ["near", "medium", "far"];
  const urls = [vehicleModelUrl("timecar"), ...tiers.map(tier => vehicleLodUrl("timecar", tier))];
  const files = await Promise.all(urls.map(path => readFile(new URL("../public" + path, import.meta.url))
    .catch(error => { if (error.code !== "ENOENT") throw error; })));
  if (files.some(file => file?.toString("ascii", 0, 4) !== "glTF")) {
    if (process.env.REQUIRE_GARAGE_GLB === "1") assert.fail("Missing Timecar model or distance trim");
    return t.skip("Install the Timecar GLBs");
  }
  const { scene } = await loadVehicleGeometry(files[0]);
  const nets = [7, 8].map(id => scene.getObjectByName("Mesh046_" + id).geometry.attributes.position);
  for (const [tier, count] of [134, 44, 24].entries()) {
    const { scene: reduced } = await loadVehicleGeometry(files[tier + 1]);
    const trim = reduced.getObjectByName("trim").geometry;
    const { index, attributes: { position: p } } = trim;
    prepareAdventureFleetTrim("timecar", trim);
    assert.equal(index.count - trim.index.count, count * 3);
    let kept = 0;
    for (const v of index.array) {
      if (trim.index.array[kept] === v) { kept++; continue; }
      const onNet = nets.some(sheet => {
        for (let j = 0; j < sheet.count; j++) {
          if (Math.hypot(p.getX(v) - sheet.getX(j), p.getY(v) - .63948 - sheet.getY(j),
            p.getZ(v) - sheet.getZ(j)) < .0005) return true;
        }
        return false;
      });
      assert.ok(onNet, tiers[tier] + " must keep every non-net vertex");
    }
    assert.equal(kept, trim.index.count);
    const fitted = trim.index;
    prepareAdventureFleetTrim("timecar", trim);
    assert.equal(trim.index, fitted);
  }
});

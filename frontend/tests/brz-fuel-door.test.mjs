import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial, Raycaster, Vector3 } from "three";
import { createServer } from "vite";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { vehicleLodUrl, vehicleModelUrl } from "../src/vehicles/assetCatalog.ts";
import { fitBrzFuelDoor } from "../src/vehicles/tools/brzFuelDoor.ts";
import { prepareVehicleVisual } from "../src/vehicles/tools/vehicleMaterials.ts";
import { applyShowroomHighlights, applyShowroomPaint } from "../src/game/preview/garageVehiclePaint.ts";

test("BRZ lid keeps the paint draw, shares its buffers and rejects an unfamiliar aperture", () => {
  const geometry = new BufferGeometry();
  const position = new BufferAttribute(new Float32Array(840 * 3), 3);
  geometry.setAttribute("position", position);
  geometry.setAttribute("normal", new BufferAttribute(new Float32Array(840 * 3), 3));
  geometry.setIndex(new BufferAttribute(new Uint16Array(3069), 1));
  const source = new Group(), paint = new MeshStandardMaterial({ name: "paint" });
  const body = new Mesh(geometry, paint);
  body.name = "paint";
  source.add(body);
  const a = source.clone(), b = source.clone();
  fitBrzFuelDoor(a);
  assert.equal(a.children[0].geometry, geometry, "matching counts alone are insufficient");

  [[-.86, .67, -1.51], [-.8, .77, -1.55], [-.81, .71, -1.64], [-.85, .66, -1.55]]
    .forEach((v, i) => position.setXYZ(500 + i, ...v));
  fitBrzFuelDoor(a);
  fitBrzFuelDoor(b);
  fitBrzFuelDoor(a);
  const lid = a.children[0].geometry;
  assert.equal(a.children.length, 1);
  assert.equal(a.children[0].material, paint);
  assert.equal(b.children[0].geometry, lid);
  assert.equal(lid.attributes.position, position);
  assert.notEqual(lid.attributes.normal, geometry.attributes.normal);
  assert.equal(lid.index.count, 3075);
  assert.equal(body.geometry.index.count, 3069);
  assert.equal(geometry.attributes.normal.getX(500), 0);
  let disposed = 0;
  lid.addEventListener("dispose", () => disposed++);
  geometry.dispose();
  assert.equal(disposed, 1);
  paint.dispose();
});

test("the actual BRZ fuel door stays ahead of the liner and follows custom paint and reset", async t => {
  let prepareGarageFleetVehicle;
  for (const [tier, extra] of [["hero", 20], ["near", 9], ["medium", 6], ["far", 2]]) {
    const hero = tier === "hero";
    const url = hero ? vehicleModelUrl("brz") : vehicleLodUrl("brz", tier);
    const bytes = await readFile(new URL("../public" + url, import.meta.url));
    if (bytes.toString("ascii", 0, 4) !== "glTF" && !process.env.REQUIRE_GARAGE_GLB)
      return t.skip("Hydrate the BRZ hero and LOD assets for the render-geometry checks.");
    if (!hero && !prepareGarageFleetVehicle) {
      const vite = await createServer({ configFile: false, appType: "custom", logLevel: "error",
        optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false } });
      t.after(() => vite.close());
      ({ prepareGarageFleetVehicle } = await vite.ssrLoadModule("/src/game/preview/prepareGarageFleetVehicle.ts"));
    }
    const { scene } = await loadVehicleGeometry(bytes);
    const name = hero ? "Mesh167_body_0" : "paint";
    const original = scene.getObjectByName(name), count = original.geometry.index.count;
    const visual = hero ? prepareVehicleVisual(scene, "brz") : prepareGarageFleetVehicle(scene, "brz");
    try {
      const { root } = visual, panel = root.getObjectByName(name);
      assert.equal(panel.geometry.index.count, count + extra * 3, tier);
      assert.ok(panel.geometry.attributes.position === original.geometry.attributes.position);
      assert.ok(panel.material !== original.material);
      root.updateMatrixWorld(true);
      const surfaces = hero ? [panel, root.getObjectByName("BODY_CHASSIS"), root.getObjectByName("Mesh75_body_0")] : [panel];
      // The former dark protrusion was concentrated toward the lower front
      // of the opening, outside a single ray through the center of the cap.
      const probes = hero ? [[.715, -1.56], [.699, -1.519], [.68, -1.51], [.68, -1.55], [.735, -1.6]] : [[.715, -1.56]];
      for (const [y, z] of probes) {
        const ray = new Raycaster(new Vector3(-2, y, z), new Vector3(1, 0, 0));
        const [hit] = ray.intersectObjects(surfaces, false);
        assert.ok(hit?.object === panel && hit.faceIndex >= count / 3, tier + " aperture at " + y + ", " + z);
      }
      const factory = panel.material.color.clone();
      for (const color of ["#1d5094", "#c2455f", undefined]) {
        if (hero) {
          applyShowroomPaint(root, "brz", "factory", color);
          applyShowroomHighlights(root, .45, "metallic", .64, "brz");
          assert.ok(panel.material === root.getObjectByName("Mesh168_body_0").material);
        } else visual.paint({ body: color ?? "factory", finish: "metallic", metallic: .64 });
        assert.equal(panel.material.color.getHexString(), color?.slice(1) ?? factory.getHexString());
        assert.ok(original.material.color.equals(factory), "cached asset kept its factory color");
      }
      assert.equal(original.geometry.index.count, count);
    } finally { visual.dispose(); }
  }
});

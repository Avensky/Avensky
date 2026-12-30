import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { Group, Mesh, MeshStandardMaterial, Raycaster, Texture, Vector3 } from "three";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { vehicleLodUrl, vehicleModelUrl } from "../src/vehicles/assetCatalog.ts";
import { sharedFleetRoughness } from "../src/vehicles/tools/fleetMaterialLibrary.ts";
import { fitMarussiaSurfaces, prepareMarussiaFleetTrim } from "../src/vehicles/tools/marussiaSurfaces.ts";
import { prepareVehicleVisual } from "../src/vehicles/tools/vehicleMaterials.ts";
import { extractWheelAssembly } from "../src/vehicles/tools/vehicleVisualRig.ts";
import { fitWheelWells } from "../src/vehicles/tools/wheelWell.ts";

const tire = "TireRubber_Iner:_2B_C1_9A1";
const corners = ["FL", "FR", "RL", "RR"];

test("wheel finishes stay local to the Interceptor spinner and undo leaves the shared tire atlas live", () => {
  const scene = new Group(), spin = new Group();
  spin.name = "SPIN_FL_GEO";
  const atlas = new Texture(), source = new MeshStandardMaterial({ name: tire, normalMap: atlas });
  const a = new Mesh(undefined, source), b = a.clone(), other = a.clone();
  spin.add(a, b);
  scene.add(spin, other);
  assert.equal(fitMarussiaSurfaces("enforcer", scene), undefined);
  const undo = fitMarussiaSurfaces("interceptor", scene);
  assert.notEqual(a.material, source);
  assert.equal(b.material, a.material);
  assert.equal(other.material, source);
  const shader = { fragmentShader: "#include <normal_fragment_maps>" };
  a.material.onBeforeCompile(shader);
  assert.match(shader.fragmentShader, /texture2D\(normalMap, vNormalMapUv\)\.ag/);
  let releases = 0;
  a.material.addEventListener("dispose", () => releases++);
  atlas.addEventListener("dispose", () => assert.fail("Shared atlas disposed"));
  undo();
  undo();
  assert.equal(releases, 1);
  assert.equal(a.material, source);
  assert.equal(b.material, source);
  assert.equal(source.roughnessMap, null);
});

async function sceneFor(t, path) {
  const bytes = await readFile(new URL("../public" + path, import.meta.url));
  if (bytes.toString("ascii", 0, 35).startsWith("version https://git-lfs.github.com/")) {
    if (process.env.REQUIRE_GARAGE_GLB === "1") assert.fail("Missing " + path);
    t.skip("Hydrate " + path);
    return;
  }
  return (await loadVehicleGeometry(bytes)).scene;
}

for (const model of ["enforcer", "interceptor"]) {
  const enforcer = model === "enforcer";
  test(model + " keeps lamp, plate and fastener meshes across garage and detached road wheels", async t => {
    const scene = await sceneFor(t, vehicleModelUrl(model));
    if (!scene) return;
    const preview = prepareVehicleVisual(scene, model);
    const road = scene.clone(true);
    const carriers = corners.map(c => extractWheelAssembly(road, {
      model, corner: c.toLowerCase(), rootNames: ["WHEEL_" + c],
      isFixedPart: child => child.name === "CALIPER_" + c,
    }).carrier);
    const release = fitWheelWells(road, model, carriers);
    const undo = fitMarussiaSurfaces(model, road, carriers);
    t.after(() => { undo(); release(); preview.dispose(); });
    const badge = enforcer ? "Mesh020_3" : "Mesh083_5";
    for (const root of [preview.root, road]) {
      const { index, attributes: { position } } = root.getObjectByName(badge).geometry;
      assert.equal(index.count, enforcer ? 702 : 78);
      assert.ok(index.array.every(i => Math.abs(position.getZ(i)) < 2 || (enforcer && position.getZ(i) < 0)));
      const attachments = enforcer ? ["Mesh020_6", "Mesh020_8", "Mesh020_13"] : ["Mesh083_18", "Mesh083_4", "Mesh083_22"];
      for (const name of attachments) assert.equal(root.getObjectByName(name).geometry, scene.getObjectByName(name).geometry);
      if (enforcer) {
        const grille = root.getObjectByName("Mesh020_10").material;
        assert.equal(grille.color.getHex(), 0x151a20);
        assert.equal(grille.alphaTest, 0);
        assert.equal(grille.transparent, false);
        assert.equal(grille.map, scene.getObjectByName("Mesh020_10").material.map);
      }
      for (const [i, corner] of corners.entries()) {
        const hub = root === road ? carriers[i] : root.getObjectByName("WHEEL_" + corner);
        if (enforcer) {
          for (const role of ["SPIN", "CALIPER"]) assert.equal(hub.getObjectByName(role + "_" + corner + "_badge").visible, false);
        } else {
          const parts = hub.getObjectByName("SPIN_" + corner + "_GEO").children;
          const material = name => parts.find(p => p.material.name === name).material;
          const rim = material(i < 2 ? "Rim" : "Rim2");
          assert.equal(rim.map, null);
          assert.equal(rim.roughnessMap, sharedFleetRoughness("brushed-alloy"));
          assert.equal(material("Iner:_A4_AC_02").normalMap, null);
          assert.equal(material(tire).roughnessMap, sharedFleetRoughness("rubber-micrograin"));
          assert.ok(material(tire).normalMap);
        }
      }
    }
    assert.equal(scene.getObjectByName(badge).geometry.index.count, enforcer ? 1068 : 330);
  });

  for (const [i, tier] of ["near", "medium", "far"].entries()) {
    test(model + " " + tier + " corrects baked trim and strips only the measured emblem faces", async t => {
      const scene = await sceneFor(t, vehicleLodUrl(model, tier));
      if (!scene) return;
      const trim = scene.getObjectByName("trim");
      const { geometry } = trim;
      const before = geometry.index.count, color = geometry.attributes.color;
      const red = Array.from({ length: color.count }, (_, k) => color.getX(k));
      prepareMarussiaFleetTrim(model, geometry);
      assert.equal(before - geometry.index.count, (enforcer ? [75, 60, 21] : [18, 18, 6])[i]);
      assert.ok(red.some((value, k) => value !== color.getX(k)));
      if (enforcer) {
        scene.updateMatrixWorld(true);
        for (const x of [-.6, -.16, .16, .6]) {
          const ray = new Raycaster(new Vector3(x, .355, 3), new Vector3(0, 0, -1));
          const { a, b, c } = ray.intersectObject(trim)[0].face;
          assert.ok([a, b, c].every(v => color.getX(v) < .03), "Pale grille at x=" + x);
        }
      }
    });
  }
}

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { DoubleSide, Group, Mesh, MeshPhysicalMaterial, PlaneGeometry } from "three";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { vehicleModelUrl } from "../src/vehicles/assetCatalog.ts";
import { applyWindowTone } from "../src/game/preview/windowTones.ts";
import { isVehicleWindowMaterial, prepareVehicleVisual, updateVehicleGlass } from "../src/vehicles/tools/vehicleMaterials.ts";

test("model-specific cabin glass excludes neighboring lenses, seals and chrome", () => {
  for (const [model, pane, trim] of [
    ["sierra", "glass", "glass_clear"], ["mini", "RoofGlass", "HeadlightLens"],
    ["landcruiser", "roof_glass", "lamp_glass"], ["cx30", "sunroof_glass", "chrome"],
  ]) {
    const node = new Group();
    node.name = model === "cx30" ? "door_front_left_window001_2" : "GLASS_GEO";
    assert.equal(isVehicleWindowMaterial(pane, node, model), true, model);
    assert.equal(isVehicleWindowMaterial(trim, node, model), false, trim);
  }
  assert.equal(isVehicleWindowMaterial("glass", undefined, "ae86"), false);
  assert.equal(isVehicleWindowMaterial("GlassAmber", undefined, "charger70"), false);
});

test("unpaired glass stays visible, trim retains transmission and blank rims become opaque", () => {
  const group = new Group(), geometry = new PlaneGeometry();
  const pane = new MeshPhysicalMaterial({ name: "window", transmission: 1 });
  const rim = new MeshPhysicalMaterial({ name: "rim", transmission: 1 });
  const trim = new MeshPhysicalMaterial({ name: "trim", transmission: 1 });
  const tint = new Mesh(geometry, pane);
  tint.name = "WINDSHIELD_TINT";
  group.add(tint, new Mesh(geometry, trim), new Mesh(geometry, rim));
  const prepared = prepareVehicleVisual(group, "brz");
  try {
    assert.equal(prepared.root.getObjectByName(tint.name).visible, true);
    assert.equal(prepared.root.children[1].material.transmission, 1);
    assert.equal(prepared.root.children[2].material.transmission, 0);
    assert.equal(rim.transmission, 1);
    assert.equal(pane.transmission, 1);
  } finally {
    prepared.dispose();
    geometry.dispose();
    rim.dispose();
    trim.dispose();
    pane.dispose();
  }
});

for (const model of ["brz", "skyline34", "cx30", "sierra"]) {
  test(`installed ${model} keeps one tint per pane and preserves cached materials`, async t => {
    const bytes = await readFile(new URL("../public" + vehicleModelUrl(model), import.meta.url));
    if (bytes.toString("ascii", 0, 4) !== "glTF") return t.skip("Install the original vehicle through Git LFS");
    const { scene } = await loadVehicleGeometry(bytes);
    const prepared = prepareVehicleVisual(scene, model);
    const meshes = [];
    prepared.root.traverse(node => { if (node.isMesh) meshes.push(node); });
    try {
      applyWindowTone(prepared.glassMaterials, "clear");
      const panes = meshes.filter(mesh => mesh.visible && prepared.glassMaterials.has(mesh.material));
      assert.equal(panes.length, { brz: 8, skyline34: 1, cx30: 2, sierra: 1 }[model]);
      for (const { material } of panes) {
        assert.equal(material.side, DoubleSide);
        assert.ok(material.transparent && !material.depthWrite && material.transmission === 0);
        assert.equal(material.opacity, .24);
      }
      updateVehicleGlass(prepared.glassMaterials, true, 1);
      assert.ok(panes.every(mesh => Math.abs(mesh.material.opacity - .08) < 1e-6));
      if (model === "brz") {
        const tints = meshes.filter(mesh => mesh.name.endsWith("_TINT"));
        assert.equal(tints.length, 8);
        for (const tint of tints) {
          assert.equal(tint.visible, false);
          assert.ok(panes.includes(prepared.root.getObjectByName(tint.name.slice(0, -5))));
          assert.equal(scene.getObjectByName(tint.name).visible, true);
        }
        assert.equal(prepared.root.getObjectByName("WINDSHIELD_FRAME").material.transparent, false);
      } else if (model === "skyline34") {
        const inner = meshes.find(mesh => mesh.material.name.endsWith("Window_Material1.001"));
        assert.equal(inner.visible, false);
        assert.equal(scene.getObjectByName(inner.name).visible, true);
        assert.ok(panes[0].material.name.endsWith("Window_Material1"));
        assert.equal(meshes.find(mesh => mesh.material.name.endsWith("Paint_Material1")).material.transparent, false);
      } else if (model === "cx30") {
        for (const name of ["black", "chrome", "rim", "tire", "body"]) {
          const mesh = meshes.find(item => item.material.name === name);
          assert.equal(mesh.material.transmission, 0, name);
          assert.equal(mesh.material.transparent, false, name);
          assert.equal(scene.getObjectByName(mesh.name).material.transmission, 1, name);
        }
        assert.ok(meshes.some(mesh => mesh.material.name === "clearglass" && mesh.material.transmission > 0));
      } else {
        assert.equal(panes[0].material.name, "glass");
        assert.ok(meshes.find(mesh => mesh.material.name === "glass_clear").material.transparent);
      }
    } finally { prepared.dispose(); }
  });
}

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ShaderLib } from "three";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { vehicleModelUrl } from "../src/vehicles/assetCatalog.ts";
import { applyTrialPaint } from "../src/vehicles/cosmetics/trialFinish.ts";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";
import { prepareVehicleVisual } from "../src/vehicles/tools/vehicleMaterials.ts";

const id = "stage-supra-1998";
const materials = root => {
  const slots = new Map();
  root.traverse(mesh => { if (mesh.isMesh) slots.set(mesh, mesh.material); });
  return slots;
};

test("Emberline matches the portrait and restores after a solid repaint without changing the wing or lights", async t => {
  const bytes = await readFile(new URL("../public" + vehicleModelUrl("supra-1998"), import.meta.url));
  if (bytes.toString("ascii", 0, 4) !== "glTF" && process.env.REQUIRE_GARAGE_GLB !== "1")
    return t.skip("Install A80");
  const { scene } = await loadVehicleGeometry(bytes);
  const copy = scene.clone(true);
  const source = materials(copy);
  const restore = prepareTrialSurfaces(id, copy);
  const portrait = prepareVehicleVisual(scene, "supra-1998");
  t.after(() => portrait.dispose());
  for (const root of [copy, portrait.root]) {
    const body = [...materials(root).values()].filter(m => m.name === "wigeon");
    assert.equal(body.length, 7);
    for (const m of body) {
      assert.equal(m.color.getHexString(), "ea510e");
      assert.ok(!m.transparent && m.depthWrite);
    }
    for (const name of ["bumper_f0001_5", "bonnet_ok001_2"]) {
      const badge = root.getObjectByName(name);
      assert.ok(!badge.visible || !badge.material.visible, name);
    }
  }

  const hatch = copy.getObjectByName("boot_ok001_2");
  const indices = hatch.geometry.index.array;
  // The mask must never interpolate between a wing/wiper and a hatch vertex.
  for (let i = 0; i < indices.length; i += 3) {
    assert.equal(indices[i] < 1050, indices[i+1] < 1050);
    assert.equal(indices[i] < 1050, indices[i+2] < 1050);
  }
  const factory = materials(copy);
  for (const color of ["#c41b24", "#962480"]) {
    const reset = applyTrialPaint(copy, id, { color, finish: "Gloss" });
    for (const [mesh, m] of factory) {
      if (m.name !== "wigeon") {
        assert.equal(mesh.material, m, mesh.name);
        continue;
      }
      assert.equal(mesh.material.color.getHexString(), color.slice(1));
      assert.equal(mesh.material.defines.AV_A80_SOLID, 1);
      assert.equal(m.defines.AV_A80_SOLID, undefined);
      assert.equal(portrait.root.getObjectByName(mesh.name).material.color.getHexString(), "ea510e");
    }
    const shader = { ...ShaderLib.standard, uniforms: {} };
    hatch.material.onBeforeCompile(shader);
    assert.match(shader.vertexShader, /gl_VertexID < 1050/);
    assert.match(shader.fragmentShader, /#ifndef AV_A80_SOLID[\s\S]*?#endif\s*[^]*?if \(a80Panel\.w/);
    reset();
    for (const [mesh, m] of factory) assert.equal(mesh.material, m, mesh.name);
  }
  restore();
  for (const [mesh, m] of source) assert.equal(mesh.material, m, mesh.name);
});

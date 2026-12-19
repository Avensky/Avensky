import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, ShaderLib } from "three";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { vehicleLodUrl, vehicleModelUrl } from "../src/vehicles/assetCatalog.ts";
import { prepareVehicleVisual } from "../src/vehicles/tools/vehicleMaterials.ts";
import { splitAe86DriverDoor } from "../src/game/preview/ae86DriverDoor.ts";
import { applyShowroomPaint } from "../src/game/preview/garageVehiclePaint.ts";
import { prepareGarageMirrors, prepareGarageMirrorTrim } from "../src/game/preview/garageMirrors.ts";
import { prepareGaragePointLights } from "../src/game/preview/garagePointLights.ts";
import { garagePaintedFinish } from "../src/game/preview/garagePaintedFinish.ts";

function compile(material) {
  const shader = { ...ShaderLib.standard, uniforms: {} };
  material.onBeforeCompile(shader, {});
  assert.match(shader.fragmentShader, /getIBLRadiance/);
  return shader;
}

test("an unrelated re-export with a matching glass name keeps its stock surface", () => {
  const mesh = new Mesh(new BoxGeometry(), new MeshStandardMaterial({ name: "int1.001" }));
  mesh.name = "MIRROR_LEFT_GLASS";
  const source = mesh.material;
  assert.equal(prepareGarageMirrors(new Group().add(mesh), "camaro", new Set()), undefined);
  assert.equal(mesh.material, source);
  mesh.geometry.dispose(); source.dispose();
});

const expected = { brz: 3, camaro: 3, ae86: 1, cx30: 2, fortuner: 2, mini: 1,
  enforcer: 1, interceptor: 1, landcruiser: 1, "supra-1998": 1 };
for (const [id, count] of Object.entries(expected)) {
  test(id + " reflects the garage on glass alone and owns just one new material", async t => {
    const raw = await readFile(new URL("../public" + vehicleModelUrl(id), import.meta.url));
    if (raw.toString("ascii", 0, 4) !== "glTF" && process.env.REQUIRE_GARAGE_GLB !== "1") return t.skip("Hydrate " + id);
    const { scene } = await loadVehicleGeometry(raw);
    const visual = prepareVehicleVisual(scene, id);
    const before = new Map();
    visual.root.traverse(o => { if (o.isMesh) before.set(o, [o.geometry, o.material]); });
    const total = visual.materials.size;
    const mirror = prepareGarageMirrors(visual.root, id, visual.materials);
    assert.equal(visual.materials.size, total + 1);
    assert.ok(mirror.metalness > .9 && mirror.roughness < .1);
    const changed = [];
    for (const [mesh, [geometry, material]] of before) {
      assert.equal(mesh.geometry, geometry);
      if (mesh.material !== material) {
        assert.equal(mesh.material, mirror);
        assert.notEqual(scene.getObjectByName(mesh.name).material, mirror);
        changed.push(mesh.name);
      }
    }
    assert.equal(changed.length, count);
    if (id === "camaro") assert.deepEqual(changed.sort(), ["MIRROR_LEFT_GLASS", "MIRROR_RIGHT_GLASS", "REARVIEW_MIRROR"]);
    if (id === "brz") assert.deepEqual(changed.sort(), ["Mesh125_mirror_0", "Mesh142_mirror_0", "Mesh154_mirror_0"]);
    if (id === "supra-1998") assert.deepEqual(changed, ["int_2"], "shared bumper chrome is untouched");
    const split = id === "ae86" ? splitAe86DriverDoor(visual.root) : undefined;
    if (id === "ae86") assert.equal(visual.root.getObjectByName("door_right_driver_8").material, mirror);
    prepareGaragePointLights(visual.root, "vehicle");
    compile(mirror);
    const color = mirror.color.clone();
    applyShowroomPaint(visual.root, id, "factory", "#ee1177");
    assert.ok(mirror.color.equals(color));
    let disposed = 0;
    mirror.addEventListener("dispose", () => disposed++);
    split?.(); visual.dispose();
    assert.equal(disposed, 1);
  });
}

for (const id of ["brz", "camaro"]) for (const level of ["near", "medium"]) {
  test(id + " " + level + " browse mirrors use three whole islands in the original trim draw", async t => {
    const raw = await readFile(new URL("../public" + vehicleLodUrl(id, level), import.meta.url));
    if (raw.toString("ascii", 0, 4) !== "glTF" && process.env.REQUIRE_GARAGE_GLB !== "1")
      return t.skip("Hydrate " + id + " " + level);
    const { scene } = await loadVehicleGeometry(raw);
    const mesh = scene.getObjectByName("trim"), material = mesh.material.clone();
    const { index, groups } = mesh.geometry;
    const indices = index.array.slice();
    material.onBeforeCompile = garagePaintedFinish;
    prepareGarageMirrorTrim(mesh.geometry, id, material);
    const { vertexShader, uniforms } = compile(material);
    assert.match(vertexShader, /gl_VertexID/);
    assert.deepEqual(index.array, indices);
    assert.equal(groups.length, 0);
    const ranges = uniforms.garageMirrors.value;
    const face = v => ranges.findIndex((min, i) => i % 2 === 0 && v >= min && v <= ranges[i + 1]);
    const seen = new Set();
    for (let i = 0; i < indices.length; i += 3) {
      const f = face(indices[i]);
      assert.equal(f, face(indices[i + 1]));
      assert.equal(f, face(indices[i + 2]));
      seen.add(f);
    }
    assert.deepEqual(seen, new Set([-1, 0, 2, 4]));
    material.dispose();
  });
}

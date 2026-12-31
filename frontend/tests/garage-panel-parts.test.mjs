import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { Box3, BoxGeometry, Mesh, MeshStandardMaterial, Texture, Vector3 } from "three";
import { visibleParts } from "../scripts/garage-tire-fit.mjs";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { prepareGaragePointLights } from "../src/game/preview/garagePointLights.ts";
import { applyShowroomPaint } from "../src/game/preview/garageVehiclePaint.ts";
import { vehicleDetailViews } from "../src/game/preview/vehicleDetailViews.ts";
import { vehicleModelUrl } from "../src/vehicles/assetCatalog.ts";
import { panelMeshNames } from "../src/vehicles/cosmetics/fleetPanelFits.ts";
import { WRAP_FITS } from "../src/vehicles/cosmetics/garageStyles.ts";
import { applyPanelPrint } from "../src/vehicles/cosmetics/garageWrap.ts";
import { mountWorkshopPaint } from "../src/vehicles/cosmetics/panelFinish.ts";
import { partColors, partSurfaces } from "../src/vehicles/cosmetics/partPaint.ts";
import { batchStaticVehicleMeshes, staticVehicleBatchSources } from "../src/vehicles/tools/staticVehicleBatches.ts";
import { prepareVehicleVisual } from "../src/vehicles/tools/vehicleMaterials.ts";

const colors = {
  leftDoorColor: "#ed2820", rightDoorColor: "#3232f0", frontBumperColor: "#ffb100",
  rearBumperColor: "#e852ba", mirrorCapsColor: "#15ee06", spoilerColor: "#00ffe6", roofColor: "#292e34",
};
function compile(material) {
  const shader = {uniforms: {}, vertexShader: "#include <begin_vertex>",
    fragmentShader: "#include <map_fragment>\n#include <color_fragment>\n#include <roughnessmap_fragment>"};
  material.onBeforeCompile(shader, {});
  return shader;
}

test("parts reject swapped geometry, unknown cars and untrusted batch metadata", async () => {
  assert.deepEqual(partColors("constructor"), []);
  assert.deepEqual(partColors("ae86"), []);
  const geometry = new BoxGeometry(), material = new MeshStandardMaterial({name: "ext.001"});
  const mesh = new Mesh(geometry, material);
  mesh.name = "DOOR_LEFT";
  mesh.userData.staticVehicleParts = [{ name: "FRONT_BUMPER" }];
  const paint = mountWorkshopPaint(mesh, "camaro");
  await paint.update(colors);
  assert.equal(mesh.material, material);
  paint.dispose();
  geometry.dispose();
  material.dispose();
});

test("a panel cloned after a preview retains the exact factory color on reset", () => {
  const material = new MeshStandardMaterial({ name: "body" });
  material.color.setRGB(.31415, .67123, .8214);
  const original = material.color.clone();
  const source = new Mesh(new BoxGeometry(), material);
  applyShowroomPaint(source, "brz", "factory", "#0000ff");
  const panel = new Mesh(source.geometry, material.clone());
  applyShowroomPaint(panel, "brz", "factory");
  assert.ok(panel.material.color.equals(original));
  assert.equal(material.color.getHexString(), "0000ff");
  panel.material.dispose();
  material.dispose();
  source.geometry.dispose();
});

for (const model of ["brz", "camaro", "supra-1998"]) {
  test(model + " keeps independent part colors through batching, wraps and reset", async t => {
    const bytes = await readFile(new URL("../public" + vehicleModelUrl(model), import.meta.url));
    if (bytes.toString("ascii", 0, 4) !== "glTF" && process.env.REQUIRE_GARAGE_GLB !== "1")
      return t.skip("Hydrate " + model);
    const { scene } = await loadVehicleGeometry(bytes);
    const car = prepareVehicleVisual(scene, model), { root } = car;
    root.updateMatrixWorld(true);
    const box = new Box3().setFromObject(root, true);
    const shots = vehicleDetailViews(box, box, model);
    const expected = partSurfaces(model);
    const selected = Object.keys(colors).filter(k => model === "brz" || k !== "spoilerColor");
    assert.deepEqual(partColors(model), selected);
    for (const surface of expected) {
      const mesh = root.getObjectByName(surface.mesh);
      const { index, attributes: { position } } = mesh.geometry;
      assert.equal(mesh.material.name, surface.material);
      assert.equal(position.count, surface.vertices);
      assert.equal(index.count, surface.indices);
      if (surface.color.endsWith("DoorColor")) {
        const side = surface.color === "leftDoorColor" ? 1 : -1;
        const center = new Box3().setFromObject(mesh, true).getCenter(new Vector3());
        const shot = shots[side === 1 ? "leftDoor" : "rightDoor"];
        assert.ok((center.x - box.getCenter(new Vector3()).x) * side > 0);
        assert.ok((shot.eye.x - center.x) * side > 0, "inspection camera faces the painted side");
      }
      if (surface.roof) {
        const roof = i => surface.roof.some(([a,b]) => i >= a && i < b);
        const point = new Vector3();
        let faces = 0;
        for (let i = 0; i < index.count; i += 3) {
          const selected = roof(index.getX(i));
          assert.equal(selected, roof(index.getX(i+1)));
          assert.equal(selected, roof(index.getX(i+2)));
          if (!selected) continue;
          faces++;
          point.fromBufferAttribute(position, index.getX(i)).applyMatrix4(mesh.matrixWorld);
          assert.ok(point.y > box.min.y + .85 * (box.max.y - box.min.y));
        }
        assert.ok(faces > 0 && shots.roof.eye.y > box.max.y);
      }
      if (!surface.mirrorVertices) continue;
      for (let i = 0; i < index.count; i += 3) {
        const cap = n => index.getX(i + n) < surface.mirrorVertices;
        assert.equal(cap(0), cap(1), "no split mirror triangles");
        assert.equal(cap(0), cap(2), "no split mirror triangles");
      }
    }
    const releaseLights = prepareGaragePointLights(root, "vehicle");
    const batches = batchStaticVehicleMeshes(root, { protectedNames: panelMeshNames(model) });
    const before = visibleParts(root), saved = new Map();
    root.traverse(m => { if (m.isMesh) saved.set(m, [m.material, m.geometry]); });
    const paint = mountWorkshopPaint(root, model);
    const style = { ...colors, body: "#adadad", trunkColor: "#cc2200", trunkArt: "rally" };
    await paint.update(style);
    applyShowroomPaint(root, model, "factory", style.body);
    const captured = [], seen = new Set();
    for (const [mesh, [material, geometry]] of saved) {
      assert.equal(mesh.geometry, geometry);
      const sources = staticVehicleBatchSources(mesh) ?? [mesh];
      const hits = sources.map(s => expected.find(f => f.mesh === s.name)).filter(Boolean);
      if (!hits.length) {
        if (!panelMeshNames(model).includes(mesh.name)) assert.equal(mesh.material, material, mesh.name);
        continue;
      }
      const shader = compile(mesh.material);
      assert.match(mesh.material.customProgramCacheKey(), /garage-point-lights-vehicle/);
      const keys = new Set(hits.flatMap(h => h.mirrorVertices ? ["mirrorCapsColor", h.color] : [h.color]));
      const masked = sources.length > 1 || !!hits[0].mirrorVertices || !!hits[0].roof;
      if (masked) assert.match(shader.vertexShader, /gl_VertexID/);
      if (model === "camaro") {
        if (keys.has("mirrorCapsColor")) {
          assert.match(shader.fragmentShader, /if \(avPartColor.r >= 0.0\) \{\s*diffuseColor.rgb = avPartColor;/);
        } else assert.match(shader.fragmentShader, /neutral \* paintBand/);
      }
      if (keys.has("spoilerColor")) assert.equal(shader.uniforms.avtrunkDesign.value, 2);
      [...keys].forEach((key, i) => {
        const uniform = shader.uniforms[masked ? "avPart" + i : "avPartColor"];
        assert.equal(uniform.value.getHexString(), colors[key].slice(1), key);
        seen.add(key);
        captured.push({ mesh, uniform, key, version: mesh.material.version });
      });
    }
    assert.deepEqual([...seen].sort(), selected.sort());
    if (model === "camaro") {
      const shell = captured.find(item => item.key === "roofColor").mesh;
      const fender = compile(shell.material);
      const hood = compile(root.getObjectByName("HOOD_2").material);
      const trunk = compile(root.getObjectByName("TRUNK_WING").material);
      assert.match(fender.vertexShader, /avShellLocal/);
      assert.match(fender.fragmentShader, /avFenderTint/);
      const tint = fender.uniforms.avFenderTint.value;
      assert.ok(tint.r < 0);
      await paint.update({ ...style, hoodArt:"spear", hoodAccent:"#c51226", trunkArt:"factory" });
      assert.equal(hood.uniforms.avhoodDesign.value, 6);
      assert.equal(hood.uniforms.avhoodAccent.value.getHexString(), "c51226");
      assert.equal(trunk.uniforms.avtrunkDesign.value, 0);
      assert.equal(tint.getHexString(), "c51226");
      await paint.update({ ...style, hoodArt:"spear", hoodAccent:"#2288ee" });
      assert.equal(tint.getHexString(), "2288ee");
      await paint.update({ ...style, hoodArt:"rally", hoodAccent:"#c51226" });
      assert.ok(tint.r < 0, "legacy rally has no fender decals");
    }
    await paint.update({ ...style, leftDoorColor: "#bb7799" });
    for (const { mesh, uniform, key, version } of captured) {
      assert.equal(mesh.material.version, version, "changing a swatch needs no program rebuild");
      assert.equal(uniform.value.getHexString(), key === "leftDoorColor" ? "bb7799" : colors[key].slice(1));
    }
    const texture = new Texture();
    const remove = applyPanelPrint(root, model, WRAP_FITS[model], texture);
    const door = captured.find(entry => entry.key === "leftDoorColor");
    const { fragmentShader, uniforms } = compile(door.mesh.material);
    assert.equal(uniforms.avenskyPrint.value, texture);
    assert.ok(fragmentShader.indexOf("avPartColor.r") < fragmentShader.indexOf("vec4 vinyl"));
    remove();
    texture.dispose();
    await paint.update({});
    applyShowroomPaint(root, model, "factory");
    for (const { uniform } of captured) assert.ok(uniform.value.r < 0);
    assert.deepEqual(visibleParts(root), before);
    paint.dispose();
    for (const [mesh, [material, geometry]] of saved) {
      assert.equal(mesh.material, material);
      assert.equal(mesh.geometry, geometry);
    }
    batches.dispose();
    releaseLights();
    car.dispose();
  });
}

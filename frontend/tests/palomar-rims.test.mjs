import test from "node:test";
import assert from "node:assert/strict";
import { Group, Mesh, MeshPhysicalMaterial, ShaderLib, Texture } from "three";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";
import { civicPalomarSurface } from "../src/vehicles/tools/civicPalomar.ts";
import { applyTrialPaint } from "../src/vehicles/cosmetics/trialFinish.ts";

const id = "review-bmw-m3-e46-gtr-2005";
function material(slot = 5, name = "m:MAT_Tire_Brake_048") {
  const map = new Texture({ width: 256, height: 256 });
  map.flipY = false;
  const m = new MeshPhysicalMaterial({ name, map, normalMap: map.clone(), metalness: .5, roughness: 0 });
  m.userData.avenlab = { id: "material_" + slot };
  return m;
}

function fragment(m) {
  const shader = { fragmentShader: ShaderLib.physical.fragmentShader };
  m.onBeforeCompile(shader);
  return shader.fragmentShader;
}

test("Palomar repairs the shared caliper and factory spoke atlas without replacing wheel parts", () => {
  const root = new Group(), original = material(), rim = new Mesh(undefined, original);
  const caliper = new Mesh(undefined, original);
  const rotor = new Mesh(undefined, material(6, "m:MAT_Details_Disk1"));
  const panel = new Mesh(undefined, material(3, "m:MAT_Carpaint_Blue1"));
  root.add(rim, caliper, rotor, panel);
  const before = root.children.map(mesh => [mesh.geometry, mesh.material]);
  const undo = prepareTrialSurfaces(id, root);
  const factory = rim.material;
  assert.notEqual(factory, original);
  assert.equal(caliper.material, factory);
  assert.equal(factory.map, original.map);
  assert.equal(factory.normalMap, original.normalMap);
  assert.equal(rotor.material.map, before[2][1].map);
  assert.equal(rotor.material.normalMap, before[2][1].normalMap);
  for (const m of [rotor.material, original]) assert.equal(fragment(m), ShaderLib.physical.fragmentShader);
  const shader = fragment(factory);
  assert.match(shader, /texel\.x >= 26\.0 .*texel\.x < 230\.0 .*texel\.y >= 78\.0 .*texel\.y < 131\.0/);
  assert.match(shader, /diffuse \* vec3\(\.25016, 0\., 0\.\)/);
  assert.match(shader, /normal = nonPerturbedNormal/);
  assert.match(shader, /texel\.x >= 128\.0 .*texel\.x < 192\.0 .*texel\.y >= 192\.0/);
  assert.match(shader, /all\(equal\(diffuse, vec3\(1\.0\)\)\)/);
  assert.match(shader, /roughnessFactor = max\(roughnessFactor, \.40\)/);
  assert.ok(shader.indexOf("normal = nonPerturbedNormal") > shader.indexOf("#include <normal_fragment_maps>"));
  assert.ok(shader.indexOf("metalnessFactor = .68") < shader.indexOf("#include <lights_physical_fragment>"));
  const reset = applyTrialPaint(root, id, { color: "#196173", finish: "Satin" });
  assert.equal(panel.material.color.getHex(), 0x196173);
  assert.equal(rim.material, factory);
  reset();
  undo();
  root.children.forEach((mesh, i) => {
    assert.equal(mesh.geometry, before[i][0]);
    assert.equal(mesh.material, before[i][1]);
  });
});

test("Palomar wheel finish skips unrelated, resized and remapped textures", () => {
  const shifted = material(), resized = material(), flipped = material();
  shifted.map.offset.x = .1;
  resized.map.image.width = 512;
  flipped.map.flipY = true;
  for (const m of [material(6), material(5, "other"), shifted, resized, flipped]) {
    assert.equal(fragment(civicPalomarSurface(id, m)), ShaderLib.physical.fragmentShader);
  }
  assert.equal(civicPalomarSurface("review-tacoma-baja", material()), undefined);
});

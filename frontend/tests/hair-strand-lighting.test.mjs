import test from "node:test";
import assert from "node:assert/strict";
import { BufferGeometry, DoubleSide, Float32BufferAttribute, FrontSide, MeshStandardMaterial } from "three";
import { softenHairStrandLighting } from "../src/game/characters/fittedWardrobe/hairStrandLighting.ts";
import { prepareSpaceBunsHairline } from "../src/game/characters/fittedWardrobe/spaceBunsHairline.ts";

test("Space Buns tints the real scalp at the fringe join without replacing face shading", () => {
  const face = new MeshStandardMaterial({ name: "MAT_SkinFace" });
  face.onBeforeCompile = shader => { shader.fragmentShader = "// face cosmetics\n" + shader.fragmentShader; };
  const coverage = prepareSpaceBunsHairline(face);
  const shader = { vertexShader: "#include <begin_vertex>", fragmentShader: "#include <color_fragment>", uniforms: {} };
  face.onBeforeCompile(shader);
  assert.match(shader.vertexShader, /vSpaceBunsBind = position/);
  assert.match(shader.fragmentShader, /face cosmetics/);
  assert.match(shader.fragmentShader, /join \* spaceBunsScalpVisible/);
  assert.equal(shader.uniforms.spaceBunsScalpVisible.value, 0);
  coverage.setVisible(true);
  assert.equal(shader.uniforms.spaceBunsScalpVisible.value, 1);
  const original = shader.uniforms.spaceBunsScalpTint.value.getHexString();
  coverage.setPalette({ roots: "#101010", base: "#303030" });
  assert.notEqual(shader.uniforms.spaceBunsScalpTint.value.getHexString(), original);
  coverage.setPalette({}, true);
  assert.equal(shader.uniforms.spaceBunsScalpTint.value.getHexString(), original);
});

test("strand lighting keeps Flora's baked normals and skips ribbons and cutout cards", () => {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute([0, 1.6, 0], 3));
  geometry.setAttribute("_avensky_groom", new Float32BufferAttribute([.2, .4, 2], 3));
  function prepare(cut, name = "Wave strands", alphaTest = 0) {
    const material = new MeshStandardMaterial({ name, side: DoubleSide, alphaTest });
    material.onBeforeCompile = shader => { shader.vertexShader += "\n// existing dye"; };
    softenHairStrandLighting(cut, geometry, material);
    const shader = { vertexShader: "#include <beginnormal_vertex>", fragmentShader: "#include <roughnessmap_fragment>" };
    material.onBeforeCompile(shader);
    assert.match(shader.vertexShader, /existing dye/);
    return { material, shader };
  }
  for (const cut of ["Amber_01", "Bridget_01", "Camille_01", "Elara_01", "Hazel_01", "Iris_01",
    "Isabelle_01", "Jasmine_01", "Luna_01", "Pixie_01", "Ruby_01", "Scarlett_01", "Sophie_01", "Yuki_01"]) {
    const { material, shader } = prepare(cut);
    assert.equal(material.side, FrontSide);
    assert.match(shader.vertexShader, /lockBlend = 0\.70/);
  }
  const jasmine = prepare("Jasmine_01");
  const amber = prepare("Amber_01");
  const camille = prepare("Camille_01");
  const elara = prepare("Elara_01");
  const iris = prepare("Iris_01");
  assert.match(jasmine.shader.vertexShader, /crownSection = .*step\(1\.5, _avensky_groom\.z\)/);
  assert.match(amber.shader.vertexShader, /crownSection = .*step\(3\.5, _avensky_groom\.z\)/);
  assert.match(camille.shader.vertexShader, /smoothstep\(1\.47, 1\.59, position\.y\)/);
  assert.match(camille.shader.vertexShader, /mix\(lockNormal, position - bunCenter, bun\)/);
  assert.match(camille.shader.vertexShader, /mix\(0\.70, 0\.87, sideLength\)/);
  assert.doesNotMatch(amber.shader.vertexShader, /bunCenter/);
  assert.match(elara.shader.vertexShader, /smoothstep\(1\.45, 1\.6, position\.y\)/);
  assert.match(iris.shader.vertexShader, /crownSection = .*step\(6\.5, _avensky_groom\.z\)/);
  assert.match(jasmine.shader.vertexShader, /mix\(lockBlend, 0\.92, crownSection \* crownHeight\)/);
  assert.equal(new Set([jasmine, amber, camille, elara, iris].map(({ material }) => material.customProgramCacheKey())).size, 5);
  const bob = prepare("Bridget_01");
  assert.match(bob.shader.vertexShader, /smoothstep\(0\.72, 0\.98, _avensky_groom\.x\)/);
  assert.match(bob.shader.vertexShader, /mix\(lockBlend, 0\.87, bobTip\)/);
  assert.match(bob.shader.fragmentShader, /mix\(roughnessFactor, 0\.92, bobTipRoughness\)/);
  assert.doesNotMatch(amber.shader.fragmentShader, /bobTipRoughness/);
  assert.notEqual(bob.material.customProgramCacheKey(), prepare("Hazel_01").material.customProgramCacheKey());
  const mia = prepare("Mia_01", "Ponytail");
  assert.equal(mia.material.side, DoubleSide);
  assert.match(mia.shader.vertexShader, /lockBlend = 0\.38/);
  for (const { material, shader } of [prepare("Flora_01"), prepare("Space_Buns"), prepare("Jasmine_01", "BowAcc"), prepare("Mia_01", "Cards", .35)]) {
    assert.equal(material.side, DoubleSide);
    assert.doesNotMatch(shader.vertexShader, /lockBlend/);
  }
});

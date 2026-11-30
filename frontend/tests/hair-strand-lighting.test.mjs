import test from "node:test";
import assert from "node:assert/strict";
import { BufferGeometry, DoubleSide, Float32BufferAttribute, FrontSide, MeshStandardMaterial } from "three";
import { softenHairStrandLighting } from "../src/game/characters/fittedWardrobe/hairStrandLighting.ts";

test("strand lighting keeps Flora's baked normals and skips ribbons and cutout cards", () => {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute([0, 1.6, 0], 3));
  geometry.setAttribute("_avensky_groom", new Float32BufferAttribute([.2, .4, 2], 3));
  function prepare(cut, name = "Wave strands", alphaTest = 0) {
    const material = new MeshStandardMaterial({ name, side: DoubleSide, alphaTest });
    material.onBeforeCompile = shader => { shader.vertexShader += "\n// existing dye"; };
    softenHairStrandLighting(cut, geometry, material);
    const shader = { vertexShader: "#include <beginnormal_vertex>" };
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
  const mia = prepare("Mia_01", "Ponytail");
  assert.equal(mia.material.side, DoubleSide);
  assert.match(mia.shader.vertexShader, /lockBlend = 0\.38/);
  for (const { material, shader } of [prepare("Flora_01"), prepare("Space_Buns"), prepare("Jasmine_01", "BowAcc"), prepare("Mia_01", "Cards", .35)]) {
    assert.equal(material.side, DoubleSide);
    assert.doesNotMatch(shader.vertexShader, /lockBlend/);
  }
});

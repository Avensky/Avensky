import test from "node:test";
import assert from "node:assert/strict";
import { BufferGeometry, DoubleSide, Float32BufferAttribute, FrontSide, MeshStandardMaterial, Texture } from "three";
import { softenHairStrandLighting } from "../src/game/characters/fittedWardrobe/hairStrandLighting.ts";
import { prepareSpaceBunsHairline, shapeSpaceBunsFringe, softenSpaceBunsCards } from "../src/game/characters/fittedWardrobe/spaceBunsHairline.ts";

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

test("Space Buns sweeps its forehead cards forward before skinning", () => {
  for (const name of ["Fringe cards", "Hairline wisps", "Scalp roots", "Bun cards", "Back cards"]) {
    const material = new MeshStandardMaterial({ name: `Space Buns · ${name}` });
    const shader = { vertexShader: "#include <begin_vertex>\n#include <skinning_vertex>" };
    shapeSpaceBunsFringe(material);
    material.onBeforeCompile(shader);
    const sweep = shader.vertexShader.indexOf("transformed += vec3(0.0, -0.030, 0.014) * fringe;");
    if (name === "Bun cards" || name === "Back cards") assert.equal(sweep, -1);
    else assert.ok(sweep > 0 && sweep < shader.vertexShader.indexOf("#include <skinning_vertex>"));
  }
});

test("both Space Buns softening passes reach all seven materials and preserve the strand cutouts", () => {
  for (const name of ["Main cards", "Fringe cards", "Bun cards", "Back cards", "Scalp roots", "Root strands", "Hairline wisps"]) {
    const material = new MeshStandardMaterial({ name: `Space Buns · ${name}`, map: new Texture(), side: DoubleSide, alphaTest: .28 });
    material.onBeforeCompile = shader => { shader.fragmentShader += "\n// hair dye"; };
    softenSpaceBunsCards(material);
    const shader = { vertexShader: "#include <skinnormal_vertex>", fragmentShader: "#include <color_fragment>\n#include <normal_fragment_maps>" };
    material.onBeforeCompile(shader);
    assert.match(shader.fragmentShader, /hair dye/);
    assert.match(shader.fragmentShader, /fiberLight/);
    assert.match(shader.fragmentShader, /normal = normalize\(mix\(normal, outward/);
    assert.equal(material.alphaTest, .28);
    assert.equal(material.side, DoubleSide);
  }
});

function prepareStrands(cut, { name = "Wave strands", alphaTest = 0, map = null, tagged = true } = {}) {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute([0, 1.6, 0], 3));
  if (tagged) geometry.setAttribute("_avensky_groom", new Float32BufferAttribute([.2, .4, 2], 3));
  const material = new MeshStandardMaterial({ name, side: DoubleSide, alphaTest, map });
  material.onBeforeCompile = shader => { shader.vertexShader += "\n// existing dye"; };
  softenHairStrandLighting(cut, geometry, material);
  const shader = { vertexShader: "#include <beginnormal_vertex>\n#include <begin_vertex>\n#include <skinning_vertex>", fragmentShader: "#include <roughnessmap_fragment>" };
  material.onBeforeCompile(shader);
  assert.match(shader.vertexShader, /existing dye/);
  return { material, shader };
}

test("every native recipe softens the full fiber and widens free lengths before skinning", async () => {
  const { readdir, readFile } = await import("node:fs/promises");
  const recipes = new URL("../../scripts/hair/curves/", import.meta.url);
  for (const file of (await readdir(recipes)).filter(file => file.endsWith(".json"))) {
    const { mesh } = JSON.parse(await readFile(new URL(file, recipes), "utf8"));
    const { material, shader } = prepareStrands(mesh);
    assert.equal(material.side, FrontSide, mesh);
    assert.ok(material.roughness >= .82, mesh);
    assert.match(shader.vertexShader, /alongLock/, mesh);
    const width = shader.vertexShader.indexOf("transformed += normal");
    assert.ok(width > 0 && width < shader.vertexShader.indexOf("#include <skinning_vertex>"), mesh);
    assert.match(shader.fragmentShader, /max\(roughnessFactor, mix\(0.82, 0.94/, mesh);
    assert.equal(shader.vertexShader.includes("belowNape"), mesh === "Sophie_01", mesh);
  }
  const variants = ["Amber_01", "Flora_01", "Camille_01", "Sophie_01", "Mia_01"];
  assert.equal(new Set(variants.map(id => prepareStrands(id).material.customProgramCacheKey())).size, variants.length);
});

test("the native finish excludes accessories, legacy caps and untagged meshes", () => {
  for (const [cut, options] of [["Sophie_01", { name: "Post circle.001" }], ["hair-01", {}],
    ["Space_Buns", {}], ["Sophie_01", { tagged: false }], ["Mia_01", { name: "Mia ponytail tie" }]]) {
    const { material, shader } = prepareStrands(cut, options);
    assert.equal(material.side, DoubleSide);
    assert.doesNotMatch(shader.vertexShader, /lockBlend|fiberWidth|belowNape/);
  }
});

test("Mia softens its two-sided atlas without inflating the cards", () => {
  const mia = prepareStrands("Mia_01", { name: "AVSK_REALISM_Hair_08_espresso", alphaTest: .28, map: new Texture() });
  assert.equal(mia.material.side, DoubleSide);
  assert.ok(mia.material.alphaTest > .20 && mia.material.alphaTest < .28);
  assert.equal(mia.material.normalScale.x, .55);
  assert.match(mia.shader.fragmentShader, /max\(roughnessFactor/);
  assert.doesNotMatch(mia.shader.vertexShader, /fiberWidth|lockNormal/);
});

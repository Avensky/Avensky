import assert from "node:assert/strict";
import test from "node:test";
import { DoubleSide, MeshStandardMaterial, ShaderLib, Texture } from "three";
import { fitCurlyCards } from "../src/game/characters/fittedWardrobe/curlyFit.ts";

test("the Curly fits keep the atlas cutout and apply their own drape before skinning", () => {
  const keys = new Set();
  for (const [cut, offset] of [
    ["Curly_01", "0.022 * nape"], ["Curly_02", "0.025 * tail"], ["Curly_03", "0.006 * fringe"],
  ]) {
    const texture = new Texture();
    texture.channel = 3;
    const material = new MeshStandardMaterial({ map: texture, alphaTest: .28, side: DoubleSide });
    material.customProgramCacheKey = () => "dye";
    material.onBeforeCompile = shader => { shader.uniforms.dye = { value: 1 }; };
    fitCurlyCards(cut, material);
    const shader = { ...ShaderLib.standard, uniforms: {} };
    material.onBeforeCompile(shader);
    assert.ok(shader.vertexShader.indexOf(offset) >= 0);
    assert.ok(shader.vertexShader.indexOf(offset) < shader.vertexShader.indexOf("#include <skinning_vertex>"));
    assert.ok(shader.fragmentShader.includes("#include <alphatest_fragment>"));
    assert.equal(shader.fragmentShader.includes("sqrt(diffuseColor.a)"), cut !== "Curly_01");
    assert.equal(shader.uniforms.dye.value, 1);
    assert.equal(material.map, texture);
    assert.equal(material.alphaTest, .28);
    assert.equal(material.side, DoubleSide);
    keys.add(material.customProgramCacheKey());
  }
  assert.equal(keys.size, 3);
  const plain = new MeshStandardMaterial({ map: new Texture() });
  const original = plain.onBeforeCompile;
  fitCurlyCards("Curly_01", plain);
  assert.equal(plain.onBeforeCompile, original);
  plain.map.channel = 3;
  fitCurlyCards("Mia_01", plain);
  assert.equal(plain.onBeforeCompile, original);
});

test("only the disconnected old scalp is removed, retaining rig weights and strand UVs", async () => {
  const { BufferAttribute, BufferGeometry } = await import("three");
  const { curlyLocksGeometry } = await import("../src/game/characters/fittedWardrobe/curlyScalp.ts");
  for (const [cut, vertices, triangles, locks, lockTriangles] of [
    ["Curly_01", 67500, 79502, 37107, 48466],
    ["Curly_02", 180699, 179736, 23502, 30776],
    ["Curly_03", 196498, 184960, 16065, 21080],
  ]) {
    const source = new BufferGeometry();
    for (const [name, size] of [["position", 3], ["uv3", 2], ["skinIndex", 4], ["skinWeight", 4]]) {
      source.setAttribute(name, new BufferAttribute(new Uint8Array(vertices * size), size, name === "skinWeight"));
    }
    const indices = new Uint32Array(triangles * 3).fill(locks, lockTriangles * 3);
    source.setIndex(new BufferAttribute(indices, 1));
    indices[0] = locks;
    assert.equal(curlyLocksGeometry(cut, source), undefined);
    indices[0] = locks - 1;
    const geometry = curlyLocksGeometry(cut, source);
    assert.equal(geometry.index.count, lockTriangles * 3);
    assert.equal(source.index.count, triangles * 3);
    assert.equal(geometry.index.getX(0), locks - 1);
    for (const [name, attribute] of Object.entries(source.attributes)) {
      const kept = geometry.getAttribute(name);
      assert.equal(kept.count, locks);
      assert.equal(kept.array.buffer, attribute.array.buffer);
      assert.equal(kept.normalized, attribute.normalized);
    }
    assert.equal(curlyLocksGeometry(cut, source), geometry);
    let releases = 0;
    geometry.addEventListener("dispose", () => releases++);
    source.dispose();
    source.dispose();
    assert.equal(releases, 1);
  }
});

test("each curl underlayer shares its hairline with the seated curls and follows both dye controls", async () => {
  const { prepareCurlyScalp } = await import("../src/game/characters/fittedWardrobe/curlyScalp.ts");
  const atlas = new Texture();
  atlas.channel = 3;
  const lines = new Set();
  for (const cut of ["Curly_01", "Curly_02", "Curly_03"]) {
    const face = new MeshStandardMaterial();
    const locks = new MeshStandardMaterial({ map: atlas });
    const layer = prepareCurlyScalp(cut, face, atlas);
    fitCurlyCards(cut, locks, true);
    const skin = { ...ShaderLib.standard, uniforms: {} }, hair = { ...ShaderLib.standard, uniforms: {} };
    face.onBeforeCompile(skin);
    locks.onBeforeCompile(hair);
    assert.deepEqual(hair.uniforms.curlyEdge.value, skin.uniforms.curlyEdge.value);
    assert.doesNotMatch(hair.fragmentShader, /sqrt\(diffuseColor.a\)/);
    assert.equal(skin.uniforms.curlyEdge.value.length, 36);
    lines.add(JSON.stringify(skin.uniforms.curlyEdge.value));
    assert.equal(skin.uniforms.curlyFiberMap.value, atlas);
    assert.equal(skin.uniforms.curlyVisible.value, 0);
    layer.setVisible(true);
    layer.setPalette({ base: "#789abc", roots: "#456789" });
    assert.equal(skin.uniforms.curlyVisible.value, 1);
    assert.equal(skin.uniforms.curlyBase.value.getHexString(), "789abc");
    assert.equal(skin.uniforms.curlyRoots.value.getHexString(), "456789");
    layer.setPalette({}, true);
    assert.equal(skin.uniforms.curlyBase.value.getHexString(), "382b23");
    layer.setVisible(false);
    assert.equal(skin.uniforms.curlyVisible.value, 0);
  }
  assert.equal(lines.size, 3);
});

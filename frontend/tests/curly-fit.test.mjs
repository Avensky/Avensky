import assert from "node:assert/strict";
import test from "node:test";
import { DoubleSide, MeshStandardMaterial, ShaderLib, SphereGeometry, Texture } from "three";
import { manePeakGeometry } from "../src/game/characters/fittedWardrobe/manePeak.ts";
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

test("the Loose Curl Mane starts at the measured centre and temple hairline on Vesper", async () => {
  const { curlyEdgeUniform } = await import("../src/game/characters/fittedWardrobe/curlyScalp.ts");
  const heights = curlyEdgeUniform("Curly_01").value;
  for (const [bearing, height] of [[-30, 1.610], [-10, 1.611], [0, 1.612], [20, 1.607], [40, 1.602]]) {
    assert.ok(Math.abs(heights[(36 + bearing / 10) % 36] - height) < .001);
  }
});

test("the mane has a shallow central dip with level flanks and keeps the face indices intact", () => {
  const face = new SphereGeometry(1, 48, 48).scale(.074, .104, .090).translate(0, 1.565, .009);
  const originalIndices = face.index.array.slice();
  const roots = manePeakGeometry(face, 7);
  assert.ok(roots);
  assert.deepEqual(face.index.array, originalIndices);
  const { position, skinIndex, skinWeight, uv3 } = roots.attributes;
  let centre = Infinity, left = Infinity, right = Infinity;
  for (let i = 0; i < position.count; i++) {
    const angle = Math.atan2(position.getX(i), position.getZ(i) - .009);
    const y = position.getY(i);
    if (Math.abs(angle) < .045) centre = Math.min(centre, y);
    if (angle > -.38 && angle < -.28) left = Math.min(left, y);
    if (angle < .38 && angle > .28) right = Math.min(right, y);
    assert.equal(skinIndex.getX(i), 7);
    assert.equal(skinWeight.getX(i), 1);
    assert.ok(uv3.getY(i) < .653);
  }
  assert.ok(centre > 1.603 && centre < 1.607);
  for (const flank of [left, right]) {
    const dip = flank - centre;
    assert.ok(dip > .002 && dip < .006);
  }
  assert.ok(Math.abs(left - right) < .0015);
  assert.equal(manePeakGeometry(face, 7), roots);
  assert.equal(manePeakGeometry(face, -1), undefined);
  assert.equal(manePeakGeometry(face.clone().translate(.8, 0, 0), 7), undefined);
  let disposals = 0;
  roots.addEventListener("dispose", () => disposals++);
  face.dispose();
  face.dispose();
  assert.equal(disposals, 1);
});

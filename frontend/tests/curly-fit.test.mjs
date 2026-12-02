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

test("Loose Curl Mane binds a persistent front layer to the head in the fitted skeleton's joint order", async () => {
  const { Bone, BufferAttribute, BufferGeometry, Group, Skeleton, SkinnedMesh, Vector3 } = await import("three");
  const { bindFittedHair } = await import("../src/game/characters/fittedHair.ts");
  const { featherManeFront } = await import("../src/game/characters/fittedWardrobe/maneFront.ts");
  const neck = new Bone(), head = new Bone();
  neck.name = "neck"; head.name = "head"; neck.add(head);
  head.position.y = 1.55;
  neck.updateMatrixWorld(true);
  const actor = new Skeleton([neck, head]), sourceRig = new Skeleton([head, neck]);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(67500 * 3), 3));
  geometry.setIndex(new BufferAttribute(new Uint32Array(79502 * 3).fill(37107, 48466 * 3), 1));
  const map = new Texture();
  map.channel = 3;
  const material = new MeshStandardMaterial({ map, alphaTest: .28, side: DoubleSide });
  const mesh = new SkinnedMesh(geometry, material);
  mesh.bind(sourceRig);
  const source = new Group();
  source.add(mesh);
  source.name = "Curly_01";
  const fit = bindFittedHair(source, actor);
  const front = fit.maneFront;
  assert.ok(front?.isSkinnedMesh);
  assert.equal(front.parent, fit);
  assert.equal(front.skeleton, fit.children[0].skeleton);
  assert.equal(front.material.map, map);
  const count = front.geometry.attributes.position.count;
  assert.equal(front.geometry.attributes.uv3.count, count);
  front.geometry.computeBoundingBox();
  const { min, max } = front.geometry.boundingBox;
  assert.ok(min.x < -.04 && max.x > .04 && min.y > 1.575 && min.z > .03);
  const sampleIndex = Math.floor(count / 2);
  const rest = front.getVertexPosition(sampleIndex, new Vector3());
  for (const yaw of [-.45, .45]) {
    head.rotation.y = yaw;
    neck.updateMatrixWorld(true);
    const expected = rest.clone().sub(head.position).applyQuaternion(head.quaternion).add(head.position);
    assert.ok(front.getVertexPosition(sampleIndex, new Vector3()).distanceTo(expected) < 1e-6);
  }
  const feather = material.clone();
  featherManeFront(feather);
  assert.equal(feather.transparent, true);
  assert.equal(feather.depthWrite, false);
  assert.equal(material.alphaTest, .28);
  source.name = "Curly_03";
  assert.equal(bindFittedHair(source, actor).maneFront, undefined);
  source.name = "Curly_01";
  geometry.setIndex([0, 0, 0]);
  assert.equal(bindFittedHair(source, actor).maneFront, undefined);
});

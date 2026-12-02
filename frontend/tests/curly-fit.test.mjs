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

test("the actual mane roots follow the equipped forehead and retain their rig without a separate fringe", async () => {
  const { Bone, BufferAttribute, BufferGeometry, DoubleSide, Group, Ray, Skeleton, SkinnedMesh, SphereGeometry, Vector3 } = await import("three");
  const { MeshBVH } = await import("three-mesh-bvh");
  const { bindFittedHair } = await import("../src/game/characters/fittedHair.ts");
  const { prepareCurlyScalp } = await import("../src/game/characters/fittedWardrobe/curlyScalp.ts");
  const neck = new Bone(), head = new Bone();
  neck.name = "neck"; head.name = "head"; neck.add(head); head.position.y = 1.55;
  neck.updateMatrixWorld(true);
  const actor = new Skeleton([neck, head]), sourceRig = new Skeleton([head, neck]);
  const geometry = new BufferGeometry(), count = 67500;
  const points = new BufferAttribute(new Float32Array(count * 3), 3);
  const uv = new BufferAttribute(new Float32Array(count * 2), 2);
  const weights = new BufferAttribute(new Float32Array(count * 4), 4);
  for (let i = 0; i < count; i++) {
    points.setXYZ(i, .022, 1.646, .097);
    uv.setXY(i, (i % 3) / 2, (i % 16) / 15);
    weights.setX(i, 1);
  }
  geometry.setAttribute("position", points);
  geometry.setAttribute("uv3", uv);
  geometry.setAttribute("skinIndex", new BufferAttribute(new Uint16Array(count * 4), 4));
  geometry.setAttribute("skinWeight", weights);
  geometry.setIndex(new BufferAttribute(new Uint32Array(79502 * 3).fill(37107, 48466 * 3), 1));
  const map = new Texture();
  map.channel = 3;
  const material = new MeshStandardMaterial({ map, alphaTest: .28, side: DoubleSide });
  const mesh = new SkinnedMesh(geometry, material);
  mesh.bind(sourceRig);
  const source = new Group();
  source.add(mesh); source.name = "Curly_01";
  const face = new SphereGeometry(.083, 48, 32).translate(0, 1.59, .009);
  const fit = bindFittedHair(source, actor, face);
  assert.equal(fit.children.length, 1);
  const locks = fit.children[0];
  const sample = 8000; // First UV row of the left temple lock.
  const rest = locks.getVertexPosition(sample, new Vector3());
  const ray = new Ray(new Vector3(0, rest.y, .009), new Vector3(rest.x, 0, rest.z - .009).normalize());
  const skin = new MeshBVH(face, { indirect: true }).raycastFirst(ray, DoubleSide);
  assert.ok(Math.abs(skin.point.distanceTo(rest) - .0008) < .00001);
  assert.equal(points.getY(sample), Math.fround(1.646));
  assert.equal(locks.geometry.getAttribute("position").getY(sample + 12), points.getY(sample + 12));
  const faceShader = { ...ShaderLib.standard, uniforms: {} }, lockShader = { ...ShaderLib.standard, uniforms: {} };
  const faceMaterial = new MeshStandardMaterial(), lockMaterial = material.clone();
  prepareCurlyScalp("Curly_01", faceMaterial, map, fit.userData.maneHairline);
  fitCurlyCards("Curly_01", lockMaterial, true, fit.userData.maneHairline);
  faceMaterial.onBeforeCompile(faceShader); lockMaterial.onBeforeCompile(lockShader);
  assert.equal(faceShader.uniforms.curlyEdge.value, lockShader.uniforms.curlyEdge.value);
  assert.equal(fit.userData.maneHairline.length, 36);
  assert.equal(bindFittedHair(source, actor, face).children[0].geometry, locks.geometry);
  const smaller = new SphereGeometry(.076, 48, 32).translate(0, 1.59, .009);
  const other = bindFittedHair(source, actor, smaller).children[0].getVertexPosition(sample, new Vector3());
  assert.ok(rest.distanceTo(other) > .005);
  for (const yaw of [-.45, .45]) {
    head.rotation.y = yaw;
    neck.updateMatrixWorld(true);
    const expected = rest.clone().sub(head.position).applyQuaternion(head.quaternion).add(head.position);
    assert.ok(locks.getVertexPosition(sample, new Vector3()).distanceTo(expected) < 1e-6);
  }
  let disposed = 0;
  locks.geometry.addEventListener("dispose", () => disposed++);
  face.dispose(); geometry.dispose();
  assert.equal(disposed, 1);
  geometry.setIndex([0, 0, 0]);
  assert.equal(bindFittedHair(source, actor, smaller).children[0].geometry, geometry);
});

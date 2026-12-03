import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";
import { Bone, BoxGeometry, BufferGeometry, Float32BufferAttribute, Group, MeshStandardMaterial, Skeleton, SkinnedMesh, Uint16BufferAttribute, Vector3 } from "three";

function fixture() {
  const actor = new Group(), hair = new Group();
  hair.name = "Sophie_01";
  const head = new Bone(), torso = new Bone(), cloth = new Bone();
  head.name = "head"; torso.name = "spine_04"; cloth.name = "corset-chest";
  actor.add(torso); torso.add(head, cloth);
  const skeleton = new Skeleton([head, torso, cloth]);
  function skin(geometry, bone, name) {
    const count = geometry.attributes.position.count;
    const joints = new Uint16Array(count * 4), weights = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) { joints[i * 4] = bone; weights[i * 4] = 1; }
    geometry.setAttribute("skinIndex", new Uint16BufferAttribute(joints, 4));
    geometry.setAttribute("skinWeight", new Float32BufferAttribute(weights, 4));
    const mesh = new SkinnedMesh(geometry, new MeshStandardMaterial());
    mesh.name = name; mesh.bind(skeleton); return mesh;
  }
  const body = skin(new BoxGeometry(.32, .58, .14).translate(0, 1.29, 0), 1, "BODY_WARDROBE");
  const corset = skin(new BoxGeometry(.30, .29, .33).translate(0, 1.235, 0), 2, "CLOTH_TOP_CORSET");
  actor.add(body, corset, hair);
  const positions = [], groom = [], indices = [], front = [], protectedVertices = [], clearWave = [];
  function lock(x, z, section, heights, target) {
    const start = positions.length / 3;
    for (const [row, y] of heights.entries()) for (const dx of [-.002, .002]) {
      target.push(positions.length / 3);
      positions.push(x + dx, y, z); groom.push(row / Math.max(1, heights.length - 1), .5, section);
    }
    for (let row = 0; row + 1 < heights.length; row++) {
      const a = start + row * 2;
      indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const heights = Array.from({ length: 31 }, (_, i) => 1.50 - i * .01);
  for (const x of [-.07, .07]) for (const z of [.12, .132]) lock(x, z, 4, heights, front);
  lock(.09, .12, 6, heights, front);
  lock(.12, .18, 6, heights, clearWave);
  lock(-.07, -.08, 6, heights, protectedVertices);
  lock(.03, .07, 0, [1.63, 1.58, 1.53], protectedVertices);
  lock(-.04, .07, 4, [1.58, 1.55, 1.52], protectedVertices);
  lock(.09, .07, 2, [1.54, 1.49, 1.44], protectedVertices);
  const geometry = new BufferGeometry()
    .setAttribute("position", new Float32BufferAttribute(positions, 3))
    .setAttribute("_avensky_groom", new Float32BufferAttribute(groom, 3))
    .setAttribute("color", new Float32BufferAttribute(positions.map(() => .46), 3))
    .setIndex(indices);
  geometry.computeVertexNormals();
  const strands = skin(geometry, 0, "Sophie_01 strands");
  const ribbon = skin(new BoxGeometry(.04, .02, .01).translate(0, 1.53, -.08), 0, "Post circle.001");
  hair.add(strands, ribbon);
  actor.updateMatrixWorld(true);
  return { actor, hair, head, cloth, body, corset, strands, ribbon, front, protectedVertices, clearWave, rows: heights.length };
}

const vertex = (geometry, i) => new Vector3().fromBufferAttribute(geometry.attributes.position, i);
const close = (a, b, message) => assert.ok(Math.abs(a - b) < 2e-6, `${message}: ${a} ≈ ${b}`);

test("Sophie clears the worn bodice while retaining braid layers and following the cloth", async () => {
  const vite = await createServer({ configFile: false, define: { __STAGING_ASSET_RELEASE__: "null" }, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, logLevel: "error" });
  try {
    const { fitCrownBraids } = await vite.ssrLoadModule("/src/game/characters/fittedWardrobe/crownBraidFit.ts");
    const f = fixture(), source = f.strands.geometry, ribbonSource = f.ribbon.geometry;
    const snapshot = new Float32Array(source.attributes.position.array);
    let sourceDisposals = 0, ownedDisposals = 0;
    source.addEventListener("dispose", () => sourceDisposals++);
    ribbonSource.addEventListener("dispose", () => sourceDisposals++);
    const release = fitCrownBraids(f.hair, f.actor, f.body), fitted = f.strands.geometry;
    assert.notEqual(fitted, source);
    fitted.addEventListener("dispose", () => ownedDisposals++);
    for (const i of f.front) {
      const before = vertex(source, i), after = vertex(fitted, i);
      close(after.x, before.x, "the braid stays on its authored side");
      close(after.y, before.y, "the length and vertical weave stay authored");
      assert.ok(after.z >= before.z - 2e-6, "clearance never pulls a front strand into the wearer");
      if (after.y <= 1.37) assert.ok(after.z >= .17099, "the innermost strand clears the actual corset front by 6 mm");
      const normal = new Vector3().fromBufferAttribute(fitted.attributes.normal, i);
      assert.ok(Number.isFinite(normal.length()) && Math.abs(normal.length() - 1) < 1e-5);
    }
    for (const i of f.protectedVertices) assert.deepEqual(vertex(fitted, i), vertex(source, i), "crown, temple, upper attachments and rear lengths stay unchanged");
    for (const i of f.clearWave) assert.ok(vertex(fitted, i).distanceTo(vertex(source, i)) < .001,
      "a loose wave already clear of the corset is not pushed outward by a neighboring braid");
    for (const sideStart of [0, f.rows * 4]) for (let row = 0; row < f.rows; row++) {
      const inner = sideStart + row * 2, outer = inner + f.rows * 2;
      close(vertex(fitted, outer).z - vertex(fitted, inner).z, .012, "interleaved layers retain their depth");
      if (row && vertex(fitted, inner).y < 1.46) assert.ok(Math.abs(vertex(fitted, inner).z - vertex(fitted, inner - 2).z) < .013,
        "the bodice lip does not create a horizontal ledge in the braid");
    }
    assert.equal(f.ribbon.geometry, ribbonSource, "the tied ribbon is not groom geometry");
    assert.deepEqual(fitted.attributes.color.array, source.attributes.color.array);
    assert.deepEqual(fitted.attributes._avensky_groom.array, source.attributes._avensky_groom.array);
    assert.deepEqual(source.attributes.position.array, snapshot, "the cached GLB remains immutable");

    f.cloth.position.z = .018;
    f.cloth.rotation.x = .06;
    f.head.rotation.y = .45;
    f.actor.updateMatrixWorld(true);
    for (const i of f.front.filter(i => vertex(fitted, i).y < 1.38)) {
      const expected = vertex(fitted, i).applyMatrix4(f.cloth.matrixWorld);
      assert.ok(f.strands.getVertexPosition(i, new Vector3()).distanceTo(expected) < 2e-6,
        "the contacting braid follows its supporting cloth through head and torso motion");
    }
    release(); release();
    assert.equal(f.strands.geometry, source, "release restores the shared geometry reference");
    assert.equal(ownedDisposals, 1, "the modified geometry is released once");
    assert.equal(sourceDisposals, 0, "source and ribbon remain owned by the asset cache");
  } finally { await vite.close(); }
});

test("a hidden corset and unrelated hair cannot reshape Sophie's clear front lengths", async () => {
  const vite = await createServer({ configFile: false, define: { __STAGING_ASSET_RELEASE__: "null" }, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, logLevel: "error" });
  try {
    const { fitCrownBraids } = await vite.ssrLoadModule("/src/game/characters/fittedWardrobe/crownBraidFit.ts");
    const f = fixture(), source = f.strands.geometry;
    f.corset.visible = false;
    const releaseHidden = fitCrownBraids(f.hair, f.actor, f.body);
    assert.equal(f.strands.geometry, source, "an unworn corset does not cause a clone or visible offset");
    releaseHidden();
    f.corset.visible = true;
    f.hair.name = "Mia_01";
    const releaseOther = fitCrownBraids(f.hair, f.actor, f.body);
    assert.equal(f.strands.geometry, source, "the fit is specific to Sophie");
    releaseOther();
  } finally { await vite.close(); }
});

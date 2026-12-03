import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";
import { Bone, BufferGeometry, Float32BufferAttribute, Group, MeshStandardMaterial, Skeleton, SkinnedMesh, SphereGeometry, Uint16BufferAttribute, Vector3 } from "three";

function fixture(style = "04") {
  const actor = new Group();
  const bones = [["spine_04", 0, 1.3, 0],
    ["upperarm_l", .15, 1.37, 0], ["lowerarm_l", .27, 1.17, 0], ["hand_l", .38, .98, .04],
    ["upperarm_r", -.15, 1.37, 0], ["lowerarm_r", -.27, 1.17, 0], ["hand_r", -.38, .98, .04]]
    .map(([name, x, y, z]) => { const bone = new Bone(); bone.name = name; bone.position.set(x, y, z); actor.add(bone); return bone; });
  actor.updateMatrixWorld(true);
  const rig = new Skeleton(bones);
  function cloth(name, rings, sides = [1, -1], reversedCopy = false) {
    const positions = [], uv = [], index = [], joints = [], weights = [], shoulder = [], hem = [], inner = [], boundaryProbe = [];
    const steps = 12, width = steps + 1;
    function tube(side, inward) {
      const start = positions.length / 3;
      for (const [row, [x, y, ry, rz]] of rings.entries()) for (let k = 0; k <= steps; k++) {
        const angle = k * 2 * Math.PI / steps, vertex = positions.length / 3;
        positions.push(side * x, y + (ry - (inward ? .0008 : 0)) * Math.cos(angle), (rz - (inward ? .0008 : 0)) * Math.sin(angle));
        uv.push(k / steps, row / (rings.length - 1));
        joints.push(name.includes("BODY") ? 0 : side > 0 ? 2 : 5, 0, 0, 0); weights.push(1, 0, 0, 0);
        if (inward) inner.push(vertex);
        else if (row === 0) shoulder.push(vertex);
        else if (row === rings.length - 1) hem.push(vertex);
      }
      for (let row = 0; row + 1 < rings.length; row++) for (let k = 0; k < steps; k++) {
        const a = start + row * width + k, b = a + 1, c = a + width, d = c + 1;
        if ((side > 0) !== inward) index.push(a, b, c, b, d, c);
        else index.push(a, c, b, b, c, d);
      }
    }
    for (const side of sides) tube(side, false);
    if (reversedCopy) for (const side of sides) tube(side, true);
    if (name.endsWith("SLEEVE_FABRIC")) {
      for (const [x, y, z] of [[.229, .98, .02], [.231, .98, .02], [.229, .982, .02]]) {
        boundaryProbe.push(positions.length / 3); positions.push(x, y, z); uv.push(x, y);
        joints.push(2, 0, 0, 0); weights.push(1, 0, 0, 0);
      }
      index.push(...boundaryProbe);
    }
    const geometry = new BufferGeometry().setAttribute("position", new Float32BufferAttribute(positions, 3))
      .setAttribute("uv", new Float32BufferAttribute(uv, 2)).setAttribute("skinIndex", new Uint16BufferAttribute(joints, 4))
      .setAttribute("skinWeight", new Float32BufferAttribute(weights, 4)).setIndex(index);
    geometry.computeVertexNormals(); geometry.computeTangents();
    const mesh = new SkinnedMesh(geometry, new MeshStandardMaterial()); mesh.name = name; mesh.bind(rig); actor.add(mesh);
    return { mesh, shoulder, hem, inner, width, boundaryProbe };
  }
  const body = cloth("CLOTH_KAFTAN_04_BODY_FABRIC", [[.08, 1.32, .045, .035], [.158, 1.323, .045, .035]]);
  const fabric = cloth("CLOTH_KAFTAN_04_SLEEVE_FABRIC", [[.15, 1.32, .045, .035], [.19, 1.30, .05, .038],
    [.25, 1.19, .08, .04], [.34, 1.03, .12, .045]]);
  const trim = cloth("CLOTH_KAFTAN_04_SLEEVE_TRIM", [[.34, 1.03, .12, .045], [.35, 1.015, .12, .045]], [1, -1], true);
  const unrelated = cloth("CLOTH_KAFTAN_04_BODY_BELT", [[.06, .96, .025, .02], [.10, .96, .025, .02]]);
  const meshes = [body.mesh, fabric.mesh, trim.mesh, unrelated.mesh];
  for (const mesh of meshes) mesh.name = mesh.name.replace("_04_", `_${style}_`);
  const sources = new Map(meshes.map(mesh => [mesh.name, mesh.geometry]));
  // Represent the bodice operation that runs first: retain its source for seam matching.
  body.mesh.geometry = body.mesh.geometry.clone().translate(-.004, 0, .008);
  return { actor, bones, rig, meshes, sources, body, fabric, trim, unrelated };
}

const position = (geometry, i) => new Vector3().fromBufferAttribute(geometry.attributes.position, i);
const skin = (geometry, i) => {
  const values = new Map();
  for (let k = 0; k < 4; k++) {
    const weight = geometry.attributes.skinWeight.getComponent(i, k);
    if (weight) values.set(geometry.attributes.skinIndex.getComponent(i, k), weight);
  }
  return values;
};

test("Kaftan 04 closes the moving armhole and retains the complete bell and exterior cuff", async () => {
  const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, logLevel: "error" });
  const f = fixture(); let fit;
  try {
    const { fitKaftanSleeves } = await vite.ssrLoadModule("/src/game/characters/kaftanSleeves.ts");
    const inherited = f.fabric.mesh.geometry, [stray, ...neighbors] = f.fabric.boundaryProbe;
    for (const vertex of neighbors) {
      inherited.attributes.skinIndex.setXYZW(vertex, 2, 1, 0, 0);
      inherited.attributes.skinWeight.setXYZW(vertex, .5, .5, 0, 0);
    }
    inherited.attributes.skinIndex.setXYZW(stray, 2, 1, 0, 0);
    inherited.attributes.skinWeight.setXYZW(stray, .35, .25, .4, 0);
    const snapshots = new Map([...f.sources].map(([name, geometry]) => [name, {
      index: geometry.index.array.slice(), attributes: Object.fromEntries(Object.entries(geometry.attributes).map(([key, value]) => [key, value.array.slice()])),
    }]));
    const bodyGeometry = f.body.mesh.geometry, beltGeometry = f.unrelated.mesh.geometry;
    fit = fitKaftanSleeves(f.meshes, f.sources);
    assert.equal(fit.geometries.length, 2);
    const cloth = f.fabric.mesh.geometry, band = f.trim.mesh.geometry;
    assert.equal(cloth.index.count, f.sources.get(f.fabric.mesh.name).index.count, "all authored bell triangles remain");
    assert.equal(band.index.count, f.sources.get(f.trim.mesh.name).index.count / 2, "only the redundant inward cuff copies are removed");
    assert.ok([...band.index.array].every(i => !f.trim.inner.includes(i)), "the entire outer cuff remains drawable from either side");
    assert.deepEqual(band.attributes.position.array, f.sources.get(f.trim.mesh.name).attributes.position.array,
      "cuff cleanup preserves its authored shape");
    for (const { mesh } of [f.fabric, f.trim]) assert.deepEqual(mesh.geometry.attributes.uv.array, f.sources.get(mesh.name).attributes.uv.array);
    for (let i = 0; i < cloth.attributes.position.count; i++) {
      if (f.sources.get(f.fabric.mesh.name).attributes.position.getY(i) < 1.20) assert.deepEqual(position(cloth, i), position(f.sources.get(f.fabric.mesh.name), i),
        "the loose bell below the shoulder keeps its authored folds and fullness");
      assert.ok(Math.abs([...skin(cloth, i).values()].reduce((a, b) => a + b, 0) - 1) < 2e-6);
    }
    for (const i of f.fabric.shoulder) {
      assert.equal(skin(cloth, i).get(0), 1, "the sewn sleeve rim follows the actual bodice joints");
      const before = position(f.sources.get(f.fabric.mesh.name), i), after = position(cloth, i);
      assert.ok(after.distanceTo(before) > .003 && after.distanceTo(before) < .02, "the rim reaches the locally fitted bodice");
    }
    assert.equal(f.body.mesh.geometry, bodyGeometry); assert.equal(f.unrelated.mesh.geometry, beltGeometry);
    assert.equal(f.fabric.mesh.skeleton, f.trim.mesh.skeleton, "cloth and binding share one gravity skeleton");
    assert.equal(f.fabric.mesh.skeleton.bones.length, f.rig.bones.length + 2);
    assert.equal(skin(cloth, stray).get(0) ?? 0, 0,
      "an inner free-bell corner cannot remain pinned to the torso when its neighbors move with the arm");
    assert.ok((skin(cloth, stray).get(1) ?? 0) > .2,
      "retargeting a stray corner retains its local upper-arm/forearm transition");
    const bottom = f.fabric.hem[6];
    assert.ok([...skin(cloth, bottom)].some(([bone, weight]) => bone >= f.rig.bones.length && weight > .1),
      "the low free cuff actually participates in the gravity support");

    for (const angle of [-2.5, -1.5, 0, 1.5, 2.5]) {
      f.bones[2].rotation.z = angle; f.bones[5].rotation.z = -angle; f.actor.updateMatrixWorld(true);
      for (const first of [0, f.fabric.width]) for (let k = 0; k + 1 < f.fabric.width; k++) {
        const a = f.fabric.hem[first + k], b = f.fabric.hem[first + k + 1];
        const original = position(f.sources.get(f.fabric.mesh.name), a).distanceTo(position(f.sources.get(f.fabric.mesh.name), b));
        const posed = f.fabric.mesh.getVertexPosition(a, new Vector3()).distanceTo(f.fabric.mesh.getVertexPosition(b, new Vector3()));
        assert.ok(posed < original * 1.15,
          "raising the forearm cannot stretch a lower cuff fold into a long zigzag");
      }
    }

    f.bones[2].rotation.set(.7, -.4, 1.1); f.bones[5].rotation.set(-.9, .3, .6);
    f.bones[0].rotation.y = .2;
    f.actor.rotation.set(.35, .8, -.18); f.actor.scale.setScalar(1.8); f.actor.updateMatrixWorld(true);
    for (const i of f.fabric.shoulder) {
      const expected = position(cloth, i).applyMatrix4(f.rig.boneInverses[0]).applyMatrix4(f.bones[0].matrixWorld);
      const actual = f.fabric.mesh.localToWorld(f.fabric.mesh.getVertexPosition(i, new Vector3()));
      assert.ok(actual.distanceTo(expected) < 1e-5, "arm raising does not pull the sewn shoulder away from the body");
    }
    for (let k = 0; k < f.fabric.hem.length; k++) {
      const clothPoint = f.fabric.mesh.localToWorld(f.fabric.mesh.getVertexPosition(f.fabric.hem[k], new Vector3()));
      const bandPoint = f.trim.mesh.localToWorld(f.trim.mesh.getVertexPosition(f.trim.shoulder[k], new Vector3()));
      assert.ok(clothPoint.distanceTo(bandPoint) < 1e-5, "the outer binding stays sewn to the moving bell opening");
    }
    for (let k = 0; k < f.fabric.hem.length; k++) {
      const clothPoint = f.fabric.mesh.localToWorld(f.fabric.mesh.getVertexPosition(f.fabric.hem[k], new Vector3()));
      const bandPoint = f.trim.mesh.localToWorld(f.trim.mesh.getVertexPosition(f.trim.hem[k], new Vector3()));
      const width = position(f.sources.get(f.fabric.mesh.name), f.fabric.hem[k])
        .distanceTo(position(f.sources.get(f.trim.mesh.name), f.trim.hem[k]));
      assert.ok(Math.abs(clothPoint.distanceTo(bandPoint) - width * 1.8) < 1e-5,
        "each offset band edge keeps its width instead of following a different part of the folded rim");
    }
    for (const first of [0, f.trim.width]) assert.deepEqual(skin(band, f.trim.hem[first]), skin(band, f.trim.hem[first + f.trim.width - 1]),
      "the two UV ends of the closed band share exactly the same motion");
    const probe = f.fabric.boundaryProbe.map(i => f.fabric.mesh.localToWorld(f.fabric.mesh.getVertexPosition(i, new Vector3())));
    assert.ok(probe[0].distanceTo(probe[1]) < .008 * 1.8,
      "neighboring bell vertices across the skirt/sleeve cutoff cannot split into a gravity-driven spike");
    for (const [name, source] of f.sources) {
      assert.deepEqual(source.index.array, snapshots.get(name).index);
      for (const [key, value] of Object.entries(source.attributes)) assert.deepEqual(value.array, snapshots.get(name).attributes[key],
        `cached ${name} ${key} remains immutable`);
    }
    let rigDisposals = 0;
    const extended = f.fabric.mesh.skeleton, disposeRig = extended.dispose.bind(extended);
    extended.dispose = () => { rigDisposals++; disposeRig(); };
    fit.disposeCuffs(); fit.disposeCuffs();
    assert.equal(f.fabric.mesh.skeleton, f.rig); assert.equal(f.trim.mesh.skeleton, f.rig);
    assert.equal(f.actor.getObjectByName("bell_cuff_l"), undefined); assert.equal(f.actor.getObjectByName("bell_cuff_r"), undefined);
    assert.equal(rigDisposals, 1, "the two actor-local helper joints are disposed once");
  } finally {
    fit?.disposeCuffs();
    for (const geometry of new Set([...f.sources.values(), f.body.mesh.geometry, ...(fit?.geometries ?? [])])) geometry.dispose();
    f.rig.dispose(); await vite.close();
  }
});

test("other kaftans with an open shoulder seam retain their sleeve design and rig", async () => {
  const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, logLevel: "error" });
  try {
    const { fitKaftanSleeves } = await vite.ssrLoadModule("/src/game/characters/kaftanSleeves.ts");
    for (const style of ["01", "02", "03", "05"]) {
      const f = fixture(style), source = f.fabric.mesh.geometry, trim = f.trim.mesh.geometry;
      const fit = fitKaftanSleeves(f.meshes, f.sources);
      assert.equal(fit.geometries.length, 1, `only ${style}'s shoulder fabric needs a derived surface`);
      assert.equal(f.fabric.mesh.skeleton, f.rig); assert.equal(f.trim.mesh.skeleton, f.rig);
      assert.equal(f.trim.mesh.geometry, trim, "other styles keep their authored cuff faces and geometry");
      assert.equal(f.actor.getObjectByName("bell_cuff_l"), undefined);
      assert.deepEqual(f.fabric.mesh.geometry.index.array, source.index.array);
      for (let i = 0; i < source.attributes.position.count; i++) {
        if (source.attributes.position.getY(i) >= 1.20) continue;
        assert.deepEqual(position(f.fabric.mesh.geometry, i), position(source, i));
        assert.deepEqual(skin(f.fabric.mesh.geometry, i), skin(source, i), "the lower sleeve keeps its existing motion");
      }
      f.bones[2].rotation.z = 1.1; f.actor.updateMatrixWorld(true);
      for (const i of f.fabric.shoulder) assert.equal(skin(f.fabric.mesh.geometry, i).get(0), 1,
        "the source armhole joins the actual fitted bodice's motion");
      fit.disposeCuffs(); fit.disposeCuffs();
      for (const geometry of new Set([...f.sources.values(), f.body.mesh.geometry, ...fit.geometries])) geometry.dispose();
      f.rig.dispose();
    }
  } finally { await vite.close(); }
});

test("detachable or unrelated sleeves never gain replacement geometry or helper joints", async () => {
  const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, logLevel: "error" });
  const f = fixture();
  try {
    const { fitKaftanSleeves } = await vite.ssrLoadModule("/src/game/characters/kaftanSleeves.ts");
    assert.equal(fitKaftanSleeves([f.body.mesh, f.unrelated.mesh], f.sources), undefined);
    f.fabric.mesh.name = "CLOTH_KAFTAN_03_SLEEVE_FABRIC";
    assert.equal(fitKaftanSleeves(f.meshes, f.sources), undefined);
    assert.equal(f.actor.getObjectByName("bell_cuff_l"), undefined);
    assert.equal(f.trim.mesh.geometry, f.sources.get(f.trim.mesh.name));
  } finally {
    for (const geometry of new Set([...f.sources.values(), f.body.mesh.geometry])) geometry.dispose();
    f.rig.dispose(); await vite.close();
  }
});

test("a closed Kaftan 05 shoulder cap retains its geometry and authored shading", async () => {
  const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, logLevel: "error" });
  const f = fixture("05");
  const cap = new SphereGeometry(.08, 10, 8).translate(.15, 1.32, 0), count = cap.attributes.position.count;
  cap.setAttribute("skinIndex", new Uint16BufferAttribute(Array.from({ length: count * 4 }, (_, i) => i % 4 ? 0 : 1), 4));
  cap.setAttribute("skinWeight", new Float32BufferAttribute(Array.from({ length: count * 4 }, (_, i) => i % 4 ? 0 : 1), 4));
  f.fabric.mesh.geometry.dispose(); f.fabric.mesh.geometry = cap; f.sources.set(f.fabric.mesh.name, cap);
  const normals = cap.attributes.normal.array.slice();
  try {
    const { fitKaftanSleeves } = await vite.ssrLoadModule("/src/game/characters/kaftanSleeves.ts");
    assert.equal(fitKaftanSleeves(f.meshes, f.sources), undefined);
    assert.equal(f.fabric.mesh.geometry, cap);
    assert.deepEqual(cap.attributes.normal.array, normals);
    assert.equal(f.fabric.mesh.skeleton, f.rig);
  } finally {
    for (const geometry of new Set([...f.sources.values(), f.body.mesh.geometry])) geometry.dispose();
    f.rig.dispose(); await vite.close();
  }
});

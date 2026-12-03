import assert from "node:assert/strict";
import test, { after, before } from "node:test";
import { createServer } from "vite";
import { Bone, BufferGeometry, CylinderGeometry, Float32BufferAttribute, Group, MeshBasicMaterial, Skeleton, SkinnedMesh, Uint8BufferAttribute, Vector3 } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

let vite, prepareArmorSkin;
before(async () => {
  vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false, watch: null }, logLevel: "error" });
  ({ prepareArmorSkin } = await vite.ssrLoadModule("/src/game/characters/armorSkin.ts"));
});
after(async () => { await vite?.close(); });

function fixture() {
  const root = new Group();
  const rows = [["pelvis", 0, .98], ["spine_01", 0, 1.08], ["spine_02", 0, 1.18], ["spine_03", 0, 1.28], ["spine_04", 0, 1.38],
    ["clavicle_l", .09, 1.40], ["upperarm_l", .16, 1.36], ["lowerarm_l", .25, 1.18], ["hand_l", .35, 1.00],
    ["upperarm_twist_01_l", .19, 1.30], ["lowerarm_twist_01_l", .29, 1.11]];
  const bones = rows.map(([name, x, y]) => { const bone = new Bone(); bone.name = name; bone.position.set(x, y, 0); root.add(bone); return bone; });
  root.updateMatrixWorld(true);
  const rig = new Skeleton(bones), joint = name => bones.findIndex(bone => bone.name === name);
  function weighted(geometry, influences) {
    const count = geometry.attributes.position.count, indices = [], weights = [];
    for (let i = 0; i < count; i++) for (let c = 0; c < 4; c++) {
      indices.push(influences[c] ? joint(influences[c][0]) : 0); weights.push(influences[c]?.[1] ?? 0);
    }
    return geometry.setAttribute("skinIndex", new Uint8BufferAttribute(indices, 4)).setAttribute("skinWeight", new Float32BufferAttribute(weights, 4));
  }
  const torso = weighted(new CylinderGeometry(.1, .11, .55, 16, 3, true).translate(0, 1.175, .018), [["spine_02", .25], ["spine_03", .75]]);
  // This arm is closer to the garment than the torso. It must never become the replacement donor.
  const arm = weighted(new CylinderGeometry(.035, .035, .35, 8, 1, true).translate(.15, 1.15, .018), [["upperarm_l", 1]]);
  const body = mergeGeometries([torso, arm]); torso.dispose(); arm.dispose();
  function cloth(points, influences) {
    const positions = points.flat(), uv = points.flatMap((_, i) => [i / points.length, i % 2]);
    const g = new BufferGeometry().setAttribute("position", new Float32BufferAttribute(positions, 3))
      .setAttribute("uv", new Float32BufferAttribute(uv, 2));
    const indices = [], weights = [];
    for (let i = 0; i < points.length; i++) for (let c = 0; c < 4; c++) {
      indices.push(influences[i][c] ? joint(influences[i][c][0]) : 0); weights.push(influences[i][c]?.[1] ?? 0);
    }
    return g.setAttribute("skinIndex", new Uint8BufferAttribute(indices, 4)).setAttribute("skinWeight", new Float32BufferAttribute(weights, 4))
      .setIndex(Array.from({ length: Math.floor(points.length / 3) * 3 }, (_, i) => i));
  }
  return { root, bones, rig, joint, body, cloth, dispose() { body.dispose(); rig.dispose(); } };
}
function skin(g, vertex) {
  const weights = new Map();
  for (let c = 0; c < 4; c++) {
    const weight = g.attributes.skinWeight.getComponent(vertex, c);
    if (weight) weights.set(g.attributes.skinIndex.getComponent(vertex, c), weight);
  }
  return weights;
}
function snapshot(g) {
  return { index: g.index?.array.slice(), attributes: Object.fromEntries(Object.entries(g.attributes).map(([name, attr]) => [name, attr.array.slice()])) };
}
function unchanged(g, saved) {
  assert.deepEqual(g.index?.array, saved.index);
  for (const [name, values] of Object.entries(saved.attributes)) assert.deepEqual(g.attributes[name].array, values, `cached ${name} stays immutable`);
}

test("armor repairs lower armhole anchors while preserving shoulders, torso weights, UV twins and fitted positions", () => {
  const f = fixture(), source = f.cloth([[.142, 1.20, -.04], [.130, 1.18, -.04], [.145, 1.23, -.035], [.142, 1.20, -.04],
    [.135, 1.35, -.04], [.135, 1.42, -.04], [.1, 1.20, -.09]], [
    [["upperarm_l", .9], ["spine_04", .1]], [["spine_04", 1]], [["upperarm_l", .9], ["spine_04", .1]],
    [["upperarm_l", .9], ["spine_04", .1]], [["upperarm_l", .75], ["spine_04", .20], ["clavicle_l", .05]],
    [["upperarm_l", .5], ["clavicle_l", .5]], [["spine_02", .2], ["spine_03", .8]],
  ]);
  const saved = snapshot(source), donorSaved = snapshot(f.body), fitted = source.clone().translate(-.002, 0, .004);
  const positions = fitted.attributes.position.array.slice(), fit = prepareArmorSkin(f.body, f.rig);
  try {
    const result = fit.fit(source, fitted);
    assert.equal(result, fitted, "reuse the already owned contour geometry");
    assert.deepEqual(result.attributes.position.array, positions);
    assert.deepEqual(result.attributes.uv.array, saved.attributes.uv);
    assert.deepEqual(result.index.array, saved.index);
    assert.equal(skin(result, 0).get(f.joint("upperarm_l")) ?? 0, 0);
    assert.deepEqual(skin(result, 0), skin(result, 3), "separate UV vertices with one position keep exactly the same motion");
    assert.deepEqual(skin(result, 1), skin(source, 1), "a correct lower torso anchor remains unchanged");
    assert.deepEqual(skin(result, 5), skin(source, 5), "the upper shoulder attachment remains unchanged");
    assert.deepEqual(skin(result, 6), skin(source, 6), "existing torso-only blends remain unchanged");
    assert.ok(skin(result, 4).get(f.joint("upperarm_l")) > 0 && skin(result, 4).get(f.joint("upperarm_l")) < .75,
      "the shoulder transition fades rather than changing to a rigid torso cutoff");
    assert.ok(Math.abs(skin(result, 4).get(f.joint("clavicle_l")) - .05) < 1e-6, "the clavicle retains its authored attachment");
    for (let i = 0; i < source.attributes.position.count; i++) {
      const weights = skin(result, i);
      assert.ok(weights.size <= 4);
      assert.ok(Math.abs([...weights.values()].reduce((sum, value) => sum + value, 0) - 1) < 1e-6);
      assert.ok([...weights].every(([joint, value]) => Number.isInteger(joint) && joint >= 0 && joint < f.bones.length && Number.isFinite(value) && value >= 0));
    }
    unchanged(source, saved); unchanged(f.body, donorSaved);
  } finally { fit.dispose(); fit.dispose(); source.dispose(); fitted.dispose(); f.dispose(); }
});

test("a fully arm-weighted waist follows the first torso surface rather than the nearest arm", () => {
  const f = fixture(), source = f.cloth([[.15, 1.10, .018], [.14, 1.12, .018], [.15, 1.14, .018]], [
    [["lowerarm_l", 1]], [["spine_03", 1]], [["upperarm_l", 1]],
  ]), fit = prepareArmorSkin(f.body, f.rig), result = fit.fit(source);
  const material = new MeshBasicMaterial(), oldMesh = new SkinnedMesh(source, material), newMesh = new SkinnedMesh(result, material);
  oldMesh.bind(f.rig); newMesh.bind(f.rig); f.root.add(oldMesh, newMesh); f.root.updateMatrixWorld(true);
  const distance = mesh => mesh.getVertexPosition(0, new Vector3()).distanceTo(mesh.getVertexPosition(1, new Vector3()));
  try {
    assert.ok(result && result !== source);
    assert.ok(Math.abs(skin(result, 0).get(f.joint("spine_02")) - .25) < 1e-6);
    assert.ok(Math.abs(skin(result, 0).get(f.joint("spine_03")) - .75) < 1e-6);
    assert.equal(skin(result, 0).get(f.joint("upperarm_l")) ?? 0, 0);
    const before = distance(oldMesh), fittedBefore = distance(newMesh);
    f.bones[f.joint("lowerarm_l")].rotation.z = -1.6; f.bones[f.joint("upperarm_l")].rotation.z = -1.6;
    f.root.updateMatrixWorld(true); f.rig.update();
    assert.ok(distance(oldMesh) - before > .06, "the fixture reproduces the original moving waist spike");
    assert.ok(Math.abs(distance(newMesh) - fittedBefore) < 1e-6, "raising the arm no longer pulls the vest's waist");
  } finally { fit.dispose(); source.dispose(); result.dispose(); material.dispose(); f.dispose(); }
});

test("missing torso rays retain a bounded skeleton fallback and no-op inputs allocate no derived geometry", () => {
  const f = fixture(), empty = new BufferGeometry(), fit = prepareArmorSkin(empty, f.rig);
  const source = f.cloth([[.14, 1.10, .018], [.14, 1.42, .018], [.1, 1.20, .05]], [
    [["hand_l", 1]], [["upperarm_l", .5], ["clavicle_l", .5]], [["spine_03", 1]],
  ]), saved = snapshot(source), result = fit.fit(source);
  const shoulderOnly = f.cloth([[.13, 1.42, .02]], [[["upperarm_l", .5], ["clavicle_l", .5]]]);
  try {
    assert.ok(result);
    assert.ok((skin(result, 0).get(f.joint("spine_01")) ?? 0) > .79);
    assert.ok((skin(result, 0).get(f.joint("spine_02")) ?? 0) > .19);
    assert.equal(skin(result, 0).get(f.joint("hand_l")) ?? 0, 0);
    assert.equal(fit.fit(shoulderOnly), undefined);
    const incomplete = new BufferGeometry(); assert.equal(fit.fit(incomplete), undefined); incomplete.dispose();
    unchanged(source, saved);
    fit.dispose(); fit.dispose(); assert.equal(fit.fit(source), undefined, "a released preparation cannot reuse its donor acceleration structure");
  } finally { fit.dispose(); source.dispose(); result.dispose(); shoulderOnly.dispose(); empty.dispose(); f.dispose(); }
});

test("four occupied arm channels remain normalized and identical across fabric and separate hardware", () => {
  const f = fixture(), source = f.cloth([[.14, 1.34, .04], [.14, 1.34, .04], [.145, 1.34, .04]], Array.from({ length: 3 }, () => [
    ["upperarm_l", .1], ["upperarm_twist_01_l", .2], ["lowerarm_l", .3], ["lowerarm_twist_01_l", .4],
  ])), hardware = source.clone(), fit = prepareArmorSkin(f.body, f.rig), result = fit.fit(source), metal = fit.fit(hardware);
  try {
    for (let i = 0; i < 3; i++) {
      assert.deepEqual(skin(result, i), skin(metal, i));
      const weights = skin(result, i);
      assert.ok(weights.size <= 4 && weights.has(f.joint("spine_03")));
      assert.ok(Math.abs([...weights.values()].reduce((sum, value) => sum + value, 0) - 1) < 1e-6);
    }
    assert.deepEqual(skin(result, 0), skin(result, 1));
  } finally { fit.dispose(); source.dispose(); hardware.dispose(); result.dispose(); metal.dispose(); f.dispose(); }
});

import assert from "node:assert/strict";
import test from "node:test";
import { BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial, Texture } from "three";
import { applyTrialPaint, finishes } from "../src/vehicles/cosmetics/trialFinish.ts";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";

const id = "review-sierra-2500-hd-double-cab";
function part(name, count, material) {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(count * 3), 3));
  const mesh = new Mesh(geometry, material);
  mesh.name = name;
  return mesh;
}

// Synthetic triangles cover the measured atlas zones, including grille
// vertices whose UVs overlap the interior but lie beyond its forward edge.
function panel(name, paint) {
  const shell = name === "chassis_carpaint003", count = shell ? 11449 : 796;
  const mesh = part(name, count, paint), p = mesh.geometry.attributes.position;
  const uv = new BufferAttribute(new Float32Array(count * 2), 2);
  const inner = shell ? 905 : 98;
  for (let i = 0; i < inner; i++) uv.setXY(i, .24, .37);
  for (let i = inner; i < inner + 3; i++) {
    if (shell) uv.setXY(i, .24, .37);
    p.setZ(i, .47);
  }
  const index = Array.from({ length: shell ? 48504 : 3633 },
    (_, i) => i < (shell ? 3234 : 336) ? i % inner : inner + i % 3);
  mesh.geometry.setAttribute("uv", uv);
  mesh.geometry.setIndex(index);
  return mesh;
}

test("all Sierra HD finishes retain the factory trim on the body and both doors", () => {
  const paint = new MeshStandardMaterial({ name: "Material.001", map: new Texture() });
  const panels = ["chassis_carpaint003", "detach_door_L_carpaint001", "detach_door_R_carpaint001"]
    .map(name => panel(name, paint));
  const root = new Group().add(...panels), originals = panels.map(m => m.geometry);
  for (const finish of Object.keys(finishes)) {
    const restore = applyTrialPaint(root, id, { color: "#ff2200", finish });
    let disposed = 0;
    for (const [i, mesh] of panels.entries()) {
      const [coat, cabin] = mesh.material;
      assert.equal(coat.color.getHex(), 0xff2200);
      assert.equal(coat.map, paint.map);
      assert.equal(cabin, paint);
      assert.equal(cabin.color.getHex(), 0xffffff);
      assert.deepEqual(mesh.geometry.groups.map(group => group.count), i ? [3297, 336] : [45270, 3234]);
      assert.ok(mesh.geometry.index.getX(0) >= (i ? 98 : 905));
      assert.equal(mesh.geometry.index.getX(mesh.geometry.groups[1].start), 0);
      mesh.geometry.addEventListener("dispose", () => disposed++);
    }
    restore();
    assert.equal(disposed, 3);
    for (const [i, m] of panels.entries()) {
      assert.equal(m.geometry, originals[i]);
      assert.equal(m.material, paint);
      assert.equal(m.geometry.groups.length, 0);
    }
  }
});

function glazing() {
  const mesh = part("glasses_glass003", 629, new MeshStandardMaterial({ name: "Sierra_Window", transparent: true }));
  const p = mesh.geometry.attributes.position, indices = [];
  for (const [i, [x, y, z, triangles]] of [[-.14, -.04, .48, 176], [.14, -.04, -.48, 187],
    [0, .03, .1, 224], [.14, -.04, .48, 176], [-.14, -.04, -.48, 187]].entries()) {
    for (let j = 0; j < 3; j++) p.setXYZ(3 * i + j, x, y, z);
    for (let j = 0; j < triangles; j++) indices.push(3 * i, 3 * i + 1, 3 * i + 2);
  }
  mesh.geometry.setIndex(indices);
  return mesh;
}

test("Sierra HD cabin tint stays independent of all four lamp covers and restores cleanly", () => {
  const mesh = glazing(), { geometry, material } = mesh;
  const restore = prepareTrialSurfaces(id, mesh);
  const [pane, lens] = mesh.material;
  assert.ok(pane.userData.cabinWindow);
  assert.ok(lens.userData.opticalCover && !lens.userData.cabinWindow);
  pane.opacity = .68;
  assert.equal(lens.opacity, .14);
  assert.ok(lens.transparent && !lens.depthWrite);
  assert.deepEqual(mesh.geometry.groups.map(group => group.count), [672, 2178]);
  assert.equal(mesh.geometry.index.getX(0), 6);
  assert.equal(mesh.geometry.index.getX(672), 0);
  restore();
  assert.equal(mesh.geometry, geometry);
  assert.equal(mesh.material, material);
  assert.equal(geometry.index.getX(0), 0);
});

test("changed Sierra islands and other vehicles retain the regular surface path", () => {
  const mesh = glazing(), { geometry } = mesh;
  const other = prepareTrialSurfaces("review-other", mesh);
  assert.equal(mesh.geometry, geometry);
  other();
  geometry.index.setX(0, 6);
  const restore = prepareTrialSurfaces(id, mesh);
  assert.equal(mesh.geometry, geometry);
  restore();
  const panelMesh = panel("chassis_carpaint003", new MeshStandardMaterial({ name: "Material.001", map: new Texture() }));
  const original = panelMesh.geometry;
  original.index.setX(0, 905);
  const undo = applyTrialPaint(panelMesh, id, { color: "#ee3344", finish: "Gloss" });
  assert.equal(panelMesh.geometry, original);
  undo();
});

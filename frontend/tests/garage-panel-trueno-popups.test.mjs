import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Raycaster, Vector3 } from "three";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";
import { fitTruenoPopups } from "../src/vehicles/tools/truenoPopups.ts";

const base = "review-trueno-ae86-";
function syntheticPair() {
  const root = new Group();
  for (const [verts, triangles] of [[3608, 1681], [439, 305], [1029, 674], [297, 239], [276, 204], [2194, 1528]]) {
    const g = new BufferGeometry();
    const positions = new Float32Array(verts * 3);
    positions.set([.5, .6, 1.86, -.5, .6, 1.86]);
    g.setAttribute("position", new Float32BufferAttribute(positions, 3));
    g.setIndex([...Array(triangles * 3).fill(0), ...Array(triangles * 3).fill(1)]);
    const part = new Mesh(g, new MeshStandardMaterial());
    part.name = "AE86SK_Light_F_101_SK_Light_F_101_MI_Glass_Light" + (6 + root.children.length);
    root.add(part);
  }
  return root;
}

test("standalone Trueno lamps wink independently and restore their shared source", () => {
  const root = syntheticPair();
  const originals = root.children.slice();
  const fit = fitTruenoPopups(base + "1985", root);
  const left = root.getObjectByName("TruenoPopupLeft"), right = root.getObjectByName("TruenoPopupRight");
  assert.ok(originals.every(m => !m.visible));
  assert.ok(left.position.x > 0 && right.position.x < 0);
  assert.equal(left.children[3].material, originals[3].material);
  assert.equal(fitTruenoPopups(base + "1985", root), undefined);
  for (const [a, b, power] of [[1, 0, 1], [.5, 1, 2], [0, 1, 0], [0, 0, 2]]) {
    fit.set(a, b, power);
    for (const [hinge, lift] of [[left, a], [right, b]]) {
      assert.ok(Math.abs(hinge.rotation.x + 1.29 * lift) < 1e-6);
      assert.equal(hinge.children[0].material.emissiveIntensity > 0, power > 0 && lift === 1);
    }
  }
  fit.dispose();
  fit.dispose();
  assert.deepEqual(root.children, originals);
  assert.ok(originals.every(m => m.visible));
});

test("native kits, fixed lamps, or a changed final draw never receive partial hinges", () => {
  const root = syntheticPair();
  for (const id of ["ae86", "review-gr-supra-a91-cf"]) assert.equal(fitTruenoPopups(id, root), undefined);
  root.children.at(-1).geometry.index.setX(1, 1);
  assert.equal(fitTruenoPopups(base + "pandem-v1", root), undefined);
  assert.equal(root.children.length, 6);
  assert.ok(root.children.every(m => m.visible));
});

const directory = process.env.AVENSKY_LAMP_MODELS;
for (const slug of ["1985", "pandem-v1", "project-d", "project-d-2k"]) {
  test(slug + " exposes only the raised Trueno lens and retains all bodywork", { skip: !directory }, async () => {
    const id = base + slug.replace("-2k", "");
    const { scene } = await loadVehicleGeometry(await readFile(join(directory, base + slug + ".glb")));
    const restore = prepareTrialSurfaces(id, scene);
    scene.updateMatrixWorld(true);
    const originals = new Map();
    scene.traverse(m => { if (m.isMesh) originals.set(m, [m.geometry, m.visible]); });
    const count = () => {
      let indices = 0;
      scene.traverseVisible(m => { if (m.isMesh) indices += m.geometry.index?.count ?? 0; });
      return indices;
    };
    const before = count();
    const fit = fitTruenoPopups(id, scene);
    assert.ok(fit);
    assert.equal(count(), before);
    for (const left of [0, 1]) {
      fit.set(left, 1 - left, 1);
      scene.updateMatrixWorld(true);
      for (const side of ["Left", "Right"]) {
        const lens = scene.getObjectByName("TruenoPopup" + side).children[0];
        const center = lens.geometry.boundingBox.getCenter(new Vector3()).applyMatrix4(lens.matrixWorld);
        const ray = new Raycaster(new Vector3(center.x, center.y, 3), new Vector3(0, 0, -1));
        const hit = ray.intersectObject(scene).find(h => h.object.visible);
        assert.equal(hit?.object === lens, (side === "Left") === !!left);
      }
    }
    fit.dispose();
    for (const [m, [geometry, visible]] of originals) {
      assert.equal(m.geometry, geometry);
      assert.equal(m.visible, visible);
    }
    restore();
  });
}

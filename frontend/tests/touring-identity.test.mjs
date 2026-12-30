import { prepareGaragePointLights } from "../src/game/preview/garagePointLights.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial, Texture } from "three";
import { cleanTouringIdentity } from "../src/vehicles/tools/touringIdentity.ts";
import { mountLicensePlate } from "../src/vehicles/cosmetics/licensePlate.ts";
import { plateHolders } from "../src/vehicles/cosmetics/plateFits.ts";

function draw(name, slot, vertices, indices) {
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(3 * vertices), 3));
  g.setIndex(new BufferAttribute(Uint32Array.from({ length: indices }, (_, i) => i % vertices), 1));
  const m = new Mesh(g, new MeshStandardMaterial({name: slot}));
  m.name = name;
  return m;
}

test("VXR trims only recognized chrome leaves and restores them on disposal", () => {
  const root = new Group();
  const oval = draw("polySurface424", "Chrome", 833, 2952);
  const grille = draw("polySurface420", "Chrome", 146, 510);
  const changed = draw("polySurface219", "Chrome", 1333, 5214);
  root.add(oval, grille, changed);
  assert.equal(cleanTouringIdentity("landcruiser", root), undefined);
  const undo = cleanTouringIdentity("review-land-cruiser-lc300-vxr", root);
  assert.equal(oval.visible, false);
  assert.equal(grille.visible, true);
  assert.equal(changed.visible, true);
  undo();
  assert.equal(oval.visible, true);
});

test("Palomar brake artwork uses unmarked red without overwriting another car's atlas", () => {
  const root = new Group();
  const brake = draw("mSM_Brake_FL_0000", "m:MAT_Tire_Brake_048", 847, 1989);
  const cached = brake.geometry;
  cached.setAttribute("uv", new BufferAttribute(new Float32Array(847 * 2).fill(.4), 2));
  root.add(brake);
  const undo = cleanTouringIdentity("review-bmw-m3-e46-gtr-2005", root);
  const v = cached.index.getX(420 * 3);
  assert.ok(Math.abs(brake.geometry.attributes.uv.getX(v) - .2) < 1e-6);
  assert.ok(Math.abs(cached.attributes.uv.getX(v) - .4) < 1e-6);
  assert.equal(brake.geometry.attributes.uv.getX(0), cached.attributes.uv.getX(0));
  undo();
  assert.equal(brake.geometry, cached);
});

test("Sigma paint clears the baked shadow while retaining the shared atlas and previous shader", () => {
  const mesh = draw("Mesh038_1", "Ext_CarPaint", 5867, 32367);
  mesh.geometry.setAttribute("uv", new BufferAttribute(new Float32Array(5867 * 2), 2));
  const source = mesh.material;
  source.map = new Texture();
  source.onBeforeCompile = shader => { shader.fragmentShader += "\n// original"; };
  const undo = cleanTouringIdentity("review-fortuner-sigma4", mesh);
  // The same source is still used on another panel. Preparing both for the
  // garage must not pull the sibling's lighting hook into the cleaned copy.
  const sibling = new Mesh(mesh.geometry, source);
  const release = prepareGaragePointLights(new Group().add(mesh, sibling), "vehicle");
  const shader = {fragmentShader: "#include <map_fragment>\n#include <lights_fragment_maps>"};
  mesh.material.onBeforeCompile(shader);
  assert.match(shader.fragmentShader, /original/);
  assert.match(shader.fragmentShader, /vMapUv/);
  assert.equal(mesh.material.map, source.map);
  assert.equal(shader.fragmentShader.match(/vec3 vehicleNormal =/g)?.length, 1);
  release();
  undo();
  assert.equal(mesh.material, source);
});

test("measured trial plates stay attached in local coordinates including the angled Rubicon holder", t => {
  const old = globalThis.document;
  const noop = () => {};
  const context = new Proxy({canvas:{}, createLinearGradient:()=>({addColorStop:noop})}, {
    get(target,key) { return target[key] ?? noop; },
  });
  globalThis.document = {createElement:()=>({ getContext:()=>context })};
  t.after(() => { if (old) globalThis.document = old; else delete globalThis.document; });
  for (const id of ["review-land-cruiser-lc300-vxr", "review-bmw-m3-e46-gtr-2005",
    "review-wrangler-unlimited-rubicon-2013"]) {
    const root = new Group();
    const mounts = plateHolders(id);
    for (const {mesh,vertices,indices} of mounts) root.add(draw(mesh,"holder",vertices,indices));
    const plate = mountLicensePlate(root, id, {plateText:"COAST"}, true);
    assert.ok(plate);
    const rear = root.getObjectByName("custom-rear-plate");
    assert.equal(rear.parent.name, mounts[0].mesh);
    if (id.includes("wrangler")) {
      const v = rear.geometry.attributes.position;
      const dz = v.getZ(1) - v.getZ(0), dx = v.getX(1) - v.getX(0);
      assert.ok(Math.abs(dz / dx - .08746) < .00001);
    }
    if (id.includes("lc300")) assert.equal(root.getObjectByName("custom-front-plate").material, rear.material);
    plate.dispose();
    assert.equal(root.getObjectByName("custom-rear-plate"), undefined);
  }
});

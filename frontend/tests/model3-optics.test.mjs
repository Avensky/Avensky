import assert from "node:assert/strict";
import test from "node:test";
import { BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial, Texture } from "three";
import { applyTrialPaint } from "../src/vehicles/cosmetics/trialFinish.ts";
import { model3VisualId, model3Optic } from "../src/vehicles/tools/model3Optics.ts";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";

const base = "review-model-3-standard-source", donor = "review-model-3-realistic-graphics";
function part(name, material, vertices, indices) {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(vertices * 3), 3));
  geometry.setIndex(new BufferAttribute(new Uint16Array(indices), 1));
  return Object.assign(new Mesh(geometry, material), { name });
}

test("Model 3 identifies the loaded export without redirecting imports with a different layout", () => {
  const source = new MeshStandardMaterial({ name: "tembus_red.0" });
  const model = new Group(), near = part("Object_425", source, 3078, 17301);
  model.add(near);
  assert.equal(model3VisualId(base), base);
  assert.equal(model3VisualId(base, model), base);
  assert.equal(model3Optic(donor, near), undefined);
  const cover = part("Object_425", source, 3078, 17304);
  model.remove(near).add(cover);
  assert.equal(model3VisualId(base, model), donor);
  assert.equal(model3VisualId("other", model), "other");
  assert.equal(model3Optic("other", cover), undefined);
});

test("a standard save gets the donor's clear optics, powered-only projectors, window tint and paint slots", () => {
  const map = new Texture();
  const glass = new MeshStandardMaterial({ name: "tembus_red.0", map, transparent: true, opacity: .816 });
  const bulb = new MeshStandardMaterial({ name: "left_front_light", map, emissiveMap: map, emissive: 0xffffff });
  const model = new Group();
  const front = part("Object_425", glass, 3078, 17304);
  const rear = part("Object_441", glass, 1574, 8976);
  const adjacent = part("other", glass, 1574, 8976);
  const projector = part("Object_86", bulb, 167, 858);
  const window = part("Object_303", new MeshStandardMaterial({ name: "glass.0", map }), 458, 2736);
  const panel = part("Object_51", new MeshStandardMaterial({ name: "primary" }), 3, 3);
  model.add(front, rear, adjacent, projector, window, panel);
  const original = model.children.map(m => m.material);
  const restore = prepareTrialSurfaces(base, model);
  assert.equal(model3VisualId(base, model), donor);
  for (const { material } of [front, rear]) {
    assert.ok(material.transparent && !material.depthWrite && !material.userData.cabinWindow);
    assert.equal(material.map, null);
    assert.ok(material.roughness <= .1);
  }
  assert.ok(front.material.opacity < rear.material.opacity && rear.material.opacity < .3);
  assert.ok(rear.material.color.r > rear.material.color.b);
  assert.equal(projector.material.emissive.getHex(), 0);
  assert.equal(projector.material.emissiveMap, null);
  assert.equal(bulb.emissiveMap, map);
  assert.equal(adjacent.material, glass);
  assert.equal(glass.map, map);
  assert.ok(window.material.userData.cabinWindow && !window.material.map);
  const undo = applyTrialPaint(model, base, { color: "#0044aa", finish: "Gloss" });
  assert.equal(panel.material.color.getHexString(), "0044aa");
  assert.equal(projector.material.name, "left_front_light");
  undo();
  let disposed = 0;
  for (const m of [front, rear, projector]) m.material.addEventListener("dispose", () => disposed++);
  restore();
  assert.equal(disposed, 3);
  model.children.forEach((mesh, i) => assert.equal(mesh.material, original[i]));
});

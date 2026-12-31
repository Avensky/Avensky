import assert from "node:assert/strict";
import test from "node:test";
import { BufferAttribute, BufferGeometry, DoubleSide, FrontSide, Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Texture } from "three";
import { applyTrialPaint } from "../src/vehicles/cosmetics/trialFinish.ts";
import { auditReviewLamps } from "../src/vehicles/tools/reviewLamps.ts";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";

const id = "review-tacoma-baja";
const group = name => Object.assign(new Group(), { name });
function piece(root, part, material, vertices = 3, indices = 3) {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(vertices * 3), 3));
  geometry.setIndex(Array(indices).fill(0));
  const mesh = new Mesh(geometry, material);
  root.add(group(part).add(mesh));
  return mesh;
}

test("TT27 keeps the roof opaque and tints only one wall of measured glass", () => {
  const root = group("TT27_Sprung");
  const glass = name => new MeshPhysicalMaterial({ name: "Glass_Window_" + name, transmission: 1 });
  const light = glass("LightTinted"), dark = glass("DarkTinted"), heavy = glass("HeavilyTinted");
  const roof = piece(root, "cab_09", heavy, 136, 540);
  const panes = [piece(root, "cab_05", light, 234, 960), piece(root, "door", light, 209, 846),
    piece(root, "cab_20", dark, 580, 2448), piece(root, "cab_21", dark, 142, 576)];
  const unmatched = piece(root, "other", light, 209, 843);
  const restore = prepareTrialSurfaces(id, root);
  assert.ok(roof.material.userData.opaqueRoof && !roof.material.userData.cabinWindow);
  assert.ok(!roof.material.transparent && roof.material.depthWrite && !roof.material.transmission);
  assert.equal(roof.material.side, DoubleSide);
  for (const { material } of panes) {
    assert.ok(material.userData.cabinWindow && material.transparent && !material.depthWrite);
    assert.equal(material.transmission, 0);
    assert.equal(material.side, FrontSide);
  }
  assert.equal(unmatched.material.side, DoubleSide);
  restore();
  assert.equal(roof.material, heavy);
  assert.equal(heavy.transmission, 1);
  assert.equal(panes[0].material, light);
  const stock = prepareTrialSurfaces("review-tacoma-trd-pro-2024", root);
  assert.ok(roof.material.userData.cabinWindow);
  assert.equal(panes[0].material.side, DoubleSide);
  stock();
});

test("Baja paint keeps both original and TT27 shell matches reversible", () => {
  for (const name of ["color_6383466", "Midnight blue | TRD metallic"]) {
    const root = group("truck");
    const paint = new MeshStandardMaterial({ name, normalMap: new Texture() });
    const body = piece(root, "hood", paint), other = piece(root, "trim", new MeshStandardMaterial({ name: name + " trim" }));
    const trim = other.material;
    const restore = applyTrialPaint(root, id, { color: "#dd1100", finish: "Metallic" });
    assert.equal(body.material.color.getHex(), 0xdd1100);
    assert.equal(body.material.normalMap, paint.normalMap);
    assert.equal(other.material, trim);
    restore();
    assert.equal(body.material, paint);
  }
});

test("Baja uses the TT27 lamp positions without changing the fallback or auxiliary lamps", () => {
  const root = group("original");
  const clear = new MeshStandardMaterial({ name: "Clear polycarbonate lamp cover", transparent: true, depthWrite: false });
  const red = new MeshStandardMaterial({ name: "Plastic_Red_R0.15_SphericalNormalMap" });
  const white = new MeshStandardMaterial({ name: "Light_White_E50.0_", emissive: 0xffffff, emissiveIntensity: 3 });
  const front = piece(root, "headlight_17", clear, 1440, 7464);
  const rear = piece(root, "gablight_06", red, 874, 3144);
  const led = piece(root, "headlight_01", white, 380, 1584);
  const extra = piece(root, "bumper_front_07", white, 656, 2304);
  function pair(mesh, left, right, y, top, back, z) {
    const { attributes: { position }, index } = mesh.geometry;
    for (let i = 0; i < position.count; i++) position.setXYZ(i, left, y, back);
    position.setXYZ(1, left, top, z).setXYZ(2, left + .05, y, back);
    position.setXYZ(3, right, y, back).setXYZ(4, right, top, z).setXYZ(5, right - .05, y, back);
    for (let i = 0; i < index.count; i++) index.setX(i, i % 6);
  }
  pair(front, -.884, .887, 1.229, 1.437, 2.116, 2.514);
  pair(rear, -.833, .835, 1.175, 1.505, -2.535, -2.371);
  const fallback = prepareTrialSurfaces(id, root);
  assert.equal(led.material, white);
  assert.equal(front.material, clear);
  assert.equal(auditReviewLamps(id, root), null);
  fallback();
  root.name = "TT27_Sprung";
  const restore = prepareTrialSurfaces(id, root);
  assert.equal(front.material.opacity, .14);
  assert.equal(led.material.emissiveIntensity, 0);
  assert.equal(extra.material, white);
  assert.deepEqual(auditReviewLamps(id, root), { ok: true, headlights: 2488, brakes: 1048 });
  front.position.y += .02;
  assert.equal(auditReviewLamps(id, root).ok, false);
  restore();
  assert.equal(front.material, clear);
  assert.equal(led.material, white);
});

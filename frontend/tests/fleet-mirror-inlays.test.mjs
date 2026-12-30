import test from "node:test";
import assert from "node:assert/strict";
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, ShaderLib } from "three";
import { prepareGaragePointLights } from "../src/game/preview/garagePointLights.ts";
import { fitVehicleMirrors } from "../src/vehicles/tools/vehicleMirrors.ts";
import { applyTrialPaint } from "../src/vehicles/cosmetics/trialFinish.ts";

function fixture(material, size = 178) {
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(new Float32Array(size * 3), 3));
  g.setIndex(Array.from({length: 522}, (_, i) => Math.min(i, size - 1)));
  return new Mesh(g, material);
}

function shader(m) {
  const s = { ...ShaderLib.standard, uniforms: {} };
  m.onBeforeCompile(s, {});
  return s;
}

test("1998 Supra door inlays isolate the silver pane from the shared exhaust and painted cap", () => {
  const root = new Group(), source = new MeshStandardMaterial({ name: "mirror.001" });
  const left = fixture(source), right = fixture(source, 175), pipe = fixture(source);
  const saved = left.geometry;
  saved.attributes.position.setXYZ(0, .784719, .747126, .226331);
  right.geometry.attributes.position.setXYZ(0, -.77106, .747126, .226331);
  root.add(left, right, pipe);
  assert.equal(fitVehicleMirrors(root, "supra"), undefined);
  const restore = fitVehicleMirrors(root, "stage-supra-1998");
  assert.equal(pipe.material, source);
  assert.equal(pipe.geometry.attributes.mirrorPane, undefined);
  assert.equal(saved.attributes.mirrorPane, undefined);
  assert.equal(left.geometry.index, saved.index);
  assert.equal(left.geometry.attributes.mirrorPane.getX(0), 1);
  assert.equal(right.geometry.attributes.mirrorPane.getX(120), 0);
  assert.equal(right.geometry.attributes.mirrorPane.getX(127), 1);
  assert.equal(fitVehicleMirrors(root, "supra-1998"), undefined);
  assert.doesNotMatch(shader(left.material).fragmentShader, /floorHit/);
  const leave = prepareGaragePointLights(root, "vehicle");
  const {vertexShader, fragmentShader} = shader(left.material);
  assert.match(vertexShader, /vMirrorPane = mirrorPane/);
  assert.match(fragmentShader, /vMirrorPane > .99/);
  assert.match(fragmentShader, /floorHit/);
  assert.match(fragmentShader, /vMirrorPane <= .99[^]*vehicleNormal/);
  assert.doesNotMatch(shader(pipe.material).fragmentShader, /floorHit/);
  leave();
  assert.doesNotMatch(shader(left.material).fragmentShader, /floorHit/);
  restore();
  assert.equal(left.geometry, saved);
  assert.equal(left.material, source);
  assert.equal(right.material, source);
});

test("a matching material name alone cannot turn a new export into a mirror", () => {
  const pane = fixture(new MeshStandardMaterial({name: "mirror.001"}));
  assert.equal(fitVehicleMirrors(pane, "supra-1998"), undefined);
  pane.geometry.attributes.position.setXYZ(0, .784719, .747126, .226331);
  pane.geometry.index.setX(0, 2);
  assert.equal(fitVehicleMirrors(pane, "supra-1998"), undefined);
});

test("a dedicated pane retains its silver finish even on a paint-named slot", () => {
  const paint = new MeshStandardMaterial({name: "mm_ext"});
  const root = new Group(), cap = fixture(paint), glass = fixture(paint.clone());
  glass.material.userData.mirrorFace = true;
  root.add(cap, glass);
  const original = glass.material;
  const restore = applyTrialPaint(root, "review-camry-stock-car-nascar-2015", {color:"#cf1040", finish:"Gloss"});
  assert.equal(glass.material, original);
  assert.notEqual(cap.material, paint);
  restore();
  assert.equal(cap.material, paint);
});

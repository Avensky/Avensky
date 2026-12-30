import test from "node:test";
import assert from "node:assert/strict";
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, ShaderLib, SkinnedMesh } from "three";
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

test("W09 glass follows the skinned cab without touching the paint, skeleton or lamp indices", () => {
  const geometry = new BufferGeometry();
  const attributes = new Float32BufferAttribute(new Float32Array(6403 * 3), 3);
  attributes.setXYZ(103, -1.292826, 1.567104, .737216);
  geometry.setAttribute("position", attributes);
  geometry.setAttribute("skinWeight", new Float32BufferAttribute(new Float32Array(6403 * 4), 4));
  const index = Array(15648).fill(0);
  index[9] = 103;
  index[3 * 4937] = 4795;
  // Give all 12 mirror triangles distinct vertices from the surrounding cab.
  for (const first of [3, 4937]) {
    for (let j = 1; j < 18; j++) index[first * 3 + j] = index[first * 3] + j;
  }
  geometry.setIndex(index);
  const cab = new SkinnedMesh(geometry, new MeshStandardMaterial({name:"Tow | body Material"}));
  const restore = fitVehicleMirrors(cab, "review-w09-wrecker");
  assert.equal(cab.geometry.index, geometry.index);
  assert.equal(cab.geometry.attributes.skinWeight, geometry.attributes.skinWeight);
  const pane = cab.geometry.attributes.mirrorPane;
  assert.equal(pane.getX(103), 1);
  assert.equal(pane.getX(4795), 1);
  assert.equal(pane.getX(0), 0);
  restore();
  assert.equal(cab.geometry, geometry);
});

test("Baja 27 shares Tacoma door glass while its original fallback keeps a separate fit", () => {
  const material = new MeshStandardMaterial({ name: "Metal_Chrome_R0.0_" });
  const door = fixture(material, 111);
  door.geometry.setIndex(Array.from({length: 333}, (_, i) => i >= 120 && i < 273 ? 49 : 0));
  door.geometry.attributes.position.setXYZ(49, 3609, 3612, 6860);
  for (const model of ["review-tacoma-baja", "review-tacoma-single-cab", "review-tacoma-trd-pro-2024",
    "review-tacoma-baja-sprint", "review-strand-rescue-08"]) {
    const restore = fitVehicleMirrors(door, model);
    assert.equal(door.geometry.attributes.mirrorPane.getX(49), 1);
    assert.equal(door.geometry.attributes.mirrorPane.getX(0), 0);
    restore();
    assert.equal(door.material, material);
    assert.equal(door.geometry.attributes.mirrorPane, undefined);
  }
});

test("two previews share the pane buffer until the final preview leaves, never their paint hooks", () => {
  const car = fixture(new MeshStandardMaterial({name:"mirror.001"}));
  const original = car.geometry;
  original.attributes.position.setXYZ(0, .784719, .747126, .226331);
  const other = car.clone();
  const first = fitVehicleMirrors(car, "stage-supra-1998");
  const last = fitVehicleMirrors(other, "stage-supra-1998");
  assert.equal(car.geometry, other.geometry);
  assert.notEqual(car.material, other.material);
  let disposed = 0;
  other.geometry.addEventListener("dispose", () => disposed++);
  first();
  assert.equal(disposed, 0);
  assert.equal(car.geometry, original);
  assert.equal(other.geometry.attributes.mirrorPane.getX(0), 1);
  last();
  assert.equal(disposed, 1);
  assert.equal(other.geometry, original);
});

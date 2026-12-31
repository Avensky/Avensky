import test from "node:test";
import assert from "node:assert/strict";
import {
  BackSide, BufferGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh,
  MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, ShaderLib, SkinnedMesh, Texture,
} from "three";
import { auditMirrors, fleet } from "../scripts/audit-fleet-mirrors.mjs";
import { prepareGarageMirrors } from "../src/game/preview/garageMirrors.ts";
import { createVehicleMaterial } from "../src/vehicles/tools/vehicleMaterials.ts";
import { prepareGaragePointLights } from "../src/game/preview/garagePointLights.ts";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";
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

test("a reversed mirror gets a two-sided coating without carrying baked shadows or altering housings", () => {
  const map = new Texture();
  const source = new MeshStandardMaterial({ name: "Mirror_Glass", side: BackSide, aoMap: map, lightMap: map, bumpMap: map });
  const pane = createVehicleMaterial(source, false, "brz");
  assert.equal(pane.side, DoubleSide);
  assert.equal(pane.aoMap, null);
  assert.equal(pane.lightMap, null);
  assert.equal(pane.bumpMap, null);
  assert.equal(source.side, BackSide);
  assert.equal(source.aoMap, map);
  source.name = "Mirror Housing";
  const housing = createVehicleMaterial(source, false, "brz");
  assert.equal(housing.aoMap, map);
  assert.equal(housing.userData.mirrorFace, undefined);
});

test("both Camaro door inserts share the same lighting in garage and world without normals", () => {
  const root = new Group(), source = new MeshStandardMaterial({ name: "int1.001" });
  for (const [name, count, length, side] of [["LEFT", 144, 726, -1], ["RIGHT", 50, 210, 1]]) {
    const door = fixture(source, count);
    door.name = "MIRROR_" + name + "_GLASS";
    door.geometry.setIndex(Array.from({length}, (_, i) => i % count));
    door.geometry.attributes.position.setXYZ(1, .05, 0, 0);
    door.geometry.attributes.position.setXYZ(2, 0, .05, 0);
    door.position.x = side;
    root.add(door);
  }
  const entry = fleet.find(v => v.id === "camaro");
  assert.deepEqual(auditMirrors(entry, root), { road: "+X -X", garage: "+X -X" });
  assert.ok(root.children.every(door => door.material === source));
  const release = fitVehicleMirrors(root, entry.id);
  const world = root.children[1].material;
  assert.ok(world.flatShading && world.userData.mirrorFace);
  const owned = new Set();
  const bay = prepareGarageMirrors(root, entry.id, owned);
  assert.equal(owned.size, 1);
  assert.ok(bay.flatShading && bay.userData.mirrorFace);
  assert.ok(bay.color.equals(world.color));
  assert.equal(bay.metalness, world.metalness);
  assert.equal(bay.roughness, world.roughness);
  const leave = prepareGaragePointLights(root, "vehicle");
  assert.equal(shader(bay).fragmentShader.match(/vec2 floorHit/g).length, 1);
  leave();
  release();
  bay.dispose();
});

// Reproduce the recorded draw signatures, with synthetic buffers only.
for (const [id, slot, materialId, panes] of [
  ["review-civic-ek9-spoon", "mirrors", "material_44", [
    ["MIRROR_R001", 57, 243, -1], ["MIRROR_L001", 57, 243, 1], ["MIRROR_C001", 37, 108, 0],
  ]],
  ["review-camry-xv70-hybrid", "Mirror", "material_15", [
    ["Mesh073_5", 57, 258, -1], ["Mesh074_5", 57, 258, 1], ["Mesh002_5", 96, 480, 0],
  ]],
  ["review-wrx-sti-sti", "Mirror", "material_28", [
    ["Plane065_2", 196, 864, 0], ["Plane080_1", 246, 1248, 0],
  ]],
]) {
  test(id + " restores measured panes despite translucent placeholders and rejects changed exports", () => {
    const root = new Group();
    const source = new MeshPhysicalMaterial({
      name: slot, transparent: true, opacity: .2, depthWrite: false, specularIntensity: 0,
      map: new Texture(), normalMap: new Texture(), alphaMap: new Texture(),
    });
    source.userData.avenlab = { id: materialId };
    const doors = panes.map(([name, vertices, count, x]) => {
      const pane = fixture(source, vertices);
      pane.name = name;
      pane.geometry.setIndex(Array.from({length: count}, (_, i) => i % vertices));
      pane.position.x = x;
      if (name === "Plane065_2") {
        for (let i = 0; i < vertices; i++) pane.geometry.attributes.position.setX(i, i < vertices / 2 ? -1 : 1);
      }
      return pane;
    });
    const cap = doors[0].clone();
    cap.name = "EXT_body_mirrors001";
    root.add(...doors, cap);
    const entry = fleet.find(v => v.id === id);
    assert.deepEqual(auditMirrors(entry, root), { road: "+X -X", garage: "+X -X" });
    const restore = prepareTrialSurfaces(id, root);
    for (const door of doors) {
      const m = door.material;
      assert.ok(m.userData.mirrorFace && m.depthWrite && !m.transparent);
      assert.equal(m.side, DoubleSide);
      assert.equal(m.opacity, 1);
      assert.equal(m.normalMap, null);
      assert.equal(m.map, null);
      assert.equal(m.alphaMap, null);
    }
    assert.equal(cap.material, source);
    const leave = prepareGaragePointLights(root, "vehicle");
    for (const pane of doors) {
      const { fragmentShader } = shader(pane.material);
      assert.equal(fragmentShader.match(/vec2 reflectedRoof/g)?.length, 1);
      assert.match(fragmentShader, /floorHit .*ray.xz/);
      assert.doesNotMatch(fragmentShader, /vehicleNormal/);
    }
    leave();
    for (const pane of doors) assert.doesNotMatch(shader(pane.material).fragmentShader, /reflectedRoof/);
    restore();
    assert.ok(doors.every(door => door.material === source));
    assert.equal(source.opacity, .2);
    const right = doors[0];
    right.material = new MeshBasicMaterial({ name: slot });
    right.material.userData.avenlab = { id: "material_999" };
    assert.equal(fitVehicleMirrors(right, id), undefined);
    right.material.userData.avenlab.id = materialId;
    const release = fitVehicleMirrors(right, id);
    assert.ok(right.material.userData.mirrorFace);
    release();
    right.geometry.setIndex([0, 1, 2]);
    assert.equal(fitVehicleMirrors(right, id), undefined);
  });
}

test("ZX-6R uses only both surveyed glass islands, preserving the original shell and steering finish", () => {
  const original = new MeshStandardMaterial({ name:"Mesh" });
  const pair = fixture(original, 4645), controls = fixture(original, 4645);
  pair.name = "Side_Mirror";
  controls.name = "Steering_Wheel";
  const indices = Array(21072).fill(0);
  for (const [start, base] of [[1048,2873],[4560,3909]]) {
    for (let i = 0; i < 96 * 3; i++) indices[start * 3 + i] = base + (i % 64);
  }
  pair.geometry.setIndex(indices);
  const pos = pair.geometry.attributes.position;
  pos.setXYZ(2873, .66017, .9414, 1.53322);
  pos.setXYZ(3909, -.66017, .9414, 1.53322);
  controls.geometry = pair.geometry;
  const root = new Group().add(pair, controls);
  const release = prepareTrialSurfaces("review-kawasaki-ninja-zx-6r", root);
  assert.equal(controls.material, original);
  assert.equal(controls.geometry.attributes.mirrorPane, undefined);
  const mask = pair.geometry.attributes.mirrorPane;
  assert.equal(mask.getX(2873), 1);
  assert.equal(mask.getX(3909), 1);
  assert.equal(mask.getX(0), 0);
  assert.doesNotMatch(shader(pair.material).fragmentShader, /reflectedRoof/);
  const leave = prepareGaragePointLights(root, "vehicle");
  assert.match(shader(pair.material).fragmentShader, /vMirrorPane > .99[^]*reflectedRoof/);
  leave();
  release();
  assert.equal(pair.material, original);
  assert.equal(pair.geometry, controls.geometry);
});

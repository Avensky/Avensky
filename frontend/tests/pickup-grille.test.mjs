import assert from "node:assert/strict";
import test from "node:test";
import { BoxGeometry, BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial, Texture } from "three";
import { normalizedWheels } from "../src/vehicles/tools/normalizedWheels.ts";
import { stagingTestVehicle } from "../src/vehicles/stagingTestVehicles.ts";
import { cleanPickupGrille, isPickupCenter } from "../src/vehicles/tools/pickupGrille.ts";

function draw(label, vertices, indices, ends, wide = false) {
  const geometry = new BufferGeometry();
  const p = new BufferAttribute(new Float32Array(vertices * 3), 3);
  if (ends) {
    p.setXYZ(0, ...ends[0]);
    p.setXYZ(vertices - 1, ...ends[1]);
  }
  geometry.setAttribute("position", p);
  geometry.setIndex(new BufferAttribute(wide ? new Uint32Array(indices) : new Uint16Array(indices), 1));
  return new Mesh(geometry, new MeshStandardMaterial({ name: label }));
}

function grille(wide = false) {
  const root = new Group();
  function add(name, mesh) {
    const mount = new Group();
    mount.name = name;
    root.add(mount.add(mesh));
    return mesh;
  }
  const relief = add("radiator_01", draw("Plastic_Black_R0.6_", 1414, 5412,
    [[2832, 2000, 8008], [3426, 1873, 8027]], wide));
  const chrome = add("radiator_02", draw("Metal_Chrome_R0.0_", 5312, 30600,
    [[2783, 1971, 8002], [3882, 1836, 8014]]));
  const panel = add("radiator_09", draw("Matte_DarkBlack", 258, 870));
  const trim = add("radiator_11", relief.clone());
  return { root, relief, chrome, panel, trim };
}

function center() {
  const wheel = new Group(), parts = new Group();
  wheel.name = "Wheel_Front_Right";
  const ring = draw("Red Detail", 414, 1104, [[3303, 2218, 8033], [3208, 2229, 8066]]);
  ring.material.map = new Texture();
  const index = ring.geometry.index;
  for (let i = 0; i < index.count; i++) index.setX(i, i < 852 ? i % 330 : 330 + (i - 852) % 84);
  const backing = draw("Coat_Black_R0.1_", 2363, 7278);
  wheel.add(parts.add(ring, backing));
  return { wheel, ring, backing };
}

test("both layers of grille lettering disappear together and the panel and shared trim stay visible", () => {
  for (const id of ["review-tacoma-single-cab", "review-tacoma-baja-sprint", "review-strand-rescue-08",
    "review-tacoma-trd-pro-2024", "review-tacoma-baja"]) {
    for (const wide of [false, true]) {
      const { root, chrome, relief, panel, trim } = grille(wide);
      const release = cleanPickupGrille(id, root);
      assert.equal(chrome.visible, false, id);
      assert.equal(relief.visible, false);
      assert.ok(trim.visible && trim.material.visible && panel.visible);
      assert.equal(trim.material, relief.material);
      assert.equal(cleanPickupGrille(id, root), undefined);
      release();
      release();
      assert.ok(chrome.visible && relief.visible && trim.visible && panel.visible);
    }
  }
});

test("a changed letter, unrelated truck or missing grille panel prevents both removals", () => {
  for (const change of [
    x => x.panel.removeFromParent(),
    x => { x.chrome.geometry.attributes.position.setX(5311, 3800); },
    x => { x.relief.material = [x.relief.material]; },
    x => { x.chrome.geometry.addGroup(0, 6); },
    x => { x.relief.material.emissiveMap = new Texture(); },
    x => { x.chrome.parent.name = "bumper_front_02"; },
  ]) {
    const x = grille();
    assert.equal(cleanPickupGrille("review-w09-wrecker", x.root), undefined);
    change(x);
    assert.equal(cleanPickupGrille("review-tacoma-single-cab", x.root), undefined);
    assert.ok(x.chrome.visible && x.relief.visible);
  }
});

test("Baja rolling and stowed centers retain all 84 ring triangles on the original black backing", () => {
  const { wheel, ring, backing } = center(), root = new Group();
  const source = ring.geometry, spare = wheel.clone(), unused = wheel.clone();
  spare.name = "Stowed_L_Wheel_Rear_Left";
  unused.name = "Wheel_Front_Right_Brake";
  const bed = new Group();
  bed.name = "SPARE_L";
  root.add(wheel, bed.add(spare), unused);
  const undo = cleanPickupGrille("review-tacoma-baja-sprint", root);
  const copy = ring.geometry;
  assert.notEqual(copy, source);
  assert.equal(copy, spare.children[0].children[0].geometry);
  assert.equal(unused.children[0].children[0].geometry, source);
  assert.ok(ring.visible && ring.material.map && backing.visible);
  assert.deepEqual(copy.drawRange, { start: 852, count: 252 });
  assert.deepEqual(source.drawRange, { start: 0, count: Infinity });
  assert.deepEqual(copy.index.array.slice(852), source.index.array.slice(852));
  let disposed = 0;
  copy.addEventListener("dispose", () => disposed++);
  for (const item of [source, ring.material, ring.material.map, backing.geometry])
    item.addEventListener("dispose", () => assert.fail());
  assert.equal(cleanPickupGrille("review-tacoma-baja-sprint", root), undefined);
  undo();
  undo();
  assert.equal(disposed, 1);
  assert.equal(ring.geometry, source);
  assert.equal(spare.children[0].children[0].geometry, source);
});

test("No. 27 keeps both stowed wheel rings attached to the bed", () => {
  const sprung = new Group(), spares = [];
  sprung.name = "TT27_Sprung";
  for (const side of ["L", "R"]) {
    const { wheel, ring } = center(), mount = new Group();
    mount.name = "SPARE_" + side;
    wheel.name = "Stowed_" + side + "_Wheel_Rear_Left";
    ring.parent.name = "Stowed_" + side + "_147";
    sprung.add(mount.add(wheel));
    spares.push({ ring, source: ring.geometry, wheel, mount });
  }
  const release = cleanPickupGrille("review-tacoma-baja", sprung);
  for (const { ring, wheel, mount } of spares) {
    assert.equal(wheel.parent, mount);
    assert.deepEqual(ring.geometry.drawRange, { start: 852, count: 252 });
  }
  release();
  for (const { ring, source } of spares) assert.equal(ring.geometry, source);
});

test("2024 TRD Pro centers follow the hub to the anonymous steering group before cleanup", () => {
  const { wheel, ring, backing } = center(), steering = new Group(), root = new Group();
  const vehicle = stagingTestVehicle("review-tacoma-trd-pro-2024"), radius = vehicle.wheelRadius;
  const tire = new Mesh(new BoxGeometry(.28, 2 * radius, 2 * radius), new MeshStandardMaterial());
  wheel.position.set(-vehicle.frontTrack / 2, radius, vehicle.frontAxle);
  root.add(wheel.add(tire));
  ring.parent.name = "AL_UNCLASSIFIED_00151";
  const original = ring.geometry, p = original.attributes.position;
  for (let i = 1; i < 413; i++) p.setXYZ(i, 3331, 2221, 8002);
  p.setXYZ(330, 3192, 2213, 7865);
  p.setXYZ(331, 3471, 2229, 8139);
  const scale = .000312305085;
  ring.scale.setScalar(scale);
  ring.rotation.z = -Math.PI / 2;
  ring.position.set(-2221 * scale, 3331 * scale, -8002 * scale);
  backing.geometry.attributes.position.setXYZ(0, 0, -.25, -.25).setXYZ(1, 0, .25, .25);
  root.updateMatrixWorld(true);
  assert.ok(isPickupCenter(ring));
  const [hub] = normalizedWheels(root, vehicle, steering);
  assert.equal(ring.parent, hub.spin);
  assert.equal(backing.parent, hub.spin);
  assert.ok(isPickupCenter(ring));
  const restore = cleanPickupGrille(vehicle.id, steering);
  assert.deepEqual(ring.geometry.drawRange, {start: 852, count: 252});
  assert.equal(ring.parent, hub.spin);
  restore();
  assert.equal(ring.geometry, original);
});

test("centers with a missing cap, changed topology or mixed letter and trim vertices stay intact", () => {
  for (const change of [
    x => x.backing.removeFromParent(),
    x => x.ring.geometry.index.setX(852, 329),
    x => x.ring.geometry.index.setX(851, 330),
    x => x.ring.geometry.attributes.position.setY(413, 2110),
    x => x.ring.geometry.setDrawRange(0, 12),
  ]) {
    const x = center(), source = x.ring.geometry;
    change(x);
    assert.equal(cleanPickupGrille("review-tacoma-trd-pro-2024", x.wheel), undefined);
    assert.equal(x.ring.geometry, source);
  }
});

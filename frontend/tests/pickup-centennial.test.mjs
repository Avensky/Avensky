import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { Box3, BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Texture, Vector3 } from "three";
import { crewFits } from "../src/vehicles/cosmetics/crewPatrolFit.ts";
import { hidePickupProps, togglePickupProp } from "../src/vehicles/cosmetics/pickupEquipment.ts";
import { centennialPatrolId as id } from "../src/vehicles/cosmetics/pickupPatrol.ts";
import { stagingTestVehicle } from "../src/vehicles/stagingTestVehicles.ts";
import { mountPickupPatrol } from "../src/vehicles/tools/borderPatrol.ts";
import { equipmentBounds } from "../src/vehicles/tools/cargoEquipment.ts";
import { bindCentennialAxle, bindCentennialRoof } from "../src/vehicles/tools/centennial.ts";
import { normalizedWheels } from "../src/vehicles/tools/normalizedWheels.ts";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";
import { workHubHeight } from "../src/vehicles/tools/workTruckHubs.ts";

const fit = crewFits.get(id), vehicle = stagingTestVehicle(id);

function add(parent, name, vertices, indices = 0, material = "") {
  const node = vertices ? new Mesh(new BufferGeometry(), new MeshStandardMaterial({ name: material })) : new Group();
  if (vertices) node.geometry.setAttribute("position", new Float32BufferAttribute(vertices * 3, 3));
  if (indices) node.geometry.setIndex(Array.from({ length: indices }, (_, i) => i % vertices));
  node.name = name;
  parent.add(node);
  return node;
}

function chassis() {
  const root = new Group(), shell = add(root, fit.shell);
  const axle = add(shell, "CEN_Axle", 144, 582);
  const links = add(shell, "CEN_Suspension", 630);
  const geometry = links.geometry, pos = geometry.attributes.position;
  const normal = new Float32BufferAttribute(630 * 3, 3);
  const hubs = [], corners = [], faces = [];
  let start = 0;
  for (const [i, count] of [190, 190, 122, 128].entries()) {
    const steers = i < 2, sign = i % 2 ? -1 : 1;
    const pivot = new Group(), center = [sign * .95375, .475, steers ? 1.81 : -1.81];
    pivot.position.fromArray(center);
    hubs.push({ pivot, definition: { steers, center } });
    corners.push(start);
    for (let j = 0; j < count; j++) {
      const x = steers && j === 15 ? .18 : .45 + j % 3 * .01;
      pos.setXYZ(start + j, sign * x, j < 14 ? 1.25 : .5 + (j % 5) * .01, center[2] + (j % 7) * .01);
      normal.setXYZ(start + j, 0, 1, 0);
    }
    for (let j = 0; j < count + 8; j++) faces.push(start+j%count, start+(j+1)%count, start+(j+2)%count);
    start += count;
  }
  geometry.setAttribute("normal", normal);
  geometry.setIndex(faces);
  return { root, axle, links, geometry, hubs, corners };
}

test("Centennial moves the front corners independently and rolls the tube and differential together", () => {
  const { root, links, axle, geometry, hubs, corners } = chassis();
  const stock = root.clone(), rest = geometry.attributes.position;
  const rig = bindCentennialAxle(root, [...hubs].reverse());
  assert.ok(rig);
  assert.equal(bindCentennialAxle(root, hubs), undefined);
  const p = links.geometry.attributes.position;
  assert.notEqual(p.array, rest.array);
  const set = (i, travel) => {
    const { pivot } = hubs[i];
    pivot.position.y = workHubHeight(.475, .475 - vehicle.originY + travel, vehicle.originY, .475, id);
    rig.sample(pivot);
  };
  set(0, .08);
  rig.update();
  assert.ok(Math.abs(p.getY(14) - rest.getY(14) - .08) < 1e-6);
  assert.equal(p.getY(15), rest.getY(15));
  assert.equal(p.getY(corners[1]+14), rest.getY(corners[1]+14));
  assert.equal(axle.position.y, 0);
  set(2, .21);
  set(3, -.21);
  rig.update();
  assert.ok(Math.abs(axle.rotation.z - Math.atan2(.25, 1.9075)) < 1e-6);
  axle.updateMatrix();
  for (const start of corners) {
    for (let j = start; j < start+14; j++) {
      assert.equal(p.getY(j), rest.getY(j));
      assert.equal(p.getX(j), rest.getX(j));
    }
    if (start >= corners[2]) {
      const v = new Vector3().fromBufferAttribute(rest, start+14).applyMatrix4(axle.matrix);
      assert.ok(v.distanceTo(new Vector3().fromBufferAttribute(p, start+14)) < 1e-6);
    }
  }
  set(2, .06);
  set(3, .06);
  rig.update();
  assert.ok(Math.abs(axle.rotation.z) < 1e-8);
  assert.ok(Math.abs(axle.position.y - .06) < 1e-6);
  const version = p.version;
  hubs[0].pivot.position.y = NaN;
  hubs.forEach(({ pivot }) => rig.sample(pivot));
  rig.update();
  assert.equal(p.version, version);
  assert.equal(stock.getObjectByName(links.name).geometry, geometry);
  assert.equal(Math.abs(stock.getObjectByName(axle.name).rotation.z), 0);
  for (let i = 0; i <= 100; i++) {
    set(0, 0);
    set(2, i === 100 ? 0 : i%2 ? .125 : -.125);
    set(3, 0);
    rig.update();
  }
  assert.deepEqual(p.array, rest.array);
  assert.deepEqual(links.geometry.attributes.normal.array, geometry.attributes.normal.array);
  set(3, .09);
  rig.update();
  let released = 0;
  links.geometry.addEventListener("dispose", () => released++);
  rig.dispose();
  rig.dispose();
  assert.equal(released, 1);
  assert.equal(links.geometry, geometry);
  assert.ok(Math.abs(axle.rotation.z) < 1e-8);
  assert.equal(axle.position.length(), 0);
});

test("Centennial rejects incomplete axles and cross-axle faces without touching the source", () => {
  const { root, hubs, links, geometry } = chassis();
  assert.equal(bindCentennialAxle(root, hubs.slice(1)), undefined);
  assert.equal(bindCentennialAxle(root, [hubs[0], hubs[0], hubs[2], hubs[3]]), undefined);
  geometry.index.setX(0, 500);
  assert.equal(bindCentennialAxle(root, hubs), undefined);
  assert.equal(links.geometry, geometry);
});

function truck() {
  const root = new Group(), shell = add(root, fit.shell);
  for (const [name, [count]] of Object.entries(fit.panels)) add(shell, name, count, 0, fit.paint);
  const rack = add(shell, fit.rack.group), winch = add(shell, fit.bumper.group);
  add(winch, fit.bumper.mesh, fit.bumper.vertices);
  const basket = add(rack, fit.rack.mesh, fit.rack.vertices);
  const tire = add(rack, "CEN_StowedSpare", 608, 3594);
  const lens = add(rack, "CEN_RoofLights", 96, 264, "Roof spots");
  lens.material.emissiveMap = new Texture();
  const p = basket.geometry.attributes.position;
  for (let i = 0; i < 639; i++) p.setXYZ(i, .2 * Math.cos(i), 2.55, -1.69 + .2 * Math.sin(i));
  // Interleave wheel and basket faces. They are not contiguous in the installed part.
  const indices = [];
  for (let i = 0; i < 3379; i++) {
    const j = 639 + i%2384;
    indices.push(j, j+1, j+2);
    if (i < 790) indices.push(i%637, i%637+1, i%637+2);
  }
  basket.geometry.setIndex(indices);
  return { root, rack, basket, tire, lens };
}

test("Centennial removes the rubber, rim and fasteners together and keeps the rack on one copy", () => {
  const { root, rack, basket, tire } = truck();
  const parked = root.clone(), source = basket.geometry;
  const restore = hidePickupProps(root, id, ["spare", "winch"]);
  assert.ok(rack.visible && !tire.visible && !root.getObjectByName(fit.bumper.group).visible);
  assert.equal(basket.geometry.index.count, 10137);
  assert.ok(basket.geometry.index.array.every(i => i >= 639));
  assert.equal(parked.getObjectByName(basket.name).geometry, source);
  assert.ok(parked.getObjectByName(tire.name).visible);
  let released = 0;
  basket.geometry.addEventListener("dispose", () => released++);
  restore();
  restore();
  assert.equal(released, 1);
  assert.equal(basket.geometry, source);
  assert.ok(tire.visible && root.getObjectByName(fit.bumper.group).visible);
  assert.deepEqual(togglePickupProp(["spare", "rack", "steps"], "spare"), ["steps"]);
  source.index.setX(0, 3);
  const undo = hidePickupProps(root, id, ["spare"]);
  assert.equal(basket.geometry, source);
  assert.ok(tire.visible);
  undo();
});

test("Centennial high beams follow rack visibility independently of the spare and Summit 18 bar", () => {
  const { root, rack, lens, basket } = truck();
  const original = lens.material, restore = prepareTrialSurfaces(id, root);
  const lights = bindCentennialRoof(root);
  assert.ok(lights);
  const stock = new Box3(new Vector3(-1.193, 0, -2.992), new Vector3(1.193, 2.639, 2.992));
  const frame = equipmentBounds(stock, id);
  assert.ok(frame.max.z > stock.max.z);
  assert.ok(equipmentBounds(frame, id).equals(frame));
  assert.equal(stock.max.z, 2.992);
  for (let mask = 0; mask < 8; mask++) {
    const removed = ["rack", "spare", "winch"].filter((_, i) => mask & (1<<i));
    const show = hidePickupProps(root, id, removed);
    const kit = mountPickupPatrol(root, id, { guard: true, lightbar: true, graphics: false });
    assert.ok(kit);
    assert.ok(frame.containsBox(new Box3().setFromObject(root.getObjectByName("Border Patrol"), true)));
    lights.update(4);
    kit.update(0, true, false);
    assert.equal(lens.material.emissiveIntensity, 0);
    lights.update(8);
    assert.equal(lens.material.emissiveIntensity > 0, rack.visible);
    assert.equal(original.emissiveIntensity, 1);
    kit.dispose();
    show();
  }
  basket.position.x = .02;
  lights.update(8);
  assert.equal(lens.material.emissiveIntensity, 0);
  basket.position.x = 0;
  lights.update(8);
  lights.dispose();
  assert.equal(lens.material.emissiveIntensity, 0);
  restore();
  assert.equal(lens.material, original);
});

test("Centennial installed truck accepts measured hubs and complete spare removal", { skip: !process.env.AVENSKY_CENTENNIAL_GLB }, async () => {
  const { loadVehicleGeometry } = await import("../scripts/load-vehicle-geometry.mjs");
  const { scene } = await loadVehicleGeometry(await readFile(process.env.AVENSKY_CENTENNIAL_GLB));
  const steering = new Group();
  const rig = bindCentennialAxle(scene, normalizedWheels(scene, vehicle, steering));
  assert.ok(rig);
  const restore = prepareTrialSurfaces(id, scene, steering);
  const roof = bindCentennialRoof(scene);
  const show = hidePickupProps(scene, id, ["spare"]);
  assert.equal(scene.getObjectByName(fit.rack.mesh).geometry.index.count, 10137);
  roof.update(8);
  assert.ok(scene.getObjectByName("CEN_RoofLights").material.emissiveIntensity > 0);
  show();
  roof.dispose();
  restore();
  rig.dispose();
});

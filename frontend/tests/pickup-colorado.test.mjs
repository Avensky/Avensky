import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { Box3, BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Texture, Vector3 } from "three";
import { crewFits } from "../src/vehicles/cosmetics/crewPatrolFit.ts";
import { hidePickupProps } from "../src/vehicles/cosmetics/pickupEquipment.ts";
import { coloradoPatrolId as id } from "../src/vehicles/cosmetics/pickupPatrol.ts";
import { stagingTestVehicle } from "../src/vehicles/stagingTestVehicles.ts";
import { mountPickupPatrol } from "../src/vehicles/tools/borderPatrol.ts";
import { equipmentBounds } from "../src/vehicles/tools/cargoEquipment.ts";
import { bindColoradoSpots, bindColoradoSuspension } from "../src/vehicles/tools/coloradoZ71.ts";
import { normalizedWheels } from "../src/vehicles/tools/normalizedWheels.ts";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";
import { workHubHeight } from "../src/vehicles/tools/workTruckHubs.ts";

const fit = crewFits.get(id), vehicle = stagingTestVehicle(id);
function truck() {
  const root = new Group(), shell = new Group();
  shell.name = fit.shell;
  root.add(shell);
  return { root, shell };
}

// Two synthetic six-sided tubes per corner, including rear end caps.
// Deliberately shuffle the sample order and avoid using the source wheel names.
function suspension() {
  const { root, shell } = truck();
  const points = [], normals = [], indices = [], hubs = [], owner = [];
  for (const side of [-1, 1]) for (const steers of [false, true]) {
    const center = [side * (steers ? .822 : .838), .449, steers ? 1.7745 : -1.7855];
    const pivot = new Group();
    pivot.position.fromArray(center);
    const hub = { pivot, definition: { center, steers } };
    hubs.push(hub);
    for (const offset of [-.05, .05]) {
      const start = owner.length;
      for (const lower of [false, true]) for (let j = 0; j <= 6; j++) {
        const a = j * Math.PI / 3;
        const z = steers ? (lower ? 1.75 : 1.705) : -1.794;
        points.push(side * (steers ? .4 : .546) + .02 * Math.cos(a),
          lower ? .594 : steers ? 1.134 : 1.113, z + offset + .02 * Math.sin(a));
        normals.push(Math.cos(a), steers ? .08 * Math.sin(a) : 0, Math.sin(a));
        owner.push({ hub, lower });
        if (!lower && j < 6) {
          const i = start + j;
          indices.push(i, i+1, i+7, i+1, i+8, i+7);
        }
      }
      if (!steers) {
        const cap = owner.length;
        for (let j = 0; j < 6; j++) {
          const i = (start + 7 + j) * 3;
          points.push(...points.slice(i, i+3));
          normals.push(0, -1, 0);
          owner.push({ hub, lower: true });
          if (j >= 2) indices.push(cap, cap+j-1, cap+j);
        }
      }
    }
  }
  const source = new BufferGeometry();
  source.setAttribute("position", new Float32BufferAttribute(points, 3));
  source.setAttribute("normal", new Float32BufferAttribute(normals, 3));
  source.setIndex(indices);
  const links = new Mesh(source, new MeshStandardMaterial({ name: "Z71_Equipment" }));
  links.name = "Colorado_Suspension";
  shell.add(links);
  return { root, links, source, hubs, owner };
}

test("Colorado Z71 links follow just their own hub and return exactly to rest", () => {
  const { root, links, source, hubs, owner } = suspension();
  const parked = root.clone();
  const rig = bindColoradoSuspension(root, [...hubs].reverse());
  assert.ok(rig);
  assert.equal(bindColoradoSuspension(root, hubs), undefined);
  const { position, normal } = links.geometry.attributes;
  const original = source.attributes.position;
  assert.notEqual(position.array, original.array);
  assert.equal(parked.getObjectByName(links.name).geometry, source);
  for (const [i, hub] of hubs.entries()) {
    const travel = [-.25, .25, .036, -.082][i];
    hub.pivot.position.y = workHubHeight(.449, travel + .449 - vehicle.originY, vehicle.originY, .449, id);
    hub.pivot.rotation.y = hub.definition.steers ? .48 : 0;
    rig.sample(hub.pivot);
    rig.update();
    owner.forEach(({ hub, lower }, j) => {
      const dy = lower ? hub.pivot.position.y - .449 : 0;
      assert.ok(Math.abs(position.getY(j) - original.getY(j) - dy) < 1e-6);
      assert.equal(position.getX(j), original.getX(j));
      assert.equal(position.getZ(j), original.getZ(j));
      assert.ok(links.geometry.boundingBox.containsPoint(new Vector3().fromBufferAttribute(position, j)));
    });
  }
  assert.notDeepEqual(normal.array, source.attributes.normal.array);
  const version = position.version;
  hubs.forEach(({ pivot }) => rig.sample(pivot));
  hubs[0].pivot.position.y = NaN;
  rig.sample(hubs[0].pivot);
  rig.update();
  assert.equal(position.version, version);
  for (let i = 0; i <= 1000; i++) {
    for (const { pivot } of hubs) {
      pivot.position.y = .449 + (i === 1000 ? 0 : i % 2 ? .125 : -.125);
      rig.sample(pivot);
    }
    rig.update();
  }
  assert.deepEqual(position.array, original.array);
  assert.deepEqual(normal.array, source.attributes.normal.array);
  let disposed = 0;
  links.geometry.addEventListener("dispose", () => disposed++);
  rig.dispose();
  assert.equal(disposed, 1);
  assert.equal(links.geometry, source);
});

test("Colorado Z71 rejects missing or duplicate hubs and triangles across different links", () => {
  const { root, hubs, links, source } = suspension();
  assert.equal(bindColoradoSuspension(root, hubs.slice(1)), undefined);
  assert.equal(bindColoradoSuspension(root, [...hubs.slice(1), hubs[1]]), undefined);
  source.index.setX(0, 21);
  assert.equal(bindColoradoSuspension(root, hubs), undefined);
  assert.equal(links.geometry, source);
});

function equipment() {
  const { root, shell } = truck();
  function add(parent, name, vertices, material) {
    const geometry = new BufferGeometry().setAttribute("position", new Float32BufferAttribute(3 * vertices, 3));
    const mesh = new Mesh(geometry, new MeshStandardMaterial({ name: material }));
    mesh.name = name;
    parent.add(mesh);
    return mesh;
  }
  for (const [name, [count]] of Object.entries(fit.panels)) add(shell, name, count, fit.paint);
  const lenses = [];
  for (const [socket, material, n] of [[fit.rack, "Auxiliary_roofSpots", 6], [fit.bumper, "Auxiliary_brushSpots", 4]]) {
    const mount = new Group();
    mount.name = socket.group;
    mount.position.set(0, socket.y, socket.z);
    shell.add(mount);
    add(mount, socket.mesh, socket.vertices, "Z71_Equipment");
    const lens = add(mount, socket.mesh + "_Optics", 17 * n, material);
    lens.geometry.setIndex(new Array(48 * n).fill(0));
    lens.material.emissiveMap = new Texture();
    lenses.push(lens);
  }
  return { root, lenses };
}

test("Colorado Z71 high beams respect the two independent mounts and a parked copy", () => {
  const { root, lenses } = equipment();
  const parked = root.clone(), original = lenses.map(l => l.material);
  const restore = prepareTrialSurfaces(id, root);
  const hide = hidePickupProps(root, id, ["spots"]);
  const lights = bindColoradoSpots(root);
  const state = () => lenses.map(l => l.material.emissiveIntensity > 0);
  lights.update(4);
  assert.deepEqual(state(), [false, false]);
  lights.update(8);
  assert.deepEqual(state(), [false, true]);
  hide();
  lights.update(8);
  assert.deepEqual(state(), [true, true]);
  lenses.forEach((lens, i) => {
    assert.equal(parked.getObjectByName(lens.name).material, original[i]);
    assert.equal(original[i].emissiveIntensity, 1);
    assert.equal(lens.material.emissiveMap, original[i].emissiveMap);
  });
  const guard = root.getObjectByName(fit.bumper.mesh);
  guard.position.z = .02;
  lights.update(8);
  assert.deepEqual(state(), [true, false]);
  guard.position.z = 0;
  lenses[0].removeFromParent();
  lights.update(8);
  assert.deepEqual(state(), [false, true]);
  lights.update(0);
  assert.deepEqual(state(), [false, false]);
  lights.update(8);
  lights.dispose();
  assert.deepEqual(state(), [false, false]);
  restore();
  assert.equal(lenses[1].material, original[1]);
});

test("Colorado Z71 preview includes Canyon 71 hardware on the rack and on the cab", () => {
  const { root } = equipment();
  const stock = new Box3(new Vector3(-1.072, 0, -2.983), new Vector3(1.072, 2.193, 2.983));
  const snapshot = stock.clone(), frame = equipmentBounds(stock, id);
  for (const removed of [[], ["spots"]]) {
    const show = hidePickupProps(root, id, removed);
    const kit = mountPickupPatrol(root, id, { guard: true, lightbar: true, graphics: false });
    assert.ok(kit);
    const gear = new Box3().setFromObject(root.getObjectByName("Border Patrol"), true);
    assert.ok(gear.max.z > stock.max.z);
    assert.ok(frame.containsBox(gear));
    kit.dispose();
    show();
  }
  assert.ok(stock.equals(snapshot));
  assert.ok(equipmentBounds(frame, id).equals(frame));
  assert.ok(equipmentBounds(stock, "other").equals(snapshot));
});

test("Colorado Z71 installed geometry accepts the links and both banks", { skip: !process.env.AVENSKY_COLORADO_GLB }, async () => {
  const { loadVehicleGeometry } = await import("../scripts/load-vehicle-geometry.mjs");
  const { scene } = await loadVehicleGeometry(await readFile(process.env.AVENSKY_COLORADO_GLB));
  const steering = new Group();
  const hubs = normalizedWheels(scene, vehicle, steering);
  const rig = bindColoradoSuspension(scene, hubs);
  assert.ok(rig);
  const restore = prepareTrialSurfaces(id, scene, steering);
  const lights = bindColoradoSpots(scene);
  lights.update(8);
  for (const socket of [fit.rack, fit.bumper]) {
    assert.ok(scene.getObjectByName(socket.mesh + "_Optics").material.emissiveIntensity > 0);
  }
  lights.dispose();
  restore();
  rig.dispose();
});

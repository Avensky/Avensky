import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Texture } from "three";
import { VehicleFlags } from "../src/store/input/protocol/inputMasks.ts";
import { gtrLivery } from "../src/vehicles/tools/gtrPatrol.ts";
import { splitRoadWheels } from "../src/vehicles/tools/packedRoadWheels.ts";
import { prepareReviewLampDraw } from "../src/vehicles/tools/reviewLampDraw.ts";
import { SERVICE_BRAKE_LAMP } from "../src/vehicles/tools/roadLensData.ts";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";

const id = "stage-nissan-gt-r-black-edition";

function part(name, slot, count, indices) {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(new Float32Array(count * 3), 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(new Float32Array(count * 2), 2));
  geometry.setIndex(Array(indices).fill(0));
  const mesh = new Mesh(geometry, new MeshStandardMaterial({ name: slot, map: new Texture(), normalMap: new Texture() }));
  mesh.name = name;
  return mesh;
}

function verifyRubber(mesh, original) {
  assert.notEqual(mesh.material, original);
  assert.equal(mesh.material.color.getHex(), 0x1d2023);
  assert.equal(mesh.material.roughness, .88);
  assert.equal(mesh.material.metalness, 0);
  assert.ok(!mesh.material.transparent && mesh.material.depthWrite);
  assert.equal(mesh.material.normalMap, original.normalMap);
  assert.equal(mesh.material.map, original.map);
}

test("GT-R tread retains relief on the packed draw and split hubs only", () => {
  for (const count of [14400, 3600, 3597]) {
    const tire = part("Ultimatelod8", "tire", 3360, count);
    const original = tire.material;
    const restore = prepareTrialSurfaces(id, tire);
    if (count === 3597) assert.equal(tire.material, original);
    else verifyRubber(tire, original);
    restore();
    assert.equal(tire.material, original);
    assert.equal(original.color.getHex(), 0xffffff);
  }
});

test("Bay Patrol art uses the measured shell only and shares pixels across instances", t => {
  const text = [];
  const ctx = new Proxy({
    measureText: () => ({ width: 100 }), fillText: s => text.push(s),
  }, { get: (target, key) => target[key] ?? (() => {}) });
  globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
  t.after(() => { delete globalThis.document; });
  const shell = part("Ultimatelod14", "livery", 11199, 43014);
  const source = shell.material.map;
  source.flipY = false;
  const first = gtrLivery(shell, source), second = gtrLivery(shell, source);
  assert.notEqual(first, second);
  assert.equal(first.source, second.source);
  assert.equal(first.flipY, false);
  assert.equal(first.image.width, 2048);
  assert.equal(text.filter(s => s.replaceAll(" ", "") === "BAYPATROL").length, 2);
  assert.equal(text.filter(s => s === "935").length, 3);
  shell.geometry.deleteAttribute("uv");
  assert.equal(gtrLivery(shell, source), undefined);
  first.dispose();
  second.dispose();
});

// Exercise the private staging asset without redistributing the model.
if (process.env.AVENSKY_PATROL_GLB) test("installed GT-R has four rings, a brake-only strip and two projectors", async () => {
  const { loadVehicleGeometry } = await import("../scripts/load-vehicle-geometry.mjs");
  const { scene } = await loadVehicleGeometry(await readFile(process.env.AVENSKY_PATROL_GLB));
  const steering = new Group();
  const original = scene.getObjectByName("Ultimatelod8").material;
  const hubs = splitRoadWheels(scene, id, steering);
  assert.equal(hubs.length, 4);
  const restore = prepareTrialSurfaces(id, scene, steering);
  for (const hub of hubs) verifyRubber(hub.spin.getObjectByName("Ultimatelod8"), original);
  assert.equal(scene.getObjectByName("Ultimatelod6").material.emissiveIntensity, 0);
  const lights = prepareReviewLampDraw(id, scene);
  const { attributes: { lampState, lensRole, position }, index } = lights.mesh.geometry;
  const counts = { 1: 0, 4: 0, 5: 0 };
  const rings = new Map();
  for (const i of index.array) {
    const role = lensRole.getX(i), x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    counts[role]++;
    if (role === 4) {
      assert.ok(Math.abs(x) < .8 && z < -2);
      const outer = Math.abs(x) > .57;
      const radius = Math.hypot(Math.abs(x) - (outer ? .685 : .479), y - (outer ? .884 : .863));
      assert.ok(outer ? radius > .045 && radius < .098 : radius > .038 && radius < .077);
      const ring = Math.sign(x) * (outer ? 2 : 1);
      rings.set(ring, (rings.get(ring) ?? 0) + 1);
    }
    if (role === 5) assert.ok(y > 1.11 && Math.abs(x) < .188);
    if (role === 1) assert.ok(z > 1.91 && z < 1.931);
  }
  assert.deepEqual(counts, { 1: 464 * 3, 4: 768 * 3, 5: 52 * 3 });
  assert.deepEqual(rings, new Map([[-2, 648], [-1, 504], [1, 504], [2, 648]]));
  for (const [mask, cluster, night, stop] of [
    [VehicleFlags.HEADLIGHTS, 0, 1, 0], [0, SERVICE_BRAKE_LAMP, 0, 1],
    [0, 8 | SERVICE_BRAKE_LAMP, 2, 1], [0, 0, 0, 0],
  ]) {
    lights.update(mask, cluster);
    assert.deepEqual([lampState.getX(0), lampState.getY(0)], [night, stop]);
    assert.equal(lights.mesh.visible, Boolean(night || stop));
  }
  lights.dispose();
  restore();
  for (const hub of hubs) assert.equal(hub.spin.getObjectByName("Ultimatelod8").material, original);
});

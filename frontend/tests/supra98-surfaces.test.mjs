import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Texture } from "three";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { VehicleFlags } from "../src/store/input/protocol/inputMasks.ts";
import { SERVICE_BRAKE_LAMP } from "../src/vehicles/tools/roadLensData.ts";
import { prepareReviewLampDraw } from "../src/vehicles/tools/reviewLampDraw.ts";
import { fitSupra98Surfaces } from "../src/vehicles/tools/supra98Surfaces.ts";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";

const id = "stage-supra-1998";
function insert(name, vertices, indices, source) {
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(new Float32Array(vertices*3), 3));
  g.setAttribute("uv", new Float32BufferAttribute(new Float32Array(vertices*2), 2));
  g.setIndex(Array(indices).fill(0));
  const mesh = new Mesh(g, source);
  mesh.name = name;
  return mesh;
}
function uniforms(mesh) {
  const shader = { uniforms: {}, vertexShader: "#include <begin_vertex>", fragmentShader: "#include <lights_physical_fragment>" };
  mesh.material.onBeforeCompile(shader);
  return shader.uniforms;
}
function power(mesh) {
  return uniforms(mesh).a80Power.value;
}

test("A80 prismatic amber and red inserts are distinct and reversible even with a shared donor slot", () => {
  const source = new MeshStandardMaterial({ name: "Toyota_Supra_Light_2" });
  const signal = insert("bumper_f0001_2", 191, 330, source);
  const marker = insert("body002_2", 90, 162, source);
  const drift = insert("head_light001_1", 2171, 7470, source);
  const authored = source.clone();
  authored.map = new Texture();
  const tail = insert("tail_lights0001_2", 3214, 6366, authored);
  const root = new Group().add(signal, marker, drift, tail);
  const release = fitSupra98Surfaces(root);
  assert.notEqual(signal.material, marker.material);
  assert.equal(signal.material.map, marker.material.map);
  assert.ok(signal.material.map.isDataTexture);
  assert.ok(new Set(signal.material.map.image.data).size > 12);
  assert.equal(power(marker), power(signal));
  assert.equal(drift.material, source);
  assert.equal(tail.material, authored);
  assert.equal(source.map, null);
  release();
  assert.equal(signal.material, source);
  assert.equal(marker.material, source);
});

test("A80 soot, turned alloy and rubber preserve shared mirror glass and wheel geometry", () => {
  const source = new MeshStandardMaterial({ name: "mirror.001" });
  const mirror = insert("door_rf_ok001_2", 175, 522, source);
  const tip = insert("bumper_r0001_1", 824, 2514, source);
  const root = new Group().add(mirror, tip);
  const tire = insert("wheel004", 1200, 4824, new MeshStandardMaterial({name:"wheel.0"}));
  const rim = insert("wheel004_1", 4671, 12354, new MeshStandardMaterial({name:"wheel.1"}));
  const rolling = new Group().add(tire, rim);
  const original = [tire.material, rim.material, tire.geometry, rim.geometry];
  const release = fitSupra98Surfaces(root, rolling);
  assert.equal(mirror.material, source);
  assert.equal(tip.material.roughnessMap.name, "avensky-fleet-v1:brushed-alloy");
  assert.equal(tire.material.roughnessMap.name, "avensky-fleet-v1:rubber-micrograin");
  assert.equal(rim.material.roughnessMap, tip.material.roughnessMap);
  assert.equal(tire.material.metalness, 0);
  assert.ok(rim.material.metalness > .7);
  assert.equal(tire.geometry, original[2]);
  assert.equal(rim.geometry, original[3]);
  release();
  assert.equal(tip.material, source);
  assert.equal(tire.material, original[0]);
  assert.equal(rim.material, original[1]);
});

test("staged A80 lights the actual chambers in both mount orders and keeps power local to one car", async t => {
  const bytes = await readFile(new URL("../public/models/vehicles/land/sports-cars/supra-1998/model.glb", import.meta.url));
  if (bytes.toString("ascii",0,4) !== "glTF" && process.env.REQUIRE_GARAGE_GLB !== "1") return t.skip("Install A80");
  const { scene } = await loadVehicleGeometry(bytes);
  const car = scene.clone(true), preview = scene.clone(true);
  const draw = prepareReviewLampDraw(id, car);
  const release = prepareTrialSurfaces(id, car);
  const restore = prepareTrialSurfaces(id, preview);
  const parked = prepareReviewLampDraw(id, preview);
  const reverse = uniforms(car.getObjectByName("tail_lights0001_2")).a80Reverse;
  const previewReverse = uniforms(preview.getObjectByName("tail_lights0001_2")).a80Reverse;
  assert.equal(uniforms(car.getObjectByName("head_light001_1")).a80Reverse, undefined);
  const head = power(car.getObjectByName("head_light001_1"));
  const other = power(preview.getObjectByName("head_light001_1"));
  for (const part of ["bumper_f0001_2", "body002_2", "tail_lights0001_2", "boot_ok001_3"]) {
    const node = car.getObjectByName(part);
    assert.equal(power(node), head);
    assert.equal(node.geometry, scene.getObjectByName(part).geometry);
  }
  assert.equal(draw.mesh.geometry.drawRange.count, 0, "do not draw a second projector over the lens");
  assert.equal(parked.mesh.geometry.drawRange.count, 0);
  parked.update(VehicleFlags.HEADLIGHTS, 0);
  for (const [mask, cluster, time, expected] of [
    [VehicleFlags.BLINKER_LEFT, 0, .2, [0,0,2,0]],
    [VehicleFlags.BLINKER_LEFT, 0, .7, [0,0,1,0]],
    [VehicleFlags.HEADLIGHTS | VehicleFlags.BLINKER_RIGHT, SERVICE_BRAKE_LAMP, .3, [1,1,0,2]],
    [VehicleFlags.HAZARDS, 8, .2, [2,0,2,2]],
    [0, 0, .8, [0,0,0,0]],
  ]) {
    for (const reversing of [true, false, true]) {
      draw.update(mask, cluster, time, reversing);
      assert.equal(reverse.value, Number(reversing));
      assert.equal(previewReverse.value, 0);
      assert.deepEqual(head.toArray(), expected);
    }
    assert.deepEqual(other.toArray(), [1,0,0,0]);
  }
  release();
  assert.equal(draw.mesh.geometry.drawRange.count, Infinity);
  draw.dispose();
  assert.equal(reverse.value, 0);
  parked.dispose();
  assert.deepEqual(other.toArray(), [0,0,0,0]);
  restore();
  car.traverse(node => { if (node.isMesh) assert.equal(node.material, scene.getObjectByName(node.name).material); });
});

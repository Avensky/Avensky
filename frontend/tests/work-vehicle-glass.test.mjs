import assert from "node:assert/strict";
import test from "node:test";
import { BufferGeometry, Float32BufferAttribute, Mesh, MeshPhysicalMaterial, Texture } from "three";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";
import { DEFAULT_WINDOW_TONE, WINDOW_TONES } from "../src/game/preview/windowTones.ts";

for (const [id, name, vertices, indices] of [
  ["stage-van", "Van01", 149, 465],
  ["stage-medium-truck", "MediumTruck01", 115, 408],
]) {
  test(id + " separates cabin glass without tinting paint or changing shared materials", () => {
    const source = new MeshPhysicalMaterial({ name: name + "Glass", transparent: true, map: new Texture() });
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(new Float32Array(vertices * 3),3));
    g.setIndex(Array(indices).fill(0));
    const mesh = new Mesh(g, source);
    mesh.name = name + "_" + name + "Glass_0";
    const paint = new Mesh(g, source);
    paint.name = name + "_" + name + "_0";
    const done = prepareTrialSurfaces(id, mesh, paint);
    assert.equal(mesh.material.userData.cabinWindow, true);
    assert.equal(mesh.material.opacity, WINDOW_TONES[DEFAULT_WINDOW_TONE].opacity);
    assert.equal(mesh.material.metalness, 0);
    assert.equal(mesh.material.depthWrite, false);
    assert.equal(mesh.material.map, null);
    assert.equal(paint.material, source);
    assert.ok(source.map);
    done();
    assert.equal(mesh.material, source);
    g.setIndex([0,1,2]);
    const release = prepareTrialSurfaces(id, mesh);
    assert.equal(mesh.material, source);
    release();
  });
}

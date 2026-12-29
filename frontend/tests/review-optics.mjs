import { measureReviewLamps } from "../src/vehicles/tools/reviewLamps.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial } from "three";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";

function piece(name, material, vertices, indices) {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(vertices * 3), 3));
  geometry.setIndex(Array(indices).fill(0));
  return Object.assign(new Mesh(geometry, material), { name });
}

test("Wrangler lamp glass stays separate from window tint and restores the original slot", () => {
  const root = new Group(), glass = new MeshStandardMaterial({ name: "univ-glass" });
  const window = piece("windshield", glass, 390, 1356), light = piece("headlight", glass, 22, 60);
  const other = piece("unknown", glass, 22, 63);
  root.add(window, light, other);
  const restore = prepareTrialSurfaces("review-wrangler-adventure-rubicon", root);
  assert.ok(window.material.userData.cabinWindow);
  assert.equal(other.material, window.material);
  assert.ok(light.material.userData.opticalCover);
  assert.equal(light.material.userData.cabinWindow, undefined);
  assert.equal(light.material.opacity, .14);
  assert.equal(light.material.depthWrite, false);
  assert.equal(glass.opacity, 1);
  restore();
  for (const mesh of root.children) assert.equal(mesh.material, glass);
});

test("only measured WRX inserts lose baked emission, including across repeated use", () => {
  const root = new Group(), glow = new MeshStandardMaterial({ name: "Light Bulb", emissiveIntensity: 60 });
  const bulb = piece("projectors", glow, 140, 576), spare = piece("other", glow, 140, 579);
  const lights = new MeshStandardMaterial({ name: "Small Lights", emissive: 0xffffff, emissiveIntensity: 35 });
  const leds = piece("inner", lights, 580, 3360), other = piece("different", lights, 580, 3357);
  const side = piece("marker", new MeshStandardMaterial({ name: "Side Light", emissiveIntensity: 5 }), 576, 864);
  root.add(bulb, spare, leds, other, side);
  for (let i = 0; i < 2; i++) {
    const restore = prepareTrialSurfaces("review-wrx-sti-sti", root);
    assert.equal(bulb.material.emissiveIntensity, 0);
    assert.equal(spare.material.emissiveIntensity, 60);
    assert.equal(leds.material.emissiveIntensity, .35);
    assert.equal(leds.material.emissive.getHex(), 0xffffff);
    assert.equal(other.material.emissiveIntensity, 35);
    assert.equal(side.material.emissiveIntensity, 5);
    restore();
    assert.equal(leds.material, lights);
    assert.equal(lights.emissiveIntensity, 35);
    assert.equal(bulb.material, glow);
    assert.equal(glow.emissiveIntensity, 60);
  }
});

test("C8 mixed draws split windows from lights and reject a changed island", () => {
  const glass = new MeshStandardMaterial({ name: "Other Glasses than Windshield" });
  const back = piece("rear", glass, 2818, 10482), door = piece("door", glass, 220, 762);
  const a = back.geometry, b = door.geometry;
  a.index.array.fill(64, 186);
  b.attributes.position.setX(0, -.22);
  b.attributes.position.setX(1, .12);
  b.index.array.fill(1, 372);
  const root = new Group();
  root.add(back, door);
  const run = () => prepareTrialSurfaces("review-corvette-stingray-c8-2019", root);
  let restore = run();
  for (const node of [back, door]) {
    assert.ok(node.material[0].userData.cabinWindow);
    assert.ok(node.material[1].userData.opticalCover);
    assert.equal(node.material[1].userData.cabinWindow, undefined);
  }
  assert.deepEqual(back.geometry.groups.map(g => [g.start, g.count, g.materialIndex]), [[0, 186, 0], [186, 10296, 1]]);
  assert.deepEqual(door.geometry.groups.map(g => [g.start, g.count, g.materialIndex]), [[0, 372, 1], [372, 390, 0]]);
  restore();
  assert.equal(back.geometry, a);
  assert.equal(door.geometry, b);
  assert.equal(door.material, glass);
  a.index.setX(185, 64);
  b.index.setX(371, 1);
  restore = run();
  assert.equal(back.geometry, a);
  assert.equal(door.geometry, b);
  restore();
});

test("Trueno only lights the paired red regions of the rear atlas", () => {
  const light = piece("tail", new MeshStandardMaterial({ name: "AE86:MI_Light1" }), 726, 2820);
  const p = light.geometry.attributes.position, index = light.geometry.index;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, .41, .69, -2.05);
  for (const [offset, sign] of [[374, 1], [377, -1]]) {
    p.setXYZ(offset, sign * .722, .648, -2.100);
    p.setXYZ(offset + 1, sign * .48, .778, -1.959);
    p.setXYZ(offset + 2, sign * .5, .7, -2.04);
  }
  for (let i = 1308; i < 2532; i++) index.setX(i, 374 + (i - 1308) % 6);
  const run = () => measureReviewLamps("review-trueno-ae86-1985", light);
  const result = run();
  assert.equal(result.brakes, 408);
  assert.equal(result.headlights, 0);
  assert.equal(result.geometry.index.count, 1224);
  result.geometry.dispose();
  index.setX(2532, 375);
  assert.equal(run(), undefined);
});

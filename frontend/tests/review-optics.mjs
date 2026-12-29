import { measureReviewLamps } from "../src/vehicles/tools/reviewLamps.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { BufferAttribute, BufferGeometry, DoubleSide, FrontSide, Group, Mesh, MeshStandardMaterial, Texture } from "three";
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

for (const variant of ["1985", "pandem-v1"]) test(`Trueno ${variant} draws cabin cutouts before tint and a single glass layer`, () => {
  const root = new Group(), atlas = new Texture();
  const blend = name => new MeshStandardMaterial({ name: "AE86:MI_" + name, side: DoubleSide,
    transparent: true, depthWrite: false });
  const trim = blend("Cabin_Leather_B1"), dashboard = blend("Dashboard1"), surround = blend("Exhaust1");
  trim.map = atlas;
  const glass = blend("Glass1"), grille = blend("Grid_A1");
  glass.opacity = .24;
  const seat = piece("seat", trim, 6, 6), back = piece("rear", trim, 6, 6);
  const single = piece("other", glass, 499, 2415);
  const otherDoor = variant === "1985" ? piece("other", glass, 188, 348) : piece("other", glass, 270, 1044);
  const doors = variant === "1985" ? [[270, 1044], [270, 1044]] :
    [[188, 348], [178, 696], [192, 348], [178, 696]];
  const panes = [...doors, [153, 636], [242, 1164], [499, 2418], [336, 1386]]
    .map(([v, i]) => piece("window", glass, v, i));
  const dash = piece("dash", dashboard, 6, 6), frame = piece("door", surround, 6, 6);
  const grid = piece("grille", grille, 6, 6);
  root.add(single, ...panes, otherDoor, seat, back, dash, frame, grid);
  const original = root.children.map(m => m.material);
  for (let pass = 0; pass < 2; pass++) {
    const restore = prepareTrialSurfaces("review-trueno-ae86-" + variant, root);
    assert.equal(single.material.side, DoubleSide);
    assert.equal(otherDoor.material.side, DoubleSide);
    for (const pane of panes) {
      const m = pane.material;
      assert.equal(m, panes[0].material);
      assert.ok(m.userData.cabinWindow && m.transparent && m.depthTest && !m.depthWrite);
      assert.equal(m.side, FrontSide);
      assert.equal(m.opacity, .32);
    }
    for (const node of [seat, back, dash, frame]) {
      const m = node.material;
      assert.ok(!m.transparent && m.depthWrite && m.depthTest && !m.userData.cabinWindow);
      assert.equal(m.side, DoubleSide);
      assert.equal(m.alphaTest, m.map === atlas ? .5 : 0);
    }
    assert.equal(seat.material, back.material);
    assert.equal(seat.material.map, atlas);
    assert.equal(grid.material, grille);
    assert.ok(trim.transparent && !trim.depthWrite && !trim.alphaTest);
    let disposed = 0;
    for (const m of [panes[0].material, seat.material]) m.addEventListener("dispose", () => disposed++);
    restore();
    assert.equal(disposed, 2);
    root.children.forEach((m, i) => assert.equal(m.material, original[i]));
  }
  const restore = prepareTrialSurfaces("review-trueno-ae86-project-d", root);
  assert.equal(panes[0].material.side, DoubleSide);
  assert.equal(seat.material, trim);
  restore();
});

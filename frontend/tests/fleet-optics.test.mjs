import test from "node:test";
import assert from "node:assert/strict";
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshPhysicalMaterial, Texture } from "three";
import { prepareLampLenses } from "../src/vehicles/tools/lampLenses.ts";
import { lensProfiles, SERVICE_BRAKE_LAMP } from "../src/vehicles/tools/roadLensData.ts";
import { prepareRoadLampSurface } from "../src/vehicles/tools/roadLampSurface.ts";
import { prepareReviewLampDraw } from "../src/vehicles/tools/reviewLampDraw.ts";
import { VehicleFlags } from "../src/store/input/protocol/inputMasks.ts";
import { prepareGarageHeadlightGlass } from "../src/game/preview/garageHeadlightGlass.ts";
import { createVehicleMaterial } from "../src/vehicles/tools/vehicleMaterials.ts";
import { applyWindowTone } from "../src/game/preview/windowTones.ts";

for (const [id, profile] of Object.entries(lensProfiles)) {
  test(id + " has separate left/right head, tail, brake and front/rear signal surfaces", t => {
    const lamp = prepareRoadLampSurface(profile, 2);
    t.after(() => lamp.dispose());
    const { position, lensRole } = lamp.geometry.attributes;
    const sides = new Set(), idx = lamp.geometry.index.array;
    assert.equal(idx.length % 3, 0);
    assert.equal(position.count, lensRole.count);
    assert.equal(profile.mounts.length, 2);
    assert.ok(profile.mounts[0][0] * profile.mounts[1][0] < 0);
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i], role = lensRole.getX(a);
      assert.ok(a < position.count);
      assert.equal(lensRole.getX(idx[i+1]), role);
      assert.equal(lensRole.getX(idx[i+2]), role);
      const x = position.getX(a), z = position.getZ(a);
      if (role === 1 || role === 2) {
        assert.ok(z > 0);
        sides.add("head" + Math.sign(x));
      }
      if (role === 4) {
        assert.ok(z < 0);
        sides.add("tail" + Math.sign(x));
        if (id === "skyline34") assert.ok(Math.abs(x) > .35 && position.getY(a) > 0);
      }
      if ([6, 7, 8, 9].includes(role)) {
        assert.equal(Math.sign(x), role === 6 || role === 8 ? 1 : -1);
        sides.add((z > 0 ? "front" : "rear") + Math.sign(x));
      }
    }
    assert.equal(sides.size, 8);
    if (id === "ae86") {
      assert.ok(lensRole.array.includes(2));
      assert.equal(lamp.material.defines.AE86_OPTICS, 1);
    }
  });
}

function part(name, vertices, count, bounds = [-1, 1, 0, 1, -1, 1]) {
  const [left, right, bottom, top, back, front] = bounds;
  const points = new Float32Array(vertices * 3);
  for (let i = 0; i < vertices; i++) {
    const x = i % 6 < 3 ? left : right;
    points.set([i%3 === 1 ? x * .8 : x, i%3 === 2 ? top : bottom, i%3 === 2 ? back : front], i * 3);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(points, 3));
  geometry.setIndex(Array.from({length: count}, (_, i) => i % 6));
  return new Mesh(geometry, new MeshPhysicalMaterial({name, transparent: true, opacity: .22,
    transmission: 1, depthWrite: false, clearcoat: 1, roughness: 0}));
}

test("A90 lens and R34 reflector repairs retain texture maps, source materials and damage geometry", () => {
  for (const [id, name, vertices, indices, lens, cover] of [
    ["supra", "t:Toyota_GRSupraTNR6_2020LightG_Material1", 9267, 32544, "red_glass.001", [468,1878]],
    ["skyline34", "rNissan_SkylineGTRR34F2_1999LightA_Material1.001", 415, 1284, "red_glass", [596,2274]],
  ]) {
    const root = new Group(), bowl = part(name, vertices, indices), red = part(lens, ...cover);
    const untouched = part(name, vertices, indices - 3);
    root.add(bowl, red, untouched);
    const original = bowl.material, cached = red.material, prior = untouched.material, faces = bowl.geometry.index;
    const map = original.map = new Texture();
    const restore = prepareLampLenses(root, id);
    assert.equal(bowl.material.map, map);
    assert.equal(bowl.material.transparent, false);
    assert.equal(bowl.material.transmission, 0);
    assert.equal(bowl.material.depthWrite, true);
    assert.equal(bowl.material.clearcoatRoughness, .26);
    assert.equal(bowl.geometry.index, faces);
    assert.ok(red.material.transparent && red.material.opacity > .5 && !red.material.depthWrite);
    assert.equal(red.material.transmission, 0);
    assert.equal(untouched.material, prior);
    const prepared = red.material, release = prepareLampLenses(root, id);
    assert.equal(red.material, prepared);
    release();
    restore();
    assert.equal(bowl.material, original);
    assert.equal(red.material, cached);
    assert.equal(original.transmission, 1);
  }
});

test("AE86 fixed cups and both pop-ups gain opaque reflectors independent of the lens tint", () => {
  const root = new Group(), fixed = part("Reflector.002", 9000, 25764), popup = part("Reflector.002", 1190, 6684);
  const glass = part("LampCovers.002", 8493, 47040);
  glass.name = "LightLenses";
  root.add(fixed, popup, glass);
  const release = prepareLampLenses(root, "ae86");
  assert.ok(fixed.material.depthWrite && popup.material.depthWrite);
  assert.ok(popup.material.color.r > fixed.material.color.r);
  assert.ok(glass.material.transparent && !glass.material.depthWrite);
  release();
  assert.equal(popup.material.depthWrite, false);
});

test("on a shared window slot, diagnostics hide the front optic without hiding cabin glass", () => {
  for (const [id, name] of [
    ["supra", "t:Toyota_GRSupraTNR6_2020Window_Material1"],
    ["skyline34", "rNissan_SkylineGTRR34F2_1999Window_Material1"],
  ]) {
    const front = part(name, 6, 6);
    const glass = front.material = createVehicleMaterial(front.material, true, id);
    applyWindowTone([glass], "dark-smoke");
    const shader = { uniforms:{}, vertexShader:"#include <begin_vertex>", fragmentShader:"#include <lights_physical_fragment>" };
    glass.onBeforeCompile(shader);
    const controls = prepareGarageHeadlightGlass(front, lensProfiles[id].mounts);
    assert.equal(controls.count, 1);
    controls.apply("hidden");
    assert.equal(shader.uniforms.opticalStyle.value, 2);
    assert.ok(glass.visible);
    controls.apply("clear");
    assert.equal(shader.uniforms.opticalStyle.value, 1);
    assert.equal(glass.opacity, .68);
    controls.dispose();
    assert.equal(shader.uniforms.opticalStyle.value, 0);
  }
});

test("1998 Supra measures lamp covers independently of cabin glass and flashes the outside edge during braking", () => {
  const root = new Group();
  root.add(part("wigeon_glass", 282, 1446, [-.565, .579, .419, .534, 1.546, 1.788]),
    part("wigeon_glass", 348, 1722, [-.518, .532, .579, .665, -1.697, -1.592]),
    part("wigeon_glass", 426, 1167),
    part("frontstpd1j.0", 26, 78, [-.113, .127, .729, .745, -1.653, -1.639]));
  // The innermost part of the real rear cluster sits inside the generic 20 cm boundary.
  root.children[1].geometry.attributes.position.setX(1, -.13617);
  const draw = prepareReviewLampDraw("stage-supra-1998", root);
  assert.ok(draw);
  const { turnEdge, lampState, lensRole } = draw.mesh.geometry.attributes;
  assert.equal(turnEdge.count, lensRole.count);
  assert.equal(Math.max(...turnEdge.array), 1);
  assert.ok(turnEdge.array.every((x, i) => lensRole.getX(i) !== 5 || x === 0));
  for (const [mask, cluster, time, expected] of [
    [VehicleFlags.BLINKER_RIGHT, 0, .2, [0,0,0,2]],
    [VehicleFlags.BLINKER_RIGHT, 0, .6, [0,0,0,1]],
    [VehicleFlags.BLINKER_LEFT, SERVICE_BRAKE_LAMP, .3, [0,1,2,0]],
    [VehicleFlags.HAZARDS | VehicleFlags.HEADLIGHTS, SERVICE_BRAKE_LAMP, .4, [1,1,2,2]],
    [VehicleFlags.HAZARDS, 8, .7, [2,0,1,1]],
    [0, 0, 1, [0,0,0,0]],
  ]) {
    draw.update(mask, cluster, time);
    assert.deepEqual([...lampState.array], expected);
    assert.equal(draw.mesh.visible, expected[0] > 0 || expected[1] > 0 || expected.includes(2));
  }
  draw.dispose();
});

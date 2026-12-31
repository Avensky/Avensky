import test from "node:test";
import assert from "node:assert/strict";
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshPhysicalMaterial, ShaderLib, Texture, DoubleSide } from "three";
import { prepareLampLenses } from "../src/vehicles/tools/lampLenses.ts";
import { lensProfiles, SERVICE_BRAKE_LAMP } from "../src/vehicles/tools/roadLensData.ts";
import { prepareRoadLampSurface } from "../src/vehicles/tools/roadLampSurface.ts";
import { prepareReviewLampDraw } from "../src/vehicles/tools/reviewLampDraw.ts";
import { fitSupra98Surfaces } from "../src/vehicles/tools/supra98Surfaces.ts";
import { isReverseGear, useVehicleConfigStore, TelemetryFields } from "../src/store/session/vehicleConfigStore.ts";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";
import { prepareGaragePointLights } from "../src/game/preview/garagePointLights.ts";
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

function supraLampCovers() {
  const root = new Group();
  root.add(part("wigeon_glass", 282, 1446, [-.565, .579, .419, .534, 1.546, 1.788]),
    part("wigeon_glass", 348, 1722, [-.518, .532, .579, .665, -1.697, -1.592]),
    part("wigeon_glass", 426, 1167),
    part("frontstpd1j.0", 26, 78, [-.113, .127, .729, .745, -1.653, -1.639]));
  // The innermost part of the real rear cluster sits inside the generic 20 cm boundary.
  root.children[1].geometry.attributes.position.setX(1, -.13617);
  return root;
}

test("A80 reverse follows each driver's confirmed gear even when the other lights never change", t => {
  const config = useVehicleConfigStore.getState();
  t.after(config.reset);
  const root = supraLampCovers();
  const tail = part("Toyota_Supra_Light_2", 3214, 6366);
  tail.name = "tail_lights0001_2";
  tail.geometry.setAttribute("uv", new Float32BufferAttribute(new Float32Array(3214 * 2), 2));
  root.add(tail);
  const draw = prepareReviewLampDraw("stage-supra-1998", root);
  const restore = fitSupra98Surfaces(root);
  t.after(() => { draw.dispose(); restore(); });
  const shader = { ...ShaderLib.standard, uniforms: {} };
  tail.material.onBeforeCompile(shader);
  const { a80Reverse, a80Power } = shader.uniforms;
  const check = (player, pose, expected) => {
    draw.update(0, 0, .2, isReverseGear(player, pose));
    assert.equal(a80Reverse.value, expected);
    assert.deepEqual(a80Power.value.toArray(), [0,0,0,0]);
  };
  const reverse = { gear: -1 };
  check("driver", reverse, 0);
  config.receive("driver", { max_speed: 60, hud: { telemetry_mask: TelemetryFields.GEAR } });
  check("driver", reverse, 1);
  check("peer", reverse, 0);
  check("peer", { ...reverse, telemetry_mask: TelemetryFields.GEAR }, 1);
  for (const telemetry_mask of [0, TelemetryFields.RPM, -1, 2.5])
    check("driver", { ...reverse, telemetry_mask }, 0);
  for (const gear of [0, 1, undefined, -2]) {
    check("driver", reverse, 1);
    check("driver", { gear }, 0);
  }
  check("driver", reverse, 1);
  config.reset();
  check("driver", reverse, 0);
});

test("1998 Supra measures lamp covers independently of cabin glass and flashes the outside edge during braking", () => {
  const root = supraLampCovers();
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

for (const [id, front, back] of [
  ["review-civic-ek9-spoon", [
    ["reflector_main", 832, 4098, [-.640, .640, .513, .649, 1.774, 1.916]],
  ], [
    ["chrome_red_tails", 6368, 36096, [-.778, .778, .704, .810, -1.856, -1.707]],
  ]],
  ["review-camry-xv70-hybrid", [
    ["OP_Glass", 868, 3564, [-.770, .773, .684, .758, 1.995, 2.018]],
  ], [
    ["Light_Emiss", 156, 444, [-.821, .823, .799, .924, -2.366, -1.941]],
    ["Checker_Emiss", 249, 564, [-.723, .725, .816, .838, -2.360, -2.281]],
    ["Red_glass", 2012, 6942, [-.627, .629, .798, .932, -2.425, -2.328]],
  ]],
  ["review-wrx-sti-sti", [
    ["Light Bulb", 140, 576, [-.7533, .7603, .7279, .7822, 2.0404, 2.0438]],
  ], [
    ["Bright Lights.001", 812, 3072, [-.6712, .6813, .9614, 1.0973, -2.2257, -2.1454]],
  ]],
  ["review-model-3-standard-source", [
    ["AL_MATERIAL_00001", 170, 879, [-.676, -.497, .614, .683, 1.832, 1.917]],
    ["AL_MATERIAL_00001", 167, 858, [.497, .677, .614, .683, 1.832, 1.917]],
  ], [
    ["AL_MATERIAL_00001", 302, 1632, [-.740, .740, .869, .878, -2.284, -2.225]],
    ["AL_MATERIAL_00001", 413, 2436, [-.337, .337, 1.119, 1.131, -2.096, -2.019]],
  ]],
]) {
  test(id + " keeps the red chamber opaque under garage lighting and powers only the measured draw", () => {
    const root = new Group(), lenses = [...front, ...back].map(args => part(...args));
    // Left and right Model 3 projectors are individual, one-sided draws.
    front.forEach(([, , , [lo, hi]], i) => {
      if (lo * hi < 0) return;
      const p = lenses[i].geometry.attributes.position;
      for (let j = 1; j < p.count; j += 3) p.setX(j, (lo + hi) * .5);
    });
    const [slot, v, n] = back[0], other = part(slot, v, n - 3);
    root.add(...lenses, other);
    const originals = root.children.map(m => m.material);
    const restore = prepareTrialSurfaces(id, root);
    assert.ok(!other.material.userData.opticalInsert);
    assert.ok(lenses[0].material.userData.opticalCover || lenses[0].material.userData.opticalInsert);
    const release = prepareGaragePointLights(root, "vehicle");
    for (const { material } of lenses.slice(front.length)) {
      assert.ok(material.depthWrite && !material.transparent && material.side === DoubleSide);
      assert.ok(material.color.r > material.color.b && !material.emissiveIntensity);
      const shader = { ...ShaderLib.standard };
      material.onBeforeCompile(shader);
      assert.match(shader.fragmentShader, /fwidth\(wave\)/);
      assert.match(shader.fragmentShader, /vehicleNormal/);
      assert.match(shader.vertexShader, /avLensMM = position/);
    }
    const draw = prepareReviewLampDraw(id, root);
    assert.ok(draw && !draw.mesh.visible);
    assert.equal(draw.mesh.material.defines.MOLDED_LENSES, 1);
    if (id === "review-model-3-standard-source") assert.ok(draw.mesh.geometry.attributes.lensRole.array.includes(5));
    draw.update(VehicleFlags.HEADLIGHTS, 0);
    assert.deepEqual([...draw.mesh.geometry.attributes.lampState.array], [1, 0, 0, 0]);
    draw.update(VehicleFlags.BLINKER_RIGHT, SERVICE_BRAKE_LAMP, .2);
    assert.deepEqual([...draw.mesh.geometry.attributes.lampState.array], [0, 1, 0, 2]);
    draw.update(0, 0);
    assert.equal(draw.mesh.visible, false);
    draw.dispose();
    release();
    restore();
    root.children.forEach((m, i) => assert.equal(m.material, originals[i]));
  });
}

test("Marisma renders its outer shell last at either yaw without changing unrelated glass", () => {
  const root = new Group(), red = part("glass_taillight", 2538, 13728);
  const clear = part("glass_lights", 6066, 35520), other = part("glass_lights", 6066, 35517);
  const reverse = part("reverse_glass", 286, 1536);
  clear.renderOrder = 7;
  root.add(clear, red, reverse, other);
  const restore = prepareTrialSurfaces("review-civic-ek9-spoon", root);
  for (const yaw of [-1.5, 0, 1.5, Math.PI]) {
    root.rotation.y = yaw;
    root.updateMatrixWorld(true);
    assert.ok(red.renderOrder < clear.renderOrder && reverse.renderOrder < clear.renderOrder);
    assert.ok(clear.renderOrder < 2 && clear.material.opacity < red.material.opacity);
    assert.equal(other.renderOrder, 0);
    assert.ok(!other.material.userData.opticalCover);
  }
  restore();
  assert.equal(clear.renderOrder, 7);
});

test("Spec C lights the two low combination pods without lighting a shared reverse chamber", () => {
  const root = new Group();
  const add = (name, slot, v, n, x, y, z) => {
    const mesh = part(slot, v, n, [...x, ...y, ...z]);
    mesh.name = name;
    const p = mesh.geometry.attributes.position;
    for (let i = 1; i < p.count; i += 3) p.setX(i, (x[0] + x[1]) * .5);
    root.add(mesh);
    return mesh;
  };
  add("x0_light_glass_fl", "mat_9", 46, 192, [.410, .741], [.564, .746], [1.733, 2.051]);
  add("x0_light_glass_fr", "mat_9", 46, 192, [-.733, -.402], [.564, .746], [1.733, 2.051]);
  const left = add("x0_light_combi_pod_bl", "mat_3", 94, 276, [.622, .730], [.672, .791], [-2.037, -1.963]);
  add("x0_light_combi_pod_br", "mat_3", 94, 276, [-.722, -.614], [.672, .791], [-2.037, -1.963]);
  const reverse = add("x0_light_rev_pod_bl", "mat_3", 135, 366, [.497, .727], [.794, .879], [-2.069, -1.953]);
  const id = "review-wrx-sti-spec-c", restore = prepareTrialSurfaces(id, root);
  const draw = prepareReviewLampDraw(id, root);
  assert.ok(draw && left.material.color.r > left.material.color.b);
  assert.ok(reverse.material.color.b > reverse.material.color.r);
  assert.equal(draw.mesh.geometry.index.count, 2 * (192 + 276));
  draw.update(0, SERVICE_BRAKE_LAMP);
  assert.ok(draw.mesh.visible);
  draw.dispose();
  restore();
});

test("Marisma keeps the full-height chrome backing ruby except at the clear indicator and reverse band", () => {
  const root = new Group(), cup = part("chrome_tails_veryshinyuwu", 13780, 75324);
  const pane = part("glass_taillight", 2538, 13728), narrow = part("chrome_red_tails", 6368, 36096);
  const reverse = part("reverse_glass", 286, 1536), front = part("glass_lights", 3148, 18096);
  const bowl = part("chrome_lights", 4476, 25548), vray = part("vray_headlights", 4136, 22464);
  const near = part("chrome_tails_veryshinyuwu", 13780, 75321);
  root.add(cup, pane, narrow, reverse, front, bowl, vray, near);
  const originals = root.children.map(m => m.material);
  const restore = prepareTrialSurfaces("review-civic-ek9-spoon", root);
  const release = prepareGaragePointLights(root, "vehicle");
  assert.ok(cup.material.depthWrite && narrow.material.depthWrite);
  assert.ok(pane.material.opacity > .8 && pane.material.transparent && !pane.material.depthWrite);
  assert.notEqual(pane.material.customProgramCacheKey(), cup.material.customProgramCacheKey());
  for (const mesh of [cup, pane, narrow]) {
    const shader = { ...ShaderLib.standard };
    mesh.material.onBeforeCompile(shader);
    assert.match(shader.vertexShader, /marismaHeight = position.y/);
    assert.match(shader.fragmentShader, /599.-aa,599.\+aa/);
    assert.match(shader.fragmentShader, /663.-aa,663.\+aa/);
    assert.match(shader.fragmentShader, /min\(seam, rim/);
    assert.match(shader.fragmentShader, /vehicleNormal/);
    assert.equal(shader.fragmentShader.includes("mix(opacity, .065"), mesh === pane);
  }
  for (const { material } of [reverse, front, vray]) {
    assert.ok(material.transparent && material.opacity < .06);
    assert.equal(material.color.getHex(), 0xffffff);
  }
  assert.ok(bowl.material.metalness > .7 && bowl.material.depthWrite);
  assert.ok(!near.material.userData.opticalInsert);
  release();
  restore();
  root.children.forEach((m, i) => assert.equal(m.material, originals[i]));
});

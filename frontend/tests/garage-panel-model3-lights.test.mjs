import assert from "node:assert/strict";
import test from "node:test";
import { BufferGeometry, Float32BufferAttribute, Group, Matrix4, Mesh, MeshStandardMaterial } from "three";
import { VehicleFlags } from "../src/store/input/protocol/inputMasks.ts";
import { SERVICE_BRAKE_LAMP } from "../src/vehicles/tools/roadLensData.ts";
import { prepareReviewLampDraw } from "../src/vehicles/tools/reviewLampDraw.ts";
import { model3LampGroup } from "../src/vehicles/tools/model3Lamps.ts";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";

const model3RearLamps = (id, root, local) => model3LampGroup(id, root, local, "rear");
const standard = "review-model-3-standard-source", performance = "review-model-3-realistic-graphics";

// Synthetic mirrored triangles, including two chambers in one indexed draw.
function assembly(base) {
  const root = new Group();
  function part(number, fallback, slot, count, cells) {
    const geometry = new BufferGeometry(), positions = new Float32BufferAttribute(new Float32Array(count * 3), 3);
    const indices = [];
    for (const [n, side, x, y, z, u, v, w] of cells) {
      const a = indices.length ? indices.at(-1) + 1 : 0;
      positions.setXYZ(a, side * x, y, z);
      positions.setXYZ(a + 1, side * u, y, w);
      positions.setXYZ(a + 2, side * u, v, w);
      for (let i = 0; i < n; i++) indices.push(a, a+1, a+2);
    }
    geometry.setAttribute("position", positions);
    geometry.setIndex(indices);
    const name = base ? "AL_MATERIAL_00001" : slot;
    const mesh = new Mesh(geometry, new MeshStandardMaterial({name, emissive: 0xffffff}));
    mesh.name = base ? "AL_UNCLASSIFIED_" + String(fallback).padStart(5,"0") : "Object_" + number;
    root.add(mesh);
    return mesh;
  }
  const outer = part(72,42,"right_rear_light",1162,[1,-1].map(s => [1072,s,.624,.785,-2.308,.825,.936,-2.119]));
  for (const s of [1,-1]) part(s > 0 ? 273 : 270, s > 0 ? 115 : 114, s > 0 ? "left_rear_light" : "right_rear_light",
    327, [[592,s,.408,.839,-2.380,.631,.936,-2.266]]);
  const bar = part(276,116,"revlight_L",346,[1,-1].flatMap(s => [
    [116,s,.472,.869,-2.354,.527,.877,-2.333],
    [196,s,.524,.8685,-2.336,.619,.877,-2.292],
  ]));
  const side = part(69,40,"pantulans.0",282,[[496,1,.79,.86,-2.12,.83,.895,-2.01]]);
  if (base) side.material.name = "AL_MATERIAL_00014";
  const fronts = [];
  for (const s of [1,-1]) {
    const left = s > 0;
    const fog = left ? "foglight_l" : "foglight_r", signal = left ? "indicator_lf" : "indicator_rf";
    fronts.push(part(left?81:78,left?3:46,fog,787,[[1520,s,.654,.690,1.627,.806,.785,1.854]]),
      part(left?416:413,left?165:19,fog,208,[[384,s,.611,.389,1.954,.811,.408,2.082]]),
      part(left?104:107,left?52:53,signal,181,[[308,s,.676,.617,1.706,.838,.724,1.856]]),
      part(left?422:419,left?166:26,signal,308,[[580,s,.810,.395,1.937,.845,.418,1.964]]));
    const projector = part(left?86:84,left?18:10,left?"left_front_light":"right_front_light",
      left?167:170,[[left?286:293,s,.497,.614,1.832,.676,.683,1.917]]);
    for (let i = 3; i < projector.geometry.attributes.position.count; i++)
      projector.geometry.attributes.position.setXYZ(i, .57*s, .65, 1.86);
  }
  const brake = part(75,20,"breaklight_l",302,[1,-1].map(s => [272,s,.638,.869,-2.284,.740,.878,-2.225]));
  for (let i = 6; i < 302; i++) brake.geometry.attributes.position.setXYZ(i, .68,.87,-2.26);
  return { root, outer, bar, side, fronts };
}

for (const id of [standard, performance]) {
  test(id + " separates both red guides, reverse and amber while leaving the side reflectors unpowered", () => {
    const {root, side, bar} = assembly(id === standard), world = new Group();
    world.add(root);
    world.position.set(42,3,-72);
    world.rotation.y = .51;
    world.updateMatrixWorld();
    const frame = world.matrixWorld.clone().invert();
    const original = side.material, before = model3RearLamps(id, root, frame);
    const restore = prepareTrialSurfaces(id, root);
    const fit = model3RearLamps(id, root, frame);
    assert.deepEqual(fit, before);
    const counts = new Map();
    for (let i = 0; i < fit.faces.length; i += 3) {
      const a = fit.faces[i], role = fit.roles[a], sign = Math.sign(fit.xyz[a*3]);
      const key = role * sign;
      counts.set(key, (counts.get(key) ?? 0) + 1);
      assert.equal(fit.roles[fit.faces[i+1]], role);
      assert.equal(fit.roles[fit.faces[i+2]], role);
      if (role === 11) assert.ok(Math.abs(fit.xyz[a*3]) < .53);
      if (role === 6 || role === 7) assert.ok(Math.abs(fit.xyz[a*3]) > .52);
    }
    assert.deepEqual(counts, new Map([[13,1664],[-13,1664],[11,116],[-11,116],[6,196],[-7,196]]));
    assert.equal(side.material.emissiveIntensity, 0);
    assert.equal(bar.material.emissiveIntensity, 0);
    restore();
    assert.equal(side.material, original);
    assert.equal(original.emissive.getHex(), 0xffffff);
  });
}

test("a missing, duplicated, shifted or crossed insert cannot partially activate a Model 3 rear circuit", () => {
  const { root, outer, bar } = assembly(false);
  const frame = new Matrix4();
  const fit = () => model3RearLamps(performance, root, frame);
  assert.equal(model3RearLamps("other", root, frame), undefined);
  const copy = outer.clone();
  root.add(copy);
  assert.equal(fit(), undefined);
  root.remove(copy);
  outer.visible = false;
  assert.equal(fit(), undefined);
  outer.visible = true;
  bar.position.z = .01;
  root.updateMatrixWorld();
  assert.equal(fit(), undefined);
  bar.position.z = 0;
  root.updateMatrixWorld();
  assert.ok(fit());
  bar.geometry.index.setX(0, 6);
  assert.equal(fit(), undefined);
  bar.geometry.index.setX(0, 346);
  assert.equal(fit(), undefined);
});

for (const id of [standard, performance]) {
  test(id + " keeps front lights, brake and reverse independent through both blink phases", () => {
    const {root, fronts, bar} = assembly(id === standard);
    const release = prepareTrialSurfaces(id, root);
    for (const mesh of fronts) assert.equal(mesh.material.emissiveIntensity, 0);
    const draw = prepareReviewLampDraw(id, root);
    const {geometry, material} = draw.mesh;
    assert.equal(material.defines.MODEL3_LAMPS, 1);
    const {lensRole, turnEdge, lampState} = geometry.attributes;
    const counts = {};
    for (let i = 0; i < geometry.index.count; i += 3) {
      const v = geometry.index.getX(i), role = lensRole.getX(v);
      assert.equal(turnEdge.getX(v), 0);
      counts[role] = (counts[role] || 0) + 1;
    }
    assert.deepEqual(counts, {1:579, 3:768, 5:544, 6:1084, 7:1084, 11:232, 13:3328, 14:3040});
    for (const lights of [0,1,2]) for (const brake of [0,1]) for (const reverse of [false,true])
      for (const signal of [0,VehicleFlags.BLINKER_LEFT,VehicleFlags.BLINKER_RIGHT,VehicleFlags.HAZARDS])
        for (const elapsed of [.2,.8]) {
          draw.update(signal | (lights === 1 ? VehicleFlags.HEADLIGHTS : 0),
            (lights === 2 ? 8 : 0) | (brake ? SERVICE_BRAKE_LAMP : 0),elapsed,reverse);
          const phase = elapsed < .5 ? 2 : 1;
          assert.deepEqual([...lampState.array], [lights, brake,
            signal & (VehicleFlags.BLINKER_LEFT | VehicleFlags.HAZARDS) ? phase : 0,
            signal & (VehicleFlags.BLINKER_RIGHT | VehicleFlags.HAZARDS) ? phase : 0]);
          assert.equal(material.uniforms.reversePower.value, Number(reverse));
          assert.equal(draw.mesh.visible, Boolean(lights || brake || reverse || (signal && phase === 2)));
        }
    const second = prepareReviewLampDraw(id, root);
    assert.equal(second.mesh.material.uniforms.reversePower.value, 0);
    assert.equal(second.mesh.visible, false);
    second.dispose();
    draw.dispose();
    // Failure of one end must not affect the other end or the primary pair.
    fronts[0].position.y += .02;
    const noFront = prepareReviewLampDraw(id, root);
    assert.ok(!noFront.mesh.geometry.attributes.lensRole.array.includes(14));
    assert.ok(noFront.mesh.geometry.attributes.lensRole.array.includes(11));
    noFront.dispose();
    fronts[0].position.y -= .02;
    bar.visible = false;
    const noRear = prepareReviewLampDraw(id, root);
    assert.ok(noRear.mesh.geometry.attributes.lensRole.array.includes(14));
    assert.ok(noRear.mesh.geometry.attributes.lensRole.array.includes(4));
    assert.equal(noRear.mesh.material.uniforms.reversePower, undefined);
    noRear.dispose();
    release();
  });
}

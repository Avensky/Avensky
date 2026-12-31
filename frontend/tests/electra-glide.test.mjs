import test from "node:test";
import assert from "node:assert/strict";
import { Float32BufferAttribute, Group, Mesh, Quaternion, Vector3 } from "three";
import { bindElectraGlide, isElectraGlide, mountElectraLights } from "../src/vehicles/tools/electraGlide.ts";

const hp = "review-cars3-harley-davidson-flhtp-electra-glide-police-hp";
const la = "review-cars3-harley-davidson-flhtp-electra-glide-police-la";
const touring = "review-electra-glide-touring";
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, actual + " vs " + expected);
function add(parent, name, node = new Group()) {
  node.name = name;
  parent.add(node);
  return node;
}
function fixture() {
  const root = new Group();
  const steer = add(root, "STEER"), lower = add(steer, "FORK_LOWER"), front = add(lower, "WHEEL_F");
  const arm = add(root, "SWINGARM"), rear = add(arm, "WHEEL_R");
  steer.userData.rakeRad = .45;
  steer.position.set(0, .9, .6);
  lower.position.set(0, -.56, .25);
  arm.position.set(0, .39, -.3);
  rear.position.set(0, -.05, -.55);
  return { root, steer, lower, front, arm, rear };
}

for (const id of [hp, la, touring]) {
  test(id + " averages unordered contacts, steers about rake and spins only the hubs", () => {
    const { root, steer, lower, front, arm, rear } = fixture();
    const rig = bindElectraGlide(root, id);
    const rest = lower.position.clone();
    const hubs = [{ y: -.12, z: -.85 }, { y: -.08, z: .85 }, { y: -.04, z: -.85 }, { y: -.04, z: .85 }];
    const wheels = [{ wheel_speed: 2 }, { wheel_speed: 4, steer_angle: .2 },
      { wheel_speed: 4 }, { wheel_speed: 6, steer_angle: .4 }];
    rig.update(hubs, wheels, -.1, .04);
    const axis = new Vector3(0, Math.cos(.45), -Math.sin(.45));
    near(steer.quaternion.dot(new Quaternion().setFromAxisAngle(axis, Math.atan(Math.tan(.3) / axis.y))), 1);
    near(lower.position.y - rest.y, .04);
    near(lower.position.z - rest.z, -.04 * Math.tan(.45));
    near(front.rotation.x, .2);
    near(rear.getWorldPosition(new Vector3()).y, .36);
    near(arm.rotation.x + rear.rotation.x, .12);
    assert.ok(arm.rotation.x > 0);
    assert.equal(front.parent, lower);
    assert.equal(rear.parent, arm);
    // Repeated snapshots must not accumulate suspension travel.
    rig.update(hubs, wheels, -.1, 0);
    near(rear.getWorldPosition(new Vector3()).y, .36);
    near(lower.position.y - rest.y, .04);
    for (const h of hubs) h.y = -.1;
    rig.update(hubs, wheels.map(() => ({})), -.1, 0);
    near(arm.rotation.x, 0);
    near(lower.position.distanceTo(rest), 0);
    near(steer.quaternion.w, 1);
  });
}

test("bounds travel, steering and integration time, ignores stale and invalid contacts", () => {
  const { root, steer, lower, front, arm, rear } = fixture();
  steer.userData.maxTravelM = .025;
  arm.userData.minTravelM = -.015;
  const rig = bindElectraGlide(root, hp);
  const hubs = [{ y: 1, z: .8 }, { y: -1, z: -.8 }, { y: NaN, z: .8 }, { y: -1, z: .8 }];
  rig.update(hubs, [{ wheel_speed: -4, steer_angle: 2 }, {}, {}], 0, 1);
  near(lower.position.y, -.535);
  near(steer.quaternion.w, Math.cos(.56 / 2));
  near(front.rotation.x, 2 * Math.PI - .2);
  near(rear.getWorldPosition(new Vector3()).y, .325);
  const previous = arm.rotation.x;
  rig.update([{ y: -1, z: .8 }], [{}], 0, .05);
  near(arm.rotation.x, previous);
  near(lower.position.y, -.62);
  rig.update(hubs, [{ steer_angle: NaN }], 0, .05);
  near(lower.position.y, -.62);
});

test("authored steering stops limit both directions within the server limit", () => {
  for (const stop of [Math.PI / 6, .9]) {
    const { root, steer } = fixture();
    steer.userData.maxSteerRad = stop;
    const rig = bindElectraGlide(root, la);
    for (const sign of [-1, 1]) {
      rig.update([{ y: 0, z: .85 }], [{ steer_angle: sign }], 0, 0);
      near(steer.quaternion.w, Math.cos(Math.min(stop, .56) / 2));
      assert.equal(Math.sign(steer.quaternion.y), sign);
    }
  }
});

test("hoses follow the fork, shocks and belt follow the rear, including multi-primitive groups", () => {
  const { root, steer, arm } = fixture();
  for (const node of [steer, arm]) Object.assign(node.userData, { minTravelM: -.035, maxTravelM: .060 });
  function morph(parent, name, targets) {
    const mesh = add(parent, name, new Mesh());
    mesh.geometry.morphAttributes.position = targets.map(target =>
      Object.assign(new Float32BufferAttribute([0, 0, 0], 3), { name: target }));
    mesh.updateMorphTargets();
    return mesh.morphTargetInfluences;
  }
  const hoses = morph(steer, "HOSES", ["BUMP", "DROOP"]);
  const shocks = add(root, "SHOCKS");
  const left = morph(shocks, "left", ["BUMP", "DROOP"]);
  const right = morph(shocks, "right", ["DROOP", "BUMP"]);
  const belt = morph(root, "BELT", ["", ""]);
  const other = morph(root, "FRAME", ["BUMP", "DROOP"]);
  const rig = bindElectraGlide(root, hp);
  function update(front, rear) {
    rig.update([{ y: front, z: .85 }, { y: rear, z: -.85 }], [{}, {}], 0, 0);
  }
  update(.03, -.0175);
  assert.deepEqual(hoses, [.5, 0]);
  assert.deepEqual(left, [0, .5]);
  assert.deepEqual(right, [.5, 0]);
  assert.deepEqual(belt, [0, .5]);
  update(-1, 1);
  assert.deepEqual(hoses, [0, 1]);
  assert.deepEqual(left, [1, 0]);
  assert.deepEqual(right, [0, 1]);
  assert.deepEqual(belt, [1, 0]);
  assert.deepEqual(other, [0, 0]);
  update(0, 0);
  for (const weights of [hoses, left, right, belt]) assert.deepEqual(weights, [0, 0]);
});

test("unrelated IDs and malformed rig hierarchies leave the GLB untouched", () => {
  const { root, steer, front, lower } = fixture();
  add(steer, "PATROL_RED_FRONT", new Mesh());
  for (const id of [hp + "-copy", "review-kawasaki-ninja-cyberpunk", "enforcer"]) {
    assert.equal(isElectraGlide(id), false);
    assert.equal(bindElectraGlide(root, id), undefined);
    assert.equal(mountElectraLights(root, id), undefined);
  }
  steer.userData.rakeRad = NaN;
  assert.equal(bindElectraGlide(root, hp), undefined);
  assert.equal(front.parent, lower);
  steer.userData.rakeRad = .45;
  steer.add(front);
  assert.equal(bindElectraGlide(root, hp), undefined);
  assert.equal(front.parent, steer);
});

test("patrol lenses follow their anchors and respect headlights and reduced motion", () => {
  const { root, steer } = fixture();
  assert.equal(mountElectraLights(root, la), undefined);
  const lenses = [add(steer, "PATROL_RED_FRONT", new Mesh()), add(steer, "PATROL_BLUE_FRONT", new Mesh()),
    add(root, "PATROL_RED_REAR", new Mesh()), add(root, "PATROL_BLUE_REAR", new Mesh())];
  assert.equal(mountElectraLights(root, touring), undefined, "civilian never mounts police lights even with stray lens nodes");
  const lights = mountElectraLights(root, la);
  const [red, blue, tailRed, tailBlue] = lenses.map(lens => lens.children[0]);
  assert.equal(red.visible, false);
  assert.equal(red.parent.parent, steer);
  assert.equal(tailRed.parent.parent, root);
  assert.equal(lights.update(0, true, false), true);
  assert.ok(red.visible && blue.visible && tailRed.visible && tailBlue.visible);
  near(red.material.opacity, tailRed.material.opacity);
  near(blue.material.opacity, tailBlue.material.opacity);
  assert.ok(red.material.opacity > blue.material.opacity);
  lights.update(1 / 3, true, false);
  assert.ok(red.material.opacity < blue.material.opacity);
  assert.equal(lights.update(0, true, true), false);
  near(red.material.opacity, blue.material.opacity);
  const steady = red.material.opacity;
  lights.update(1 / 3, true, true);
  near(red.material.opacity, steady);
  assert.equal(lights.update(0, false, false), false);
  assert.ok(lenses.every(lens => !lens.children[0].visible));
  let disposed = 0;
  red.material.addEventListener("dispose", () => disposed++);
  lenses[0].geometry.addEventListener("dispose", () => assert.fail("disposed shared geometry"));
  lenses[0].material.addEventListener("dispose", () => assert.fail("disposed source material"));
  lights.dispose();
  assert.equal(disposed, 1);
  assert.ok(lenses.every(lens => !lens.children.length));
  for (const lens of lenses.slice(1)) lens.removeFromParent();
  const single = mountElectraLights(root, hp);
  assert.equal(single.update(0, true, false), true);
  single.dispose();
});

// Optional geometry smoke tests for private, unregistered candidates.
// Set ELECTRA_GLIDE_HP, ELECTRA_GLIDE_LA and/or ELECTRA_GLIDE_TOURING to local GLBs.
for (const [id, path] of [[hp, process.env.ELECTRA_GLIDE_HP], [la, process.env.ELECTRA_GLIDE_LA], [touring, process.env.ELECTRA_GLIDE_TOURING]]) {
  if (!path) continue;
  test(id + " binds the decoded candidate and keeps both wheels attached", async () => {
    const { readFile } = await import("node:fs/promises");
    const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
    const { Texture } = await import("three");
    const loader = new GLTFLoader();
    // Decode real geometry and transforms. Node has no browser image decoder.
    loader.register(() => ({ name: "geometryOnly", loadTexture: async () => new Texture() }));
    const file = await readFile(path);
    const { scene } = await loader.parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.length), "");
    const root = scene.clone(true);
    const rig = bindElectraGlide(root, id);
    assert.ok(rig, "missing or invalid hierarchy");
    const lights = mountElectraLights(root, id);
    if (id === touring) {
      assert.equal(lights, undefined);
      assert.ok(root.getObjectByName("TOUR_AUX_L"));
      assert.ok(root.getObjectByName("TOUR_REFLECTOR_R"));
      assert.equal(root.getObjectByName("MIC_LEAD"), undefined);
    } else {
      assert.ok(lights, "no named patrol lenses");
      assert.equal(lights.update(0, true, false), true);
    }
    const steer = root.getObjectByName("STEER"), arm = root.getObjectByName("SWINGARM");
    const front = root.getObjectByName("WHEEL_F"), rear = root.getObjectByName("WHEEL_R");
    const center = node => node.getWorldPosition(new Vector3());
    const f = center(front), r = center(rear);
    assert.ok(f.z > 0 && r.z < 0);
    const hubs = [{ y: .1, z: f.z }, { y: .1, z: r.z }];
    rig.update(hubs, [{ wheel_speed: 2 }, { wheel_speed: 4 }], 0, .05);
    near(center(front).y - f.y, Math.min(.1, steer.userData.maxTravelM ?? .06));
    near(center(rear).y - r.y, Math.min(.1, arm.userData.maxTravelM ?? .06));
    rig.update(hubs, [{ steer_angle: .2 }, {}], 0, 0);
    near(steer.quaternion.w, Math.cos(Math.atan(Math.tan(.2) / Math.cos(steer.userData.rakeRad)) / 2));
    near(front.rotation.x, .1);
    near(rear.rotation.x + arm.rotation.x, .2);
    assert.equal(front.parent.parent, steer);
    assert.equal(rear.parent, arm);
    rig.update(hubs, [{ steer_angle: 1 }, {}], 0, 0);
    near(steer.quaternion.w, Math.cos(Math.min(steer.userData.maxSteerRad ?? .56, .56) / 2));
    if (process.env.ELECTRA_REQUIRE_FLEX === "1" || root.getObjectByName("HOSES")) {
      function checkPart(name, parent, bump, droop) {
        const part = root.getObjectByName(name);
        assert.ok(part && part.parent === parent, "missing or misplaced " + name);
        let count = 0;
        part.traverse(mesh => {
          if (!(mesh instanceof Mesh) || !mesh.morphTargetInfluences) return;
          count++;
          const names = mesh.morphTargetDictionary;
          near(mesh.morphTargetInfluences[names.BUMP ?? 0], bump);
          near(mesh.morphTargetInfluences[names.DROOP ?? 1], droop);
        });
        assert.ok(count > 0, "missing morphs on " + name);
      }
      for (const [fy, ry, fb, fd, rb, rd] of [
        [.06, -.035, 1, 0, 0, 1], [-.0175, .03, 0, .5, .5, 0], [0, 0, 0, 0, 0, 0],
      ]) {
        rig.update([{ y: fy, z: f.z }, { y: ry, z: r.z }], [{}, {}], 0, 0);
        checkPart("HOSES", steer, fb, fd);
        checkPart("SHOCKS", arm.parent, rb, rd);
        checkPart("BELT", arm.parent, rb, rd);
      }
    }
    // Optional replay from the dry 120 Hz engine bench. Both tire rays
    // must drive one steering head and one hub per axle.
    if (process.env.ELECTRA_TRACE) {
      const capture = JSON.parse(await readFile(process.env.ELECTRA_TRACE, "utf8"));
      const run = capture.variants.find(x => x.id === id);
      assert.ok(run && run.samples.length === 16);
      for (const sample of run.samples) {
        const { contacts, nominal, expectedForkRad } = sample;
        rig.update(contacts, contacts, nominal, 0);
        const tire = new Vector3(1, 0, 0).applyQuaternion(steer.quaternion);
        const twist = 2 * Math.atan2(steer.quaternion.y / Math.cos(steer.userData.rakeRad), steer.quaternion.w);
        const yaw = Math.atan2(-tire.z, tire.x);
        assert.ok(Math.abs(twist - expectedForkRad) < 1e-6);
        assert.ok(Math.abs(yaw - contacts[0].steer_angle) < 1e-6);
        for (const [wheel, rest, sign] of [[front, f, 1], [rear, r, -1]]) {
          const side = contacts.filter(row => row.z * sign > 0);
          assert.equal(side.length, 2);
          const rise = (side[0].y + side[1].y) / 2 - nominal;
          assert.ok(Math.abs(center(wheel).y - rest.y - rise) < 1e-6);
        }
      }
    }
    lights?.dispose();
  });
}

test("raked wheel tangent agrees with signed road yaw through the full bar sweep", () => {
  const { root, steer } = fixture();
  const rake = steer.userData.rakeRad = 29.45 * Math.PI / 180;
  steer.userData.maxSteerRad = Math.PI / 6;
  const rig = bindElectraGlide(root, hp);
  for (let i = -100; i <= 100; i++) {
    const twist = i * Math.PI / 600;
    const yaw = Math.atan(Math.cos(rake) * Math.tan(twist));
    rig.update([{ y: 0, z: .85 }], [{ steer_angle: yaw }], 0, 0);
    const axle = new Vector3(1, 0, 0).applyQuaternion(steer.quaternion);
    near(Math.atan2(-axle.z, axle.x), yaw);
    near(2 * Math.atan2(steer.quaternion.y / Math.cos(rake), steer.quaternion.w), twist);
  }
});

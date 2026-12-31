import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { Group, Mesh, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createServer } from "vite";

test("the seated BRZ driver turns the key or presses the starter and returns to the shifter", async () => {
  const vite = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] }, appType: "custom", logLevel: "error" });
  try {
    const { prepareLocalHeroSeat } = await vite.ssrLoadModule("/src/vehicles/drivers/localHeroSeat.ts");
    const { prepareBrzGearLever } = await vite.ssrLoadModule("/src/vehicles/cockpit/brzGearLever.ts");
    const { BRZ_IGNITION, BRZ_IGNITION_FACE, setIgnitionGesture, clearIgnitionGesture } =
      await vite.ssrLoadModule("/src/vehicles/cockpit/brzIgnition.ts");
    for (const sex of ["female", "male"]) {
      const { scene: root } = await new GLTFLoader().parseAsync(
        await readFile(`tests/fixtures/villager-${sex}-rig.json`, "utf8"), "");
      root.name = "garage-villager-" + sex;
      const frame = new Group(), tunnel = new Mesh(), owner = Symbol(sex);
      // The neutral stick needs its registered target but no private geometry.
      tunnel.name = "Mesh117_black1_0";
      frame.add(root, tunnel);
      frame.position.set(10, -2, -107);
      frame.rotation.set(.07, 1.82, .12);
      const gear = prepareBrzGearLever(frame, sex);
      const seat = prepareLocalHeroSeat(root, "brz", undefined, sex);
      const input = { gear: 0, automatic: true, speedKph: 0, delta: 1/60, reducedMotion: false, throttle: 0, brake: 0 };
      const bone = name => root.getObjectByName(name);
      const point = name => frame.worldToLocal(bone(name).getWorldPosition(new Vector3()));
      const hand = () => bone("hand_r").getWorldQuaternion(bone("hand_r").quaternion.clone());
      try {
        seat.update(true, 0, input);
        const head = point("head"), left = point("hand_l"), wrist = point("hand_r");
        const joints = ["clavicle_r", "upperarm_r", "lowerarm_r", "hand_r", "index_01_r", "index_02_r", "thumb_01_r"].map(bone);
        const rest = joints.map(j => j.quaternion.clone().normalize());
        const previous = rest.map(q => q.clone());
        const play = count => {
          for (let i = 0; i < count; i++) {
            seat.update(true, 0, input);
            joints.forEach((joint, j) => {
              const current = joint.quaternion.clone().normalize();
              assert.ok(current.angleTo(previous[j]) < .34, joint.name + " moves continuously");
              previous[j].copy(current);
            });
            assert.ok(point("head").distanceTo(head) < 1e-7);
            assert.ok(point("hand_l").distanceTo(left) < 1e-7);
          }
        };
        const returned = () => {
          assert.ok(point("hand_r").distanceTo(wrist) < 1e-7);
          joints.forEach((joint, i) => assert.ok(joint.quaternion.clone().normalize().angleTo(rest[i]) < 1e-6));
        };
        for (const push of [false, true]) {
          let last;
          for (const phase of [0, 1, 2, 3]) {
            setIgnitionGesture(owner, phase, push);
            play(18);
            const contact = push ? BRZ_IGNITION_FACE : BRZ_IGNITION;
            assert.ok(point("index_03_r").distanceTo(contact) < .017, "distal joint reaches the grip");
            if (!push) assert.ok(point("thumb_03_r").distanceTo(contact) < .031);
            if (last) {
              const turn = hand().angleTo(last);
              assert.ok(push ? turn < .001 : Math.abs(turn - Math.PI / 4) < .001);
            }
            last = hand();
          }
          clearIgnitionGesture(owner);
          play(24);
          returned();
        }
        setIgnitionGesture(owner, 0);
        play(6);
        assert.ok(point("hand_r").distanceTo(wrist) > .02);
        clearIgnitionGesture(owner);
        play(12);
        returned();
        setIgnitionGesture(owner, 2);
        seat.update(true, 0, { ...input, reducedMotion: true });
        returned();
      } finally {
        clearIgnitionGesture(owner);
        seat.stop();
        gear.dispose();
        tunnel.geometry.dispose();
        tunnel.material.dispose();
      }
    }
  } finally { await vite.close(); }
});

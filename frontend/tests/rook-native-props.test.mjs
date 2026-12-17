import assert from "node:assert/strict";
import test from "node:test";
import { AnimationMixer, Group, LoopOnce, Quaternion, Vector3 } from "three";
import { createServer } from "vite";

// Source-safe articulated fixture: no commercial meshes or source skeleton data.
function actor(native) {
  const root = new Group(), stage = new Group();
  stage.position.set(.4, .2, -.8); stage.rotation.set(.1, .6, -.08); stage.scale.setScalar(.85);
  stage.add(root);
  const joint = (name, position, parent = root) => {
    const part = new Group(); part.name = name; part.position.set(...position);
    root.add(part); if (parent !== root) parent.attach(part); return part;
  };
  const torso = joint("spine_02", [0, 1.24, 0]);
  const head = joint("head", [0, 1.61, .045], torso);
  for (const [side, sign] of [["l", 1], ["r", -1]]) {
    const upper = joint("upperarm_" + side, [.2 * sign, 1.46, 0], torso);
    const lower = joint("lowerarm_" + side, [.4 * sign, 1.30, 0], upper);
    joint("hand_" + side, [.54 * sign, 1.10, .04], lower);
  }
  if (native) root.userData.rookFaceFit = { x: .028, y: 1.669, z: .132, radius: .0066, lip: 1.607 };
  stage.updateMatrixWorld(true);
  return { root, stage, head };
}

test("native headphones stay at ear height through head turns without changing the shared lift and stow", async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] }, appType: "custom", logLevel: "error" });
  const disposables = [];
  try {
    const { buildEmoteClips } = await vite.ssrLoadModule("/src/game/characters/garageEmotes.ts");
    const { TECH_EMOTES } = await vite.ssrLoadModule("/src/game/characters/techEmotes.ts");
    const { createEmoteProp, EMOTE_PROP_GRIPS } = await vite.ssrLoadModule("/src/game/characters/emoteProps.ts");
    const emote = TECH_EMOTES.find(item => item.id === "155");
    const samples = [];
    for (const native of [false, true]) {
      const { root, stage, head } = actor(native), prop = createEmoteProp("headphones");
      disposables.push(prop);
      const localEar = native && head.worldToLocal(root.localToWorld(new Vector3(0, 1.646, .037)));
      root.add(prop.root);
      const clip = buildEmoteClips(root, [emote], new Map([["headphones", prop]]))[0];
      const mixer = new AnimationMixer(root), action = mixer.clipAction(clip).setLoop(LoopOnce, 1);
      action.clampWhenFinished = true; action.play();
      const frames = new Map();
      for (const phase of [.25, .31, .47, .57, .68, .78, .84]) {
        mixer.setTime(clip.duration * phase + 1e-7); stage.updateMatrixWorld(true);
        assert(prop.root.visible && prop.root.scale.x > .999);
        const position = prop.root.getWorldPosition(new Vector3());
        const rotation = prop.root.getWorldQuaternion(new Quaternion());
        const headPosition = head.worldToLocal(position.clone());
        const headRotation = head.getWorldQuaternion(new Quaternion()).invert().multiply(rotation.clone()).normalize();
        frames.set(phase, { position, rotation, headPosition, headRotation });
        if (native && [.47, .57, .68].includes(phase)) {
          assert(headPosition.distanceTo(localEar) < 1e-6, "cups stay below the eyes and behind the face on the moving head");
          EMOTE_PROP_GRIPS.headphones.forEach((grip, index) => {
            const hand = root.getObjectByName(index ? "hand_r" : "hand_l");
            const target = prop.root.localToWorld(new Vector3(...grip.wrist));
            assert(hand.getWorldPosition(new Vector3()).distanceTo(target) < .001, "both hands keep contact with the cups");
          });
        }
      }
      if (native) assert(frames.get(.47).headRotation.angleTo(frames.get(.68).headRotation) < 1e-6,
        "the same authored headset tilt rotates with the head");
      mixer.setTime(clip.duration); stage.updateMatrixWorld(true);
      assert.equal(prop.root.scale.x, 0, "headphones are stowed after the gesture");
      mixer.stopAllAction(); mixer.uncacheRoot(root); samples.push(frames);
    }
    for (const phase of [.25, .31, .78, .84]) {
      assert(samples[0].get(phase).position.distanceTo(samples[1].get(phase).position) < 1e-6,
        "the existing lift and lower path is shared with legacy actors");
      assert(samples[0].get(phase).rotation.angleTo(samples[1].get(phase).rotation) < 1e-6);
    }
  } finally {
    disposables.forEach(prop => prop.dispose());
    await vite.close();
  }
});

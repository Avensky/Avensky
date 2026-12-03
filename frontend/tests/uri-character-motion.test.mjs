import assert from "node:assert/strict";
import test from "node:test";
import { Group, Quaternion, QuaternionKeyframeTrack, Vector3 } from "three";
import { createServer } from "vite";
import { uriCharacterFixture } from "./fixtures/uri-character.mjs";

test("Uri authored motion preserves the server frame, source rig and confirmed handoff clock", async t => {
  const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error" });
  const fixture = uriCharacterFixture();
  try {
    const { prepareUriCharacter, URI_KEY_RELEASE_SECONDS, URI_KEY_TOSS_SECONDS } = await vite.ssrLoadModule("/src/game/hub/uriCharacterMotion.ts");
    const initial = fixture.scene.getObjectByName("hand_r").quaternion.clone();
    const model = prepareUriCharacter(fixture.scene, fixture.animations);
    const outer = new Group(); outer.position.set(12, 2, -7); outer.rotation.y = .7; outer.add(model.root);
    const hand = model.root.getObjectByName("hand_r");
    const mesh = model.root.getObjectByName("UriBody");
    const neutral = hand.quaternion.clone();
    const face = name => mesh.morphTargetInfluences[mesh.morphTargetDictionary[name]];
    assert.ok(hand.quaternion.angleTo(initial) > .1, "the authored arm-down idle applies before the first frame");
    assert.notEqual(mesh.skeleton, fixture.mesh.skeleton);
    assert.equal(mesh.geometry, fixture.mesh.geometry);
    assert.equal(mesh.material, fixture.mesh.material);

    await t.test("late loading samples the ongoing toss and never replays an expired event", () => {
      const gesture = Object.freeze({ kind: "toss", startedAt: 1000 });
      model.update(1 / 60, gesture, 1000 + URI_KEY_RELEASE_SECONDS * 1000);
      const release = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -1);
      assert.ok(hand.quaternion.clone().normalize().angleTo(release) < 1e-5, "the released key and hand use the same 250 ms presentation time");
      model.update(1 / 60, gesture, 1000 + URI_KEY_TOSS_SECONDS * 1000 + 500);
      assert.ok(hand.quaternion.angleTo(neutral) < .025, "an expired event is an idle pose, not a replay");
      model.update(1 / 60, { kind: "toss", startedAt: 8000 }, 4000);
      assert.ok(hand.quaternion.angleTo(neutral) < .025, "future timestamps cannot start the gesture early");
      assert.deepEqual(outer.position.toArray(), [12, 2, -7]); assert.equal(outer.rotation.y, .7);
      assert.deepEqual(model.root.position.toArray(), [0, 0, 0]);
    });

    await t.test("talk and blink affect only owned canonical morphs, and reduced motion returns to the authored idle", () => {
      for (let frame = 0; frame < 60; ++frame) model.update(1 / 60, { kind: "talk", startedAt: 0 }, 1500 + frame * 16);
      assert.ok(face("jawOpen") > .03 && face("jawOpen") < .2);
      model.update(1 / 60, undefined, 4500);
      assert.ok(face("eyeBlinkLeft") > .9 && face("eyeBlinkRight") > .9);
      assert.deepEqual(fixture.mesh.morphTargetInfluences, [0, 0, 0]);
      assert.ok(fixture.scene.getObjectByName("hand_r").quaternion.equals(initial));
      model.update(1 / 60, { kind: "toss", startedAt: 4250 }, 4500, true);
      assert.deepEqual(mesh.morphTargetInfluences, [0, 0, 0]);
      assert.ok(hand.quaternion.angleTo(neutral) < 1e-6);
    });

    await t.test("one cleanup releases cloned skeletons without disposing the cached source", () => {
      let owned = 0, source = 0;
      const dispose = mesh.skeleton.dispose.bind(mesh.skeleton);
      mesh.skeleton.dispose = () => { ++owned; dispose(); };
      fixture.mesh.geometry.addEventListener("dispose", () => ++source);
      fixture.mesh.material.addEventListener("dispose", () => ++source);
      model.dispose(); model.dispose();
      assert.equal(owned, 1); assert.equal(source, 0);
    });

    await t.test("missing, malformed and root-moving clips are rejected before a T pose can appear", () => {
      assert.throws(() => prepareUriCharacter(fixture.scene, fixture.animations.slice(0, 2)), /UriKeyToss/);
      const wrongDuration = fixture.animations.map(clip => clip.clone()); wrongDuration[2].duration = 1.3;
      assert.throws(() => prepareUriCharacter(fixture.scene, wrongDuration), /1.9 second/);
      const movingRoot = fixture.animations.map(clip => clip.clone());
      movingRoot[0].tracks.push(new QuaternionKeyframeTrack("UriExport.quaternion", [0, 4], [0, 0, 0, 1, 0, 1, 0, 0]));
      assert.throws(() => prepareUriCharacter(fixture.scene, movingRoot), /unsupported track/);
      const invalid = fixture.animations.map(clip => clip.clone()); invalid[1].tracks[0].values[0] = Number.NaN;
      assert.throws(() => prepareUriCharacter(fixture.scene, invalid), /unsupported track/);
      const malformedRig = fixture.scene.clone(); malformedRig.getObjectByName("head").name = "wrong";
      assert.throws(() => prepareUriCharacter(malformedRig, fixture.animations), /head/);
    });
  } finally { fixture.dispose(); await vite.close(); }
});

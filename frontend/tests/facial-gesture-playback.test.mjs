import assert from 'node:assert/strict';
import test from 'node:test';
import { AnimationMixer, BufferGeometry, Float32BufferAttribute, Group, LoopOnce, MeshStandardMaterial, SkinnedMesh } from 'three';
import { createServer } from 'vite';

let vite, buildEmoteClips, emoteCollection, createAmbientBlink, addVillagerFaceShapes, posePackEmote;
test.before(async () => {
  vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
  ({ buildEmoteClips, emoteCollection } = await vite.ssrLoadModule('/src/game/characters/garageEmotes.ts'));
  ({ createAmbientBlink } = await vite.ssrLoadModule('/src/game/characters/ambientBlink.ts'));
  ({ addVillagerFaceShapes } = await vite.ssrLoadModule('/src/game/characters/villagerFace.ts'));
  ({ posePackEmote } = await vite.ssrLoadModule('/src/game/characters/posePack.ts'));
});
test.after(async () => { await vite?.close(); });

function fixture(native) {
  const root = new Group(), face = new Group();
  root.name = native ? 'garage-villager-male' : 'garage-villager-female';
  if (native) face.userData.avenskyRig = 'rook-dorian-v1';
  else face.name = 'HEAD_FACE4';
  const geometry = new BufferGeometry().setAttribute('position',
    new Float32BufferAttribute([.03, 1.557, .095, -.03, 1.557, .095], 3));
  if (native) {
    geometry.morphTargetsRelative = true;
    geometry.morphAttributes.position = ['eyeBlinkLeft', 'eyeBlinkRight', 'mouthSmileLeft', 'mouthSmileRight', 'browInnerUp'].map(name => {
      const attr = new Float32BufferAttribute(new Float32Array(6), 3);
      attr.name = name;
      return attr;
    });
  }
  const mesh = new SkinnedMesh(geometry, new MeshStandardMaterial({ name: 'MAT_SkinFace' }));
  root.add(face); face.add(mesh);
  if (!native) addVillagerFaceShapes(root);
  return { root, mesh };
}

test('independent lid motion samples on each rig, with an open eye opposite a wink', () => {
  for (const native of [true, false]) {
    const { root, mesh } = fixture(native);
    const keys = mesh.morphTargetDictionary;
    const left = native ? keys.eyeBlinkLeft : keys.blinkLeft;
    const right = native ? keys.eyeBlinkRight : keys.blinkRight;
    const mixer = new AnimationMixer(root);
    const choices = emoteCollection('Expressions', true).filter(e => e.thumbnail === 'face');
    assert.equal(choices.length, 6);
    if (!native) {
      const shapes = mesh.geometry.morphAttributes.position;
      for (let i = 0; i < 2; i++) {
        const side = i === 0 ? left : right, opposite = i === 0 ? right : left;
        assert.notEqual(shapes[side].getY(i), 0);
        assert.equal(shapes[side].getY(i), shapes[keys.blink].getY(i));
        assert.equal(shapes[opposite].getY(i), 0);
      }
    }
    for (const [i, emote] of choices.entries()) {
      const [clip] = buildEmoteClips(root, [emote]);
      const action = mixer.clipAction(clip).setLoop(LoopOnce, 1).play();
      action.clampWhenFinished = true;
      const sample = time => { action.time = time * emote.duration; mixer.update(0); };
      const weights = mesh.morphTargetInfluences;
      const bilateral = () => native ? Math.min(weights[left], weights[right]) : weights[keys.blink];
      if (i === 0) {
        sample(.31); assert(bilateral() > .99);
        sample(.40); assert(bilateral() < .01);
        sample(.48); assert(bilateral() > .94);
      } else if (i === 1 || i === 2) {
        sample(.4);
        assert.deepEqual([weights[left], weights[right]], i === 1 ? [1, 0] : [0, 1]);
        if (!native) assert.equal(weights[keys.blink], 0);
      } else if (i === 3) {
        sample(.4); assert(bilateral() > .5 && bilateral() < .6);
      } else if (i === 4) {
        sample(.31); assert(weights[native ? keys.browInnerUp : keys.brow] > .99);
      } else {
        sample(.42); assert(bilateral() > .99 && weights[native ? keys.mouthSmileLeft : keys.smile] > .95);
      }
      sample(1); assert(weights.every(x => x < .001 && x > -.001));
      action.stop();
    }
    const sequence = posePackEmote('pose-sequence', { from: 'pose-neutral', motion: '202', to: 'pose-neutral' });
    const [clip] = buildEmoteClips(root, [sequence]);
    assert(clip.userData.authoredLidsUntil > 0 && clip.userData.authoredLidsUntil < clip.duration,
      'the held final pose relinquishes eyelid control');
    mixer.stopAllAction(); mixer.uncacheRoot(root);
  }
});

test('ambient closures vary in spacing, desynchronize actors and restore each underlying lid', () => {
  const firstTimes = [];
  for (const native of [true, false]) {
    const { root, mesh } = fixture(native);
    const blink = createAmbientBlink(root);
    mesh.morphTargetInfluences[0] = .21;
    if (native) mesh.morphTargetInfluences[1] = .37;
    const rest = [...mesh.morphTargetInfluences];
    const peaks = [];
    let closed = false;
    for (let frame = 0; frame < 60 * 45; frame++) {
      blink.clear();
      assert.deepEqual(mesh.morphTargetInfluences, rest);
      blink.sample(frame / 60);
      if (blink.weight > .85 && !closed) peaks.push(frame / 60);
      closed = blink.weight > .85;
    }
    assert(peaks.length >= 16);
    const gaps = peaks.slice(1).map((t, i) => t - peaks[i]);
    assert(Math.min(...gaps) < .42 && Math.max(...gaps) < 3.7);
    assert(peaks[0] < 2.4);
    firstTimes.push(peaks[0]);
    blink.clear();
    assert.deepEqual(mesh.morphTargetInfluences, rest);
  }
  assert.notEqual(firstTimes[0], firstTimes[1]);
});

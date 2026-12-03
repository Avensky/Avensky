import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { AnimationMixer, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createServer } from 'vite';

test('garage walking retargets an opposing arm swing onto both existing hero rigs', async t => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
  try {
    const { prepareVillager } = await vite.ssrLoadModule('/src/game/characters/villagerModel.ts');
    const { buildEmoteClips } = await vite.ssrLoadModule('/src/game/characters/garageEmotes.ts');
    const { WALK_EMOTES, WALK_TO_MARK, SIDEWAYS_CHECK } = await vite.ssrLoadModule('/src/game/characters/walkingEmotes.ts');
    for (const female of [false, true]) await t.test(female ? 'Vesper' : 'Rook', async () => {
      const { scene } = await new GLTFLoader().parseAsync(await readFile(`tests/fixtures/villager-${female ? 'female' : 'male'}-rig.json`, 'utf8'), '');
      const model = prepareVillager(scene, { female, fitted: !female }), root = model.root;
      const emotes = [...WALK_EMOTES, WALK_TO_MARK, SIDEWAYS_CHECK], clips = buildEmoteClips(root, emotes);
      const mixer = new AnimationMixer(root);
      const local = name => root.worldToLocal(root.getObjectByName(name).getWorldPosition(new Vector3()));
      try {
        for (const [index, clip] of clips.entries()) {
          const action = mixer.clipAction(clip); action.play(); action.paused = true;
          let opposition = 0, recovery = 0;
          // Two first straight steps precede the garage turn. Measure actual
          // retargeted wrist/ankle motion, not the procedural direction tuples.
          for (let frame = 0; frame < 36; ++frame) {
            action.time = (.015 + frame / 36 * .19) * clip.duration;
            mixer.update(0); root.updateMatrixWorld(true);
            const left = local('foot_l'), right = local('foot_r');
            opposition += (local('hand_l').z - local('hand_r').z) * (left.z - right.z) / 36;
            recovery = Math.max(recovery, Math.abs(left.y - right.y));
          }
          assert.ok(opposition < -.003, `${emotes[index].name}: wrist and same-side foot must oppose after retargeting (${opposition})`);
          assert.ok(recovery > .015, `${emotes[index].name}: the recovering foot still clears its planted partner`);
          action.stop();
        }
      } finally { mixer.stopAllAction(); mixer.uncacheRoot(root); model.dispose(); }
    });
  } finally { await vite.close(); }
});

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createServer } from 'vite';
import { observeHubMotionWork } from '../scripts/hub-motion-work-probe.mjs';

test('settled hub fades stop evaluating old tracks and actors retain independent playback', async t => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
  try {
    const { createHubCharacterMotion, hubMotionWeights } = await vite.ssrLoadModule('/src/game/hub/hubCharacterMotion.ts');
    const { prepareVillager } = await vite.ssrLoadModule('/src/game/characters/villagerModel.ts');
    const one = hubMotionWeights({ speed: 5.15, grounded: true });
    const two = hubMotionWeights({ speed: 0, grounded: true });
    assert.notEqual(one, two); assert.notEqual(one.weights, two.weights);
    assert.equal(one.weights.run, 1); assert.equal(two.weights.idle, 1);
    for (const female of [true, false]) await t.test(female ? 'Vesper' : 'Rook', async () => {
      const { scene } = await new GLTFLoader().parseAsync(await readFile(`tests/fixtures/villager-${female ? 'female' : 'male'}-rig.json`, 'utf8'), '');
      const models = [prepareVillager(scene, { female, fitted: !female }), prepareVillager(scene, { female, fitted: !female })];
      const observed = models.map(model => observeHubMotionWork(createHubCharacterMotion, model.root));
      const standingFoot = models[1].root.getObjectByName('foot_l').quaternion.clone();
      let now = 0, z = 0;
      const sample = (frames, speed, direction = 1, grounded = true, gesture) => {
        for (let frame = 0; frame < frames; frame++) {
          now += 1000 / 60; z += direction * speed / 60;
          observed[0].update(1 / 60, { speed, grounded, feet: [0, 0, z], yaw: 0 }, gesture, now);
        }
      };
      try {
        for (const speed of [.75, 2.45, 5.15]) sample(90, speed);
        sample(90, 5.15, -1);
        sample(60, 3, 1, false);
        for (const kind of ['talk', 'toss', 'catch']) sample(90, 0, 1, true, { kind, startedAt: now });
        sample(150, 0);
        observed[0].resetCounts(); sample(60, 0);
        const counts = observed[0].counts();
        for (const [name, row] of Object.entries(counts)) assert.equal(row.evaluations,
          name === 'hub-idle idle' ? row.tracks * 60 : 0, `${name} only evaluates if its settled pose is visible`);
        assert.ok(models[1].root.getObjectByName('foot_l').quaternion.equals(standingFoot), 'another actor is not advanced by the first actor');
        assert.equal(observed[1].actions.find(action => action.getClip().name === 'hub-idle idle').getEffectiveWeight(), 1);
        observed[0].resetCounts(); sample(90, 5.15);
        assert.ok(observed[0].counts()['hub-run run'].evaluations > 0, 'a completed fade can activate running again');
        observed[0].controller.reset(); observed[0].resetCounts(); sample(1, 0);
        for (const [name, row] of Object.entries(observed[0].counts())) assert.equal(row.evaluations,
          name === 'hub-idle idle' ? row.tracks : 0, 'reset clears the previous gait immediately');
      } finally { observed.forEach(observer => observer.dispose()); models.forEach(model => model.dispose()); }
    });
  } finally { await vite.close(); }
});

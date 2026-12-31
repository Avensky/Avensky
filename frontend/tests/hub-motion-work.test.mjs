import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createServer } from 'vite';
import { observeHubMotionWork } from '../scripts/hub-motion-work-probe.mjs';

test('settled hub fades stop evaluating old tracks and actors retain independent playback', async t => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } });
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
        const hero = models[0].root;
        const left = hero.getObjectByName('foot_l'), right = hero.getObjectByName('foot_r');
        const feet = [0, 0, z], presentation = { feet, yaw: Math.PI / 2 };
        // At +90 degrees screen right lies along world +Z. Use resolved feet,
        // leaving the snapshot's yaw stale as it would be after a mouse turn.
        for (const speed of [2.45, -5.15]) {
          const positions = [];
          for (let frame = 0; frame < 130; frame++) {
            feet[2] += speed / 60;
            observed[0].update(1 / 60, { speed: Math.abs(speed), grounded: true, yaw: 0, presentation });
            if (frame < 90) continue;
            const a = left.getWorldPosition(new Vector3()), b = right.getWorldPosition(new Vector3());
            assert.ok(a.x - b.x > .11, 'closing steps keep shoes apart');
            positions.push(a.x);
          }
          assert.ok(Math.max(...positions) - Math.min(...positions) > .19, 'feet move sideways during a strafe');
          assert.ok(Math.abs(hero.position.x) < .02, 'model sway stays within two centimetres');
        }
        for (let frame = 0; frame < 120; frame++) {
          presentation.yaw += .05;
          observed[0].update(1 / 60, { speed: 2.45, grounded: true, presentation });
        }
        assert.ok(left.quaternion.angleTo(standingFoot) < .001, 'a stationary turn settles both feet');
        observed[0].controller.reset(); observed[0].resetCounts(); sample(1, 0);
        for (const [name, row] of Object.entries(observed[0].counts())) assert.equal(row.evaluations,
          name === 'hub-idle idle' ? row.tracks : 0, 'reset clears the previous gait immediately');
      } finally { observed.forEach(observer => observer.dispose()); models.forEach(model => model.dispose()); }
    });
  } finally { await vite.close(); }
});

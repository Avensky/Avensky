#!/usr/bin/env node
// Deterministic CPU-work/pose audit using the shipped rig fixtures.
// node scripts/audit-hub-motion-work.mjs --baseline 4420679 --output report.json
// This measures actual interpolation calls, not elapsed time, rendering or FPS.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Group, Quaternion, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createServer } from 'vite';
import { HUB_MOTION_WORK_PHASES, motionEvaluationTotal, observeHubMotionWork, subtractMotionCounts } from './hub-motion-work-probe.mjs';

const frontend = fileURLToPath(new URL('../', import.meta.url)), repo = resolve(frontend, '..');
const option = name => { const at = process.argv.indexOf(name); return at < 0 ? undefined : process.argv[at + 1]; };
const baseline = option('--baseline') ?? '4420679', output = option('--output');
const motionPath = 'frontend/src/game/hub/hubCharacterMotion.ts';
const hash = value => createHash('sha256').update(value).digest('hex');
const baselineSource = execFileSync('git', ['show', `${baseline}:${motionPath}`], { cwd: repo, encoding: 'utf8' });
const candidateSource = await readFile(resolve(repo, motionPath), 'utf8');
const sharedPaths = ['frontend/src/game/characters/garageEmotes.ts', 'frontend/src/game/characters/villagerModel.ts',
  'frontend/src/game/hub/hubGait.ts', 'frontend/src/game/hub/hubMotionPresentation.ts'];
const sharedSourceSha256 = Object.fromEntries(await Promise.all(sharedPaths.map(async path => [path, hash(await readFile(resolve(repo, path)))])));
const vite = await createServer({ root: frontend, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error',
  plugins: [{ name: 'hub-motion-work-baseline', enforce: 'pre', transform(source, id) {
    if (id === resolve(repo, motionPath) + '?audit-baseline') return baselineSource;
  } }],
});
const results = [], fixtureSha256 = {};
try {
  const original = await vite.ssrLoadModule('/src/game/hub/hubCharacterMotion.ts?audit-baseline');
  const candidate = await vite.ssrLoadModule('/src/game/hub/hubCharacterMotion.ts');
  const { prepareVillager } = await vite.ssrLoadModule('/src/game/characters/villagerModel.ts');
  for (const female of [true, false]) {
    const fixture = `tests/fixtures/villager-${female ? 'female' : 'male'}-rig.json`;
    const source = await readFile(resolve(frontend, fixture), 'utf8');
    fixtureSha256[fixture] = hash(source);
    const { scene } = await new GLTFLoader().parseAsync(source, '');
    const models = [prepareVillager(scene, { female, fitted: !female, animateFace: true }),
      prepareVillager(scene, { female, fitted: !female, animateFace: true })];
    const observers = [observeHubMotionWork(original.createHubCharacterMotion, models[0].root),
      observeHubMotionWork(candidate.createHubCharacterMotion, models[1].root)];
    const parents = models.map(model => { const parent = new Group(); parent.add(model.root); return parent; });
    const joints = models.map(model => {
      const all = [model.root]; model.root.traverse(node => { if (node.isBone) all.push(node); }); return all;
    });
    assert.deepEqual(joints[0].map(node => node.name), joints[1].map(node => node.name));
    const left = new Vector3(), right = new Vector3(), leftRotation = new Quaternion(), rightRotation = new Quaternion();
    let maxPositionMeters = 0, maxAngleRadians = 0, positionAt, angleAt;
    let now = 0, z = 0, frames = 0;
    const phases = [];
    try {
      for (const phase of HUB_MOTION_WORK_PHASES) {
        if (phase.reset) observers.forEach(({ controller }) => controller.reset());
        const starts = observers.map(observer => observer.counts());
        let settledStarts;
        const gesture = phase.gesture ? { kind: phase.gesture, startedAt: now } : undefined;
        for (let frame = 0; frame < phase.frames; frame++) {
          if (frame === phase.frames - 60) settledStarts = observers.map(observer => observer.counts());
          now += 1000 / 60; z += (phase.direction ?? 1) * phase.speed / 60;
          const actor = { speed: phase.speed, grounded: phase.grounded ?? true, feet: [0, 0, z], yaw: 0 };
          parents.forEach(parent => { parent.position.z = z; parent.updateMatrixWorld(true); });
          observers.forEach(observer => observer.update(1 / 60, actor, gesture, now));
          for (let joint = 0; joint < joints[0].length; joint++) {
            joints[0][joint].getWorldPosition(left); joints[1][joint].getWorldPosition(right);
            const distance = left.distanceTo(right);
            joints[0][joint].getWorldQuaternion(leftRotation).normalize();
            joints[1][joint].getWorldQuaternion(rightRotation).normalize();
            const angle = leftRotation.angleTo(rightRotation);
            if (distance > maxPositionMeters) { maxPositionMeters = distance; positionAt = { phase: phase.name, frame, joint: joints[0][joint].name }; }
            if (angle > maxAngleRadians) { maxAngleRadians = angle; angleAt = { phase: phase.name, frame, joint: joints[0][joint].name }; }
          }
          for (const parent of parents) {
            assert.deepEqual(parent.position.toArray(), [0, 0, z], 'animation does not move the authoritative frame');
            assert.equal(parent.rotation.y, 0);
          }
          frames++;
        }
        const full = observers.map((observer, side) => subtractMotionCounts(observer.counts(), starts[side]));
        const settled = observers.map((observer, side) => subtractMotionCounts(observer.counts(), settledStarts[side]));
        phases.push({ name: phase.name, frames: phase.frames,
          baseline: { evaluations: motionEvaluationTotal(full[0]), clips: full[0], last60Frames: settled[0] },
          candidate: { evaluations: motionEvaluationTotal(full[1]), clips: full[1], last60Frames: settled[1] },
        });
      }
      const idle = phases.find(phase => phase.name === 'settled-idle');
      const lastIdle = idle.candidate.last60Frames;
      assert.equal(Object.entries(lastIdle).filter(([, row]) => row.evaluations > 0).length, 1);
      assert.ok(lastIdle['hub-idle idle'].evaluations > 0);
      assert.ok(motionEvaluationTotal(idle.baseline.last60Frames) > motionEvaluationTotal(lastIdle));
      assert.ok(maxPositionMeters < .00005, `position difference ${maxPositionMeters} m exceeds 0.05 mm`);
      assert.ok(maxAngleRadians < .0001, `rotation difference ${maxAngleRadians} rad exceeds 0.0001 rad`);
      results.push({ hero: female ? 'Vesper' : 'Rook', frames, jointCountIncludingRoot: joints[0].length,
        maxPositionMeters, maxAngleRadians, positionAt, angleAt,
        baselineEvaluations: phases.reduce((sum, phase) => sum + phase.baseline.evaluations, 0),
        candidateEvaluations: phases.reduce((sum, phase) => sum + phase.candidate.evaluations, 0), phases,
      });
    } finally { observers.forEach(observer => observer.dispose()); models.forEach(model => model.dispose()); }
  }
} finally { await vite.close(); }
const report = { baseline: execFileSync('git', ['rev-parse', baseline], { cwd: repo, encoding: 'utf8' }).trim(),
  candidate: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8' }).trim(), candidateState: 'working-tree', node: process.version,
  sourceSha256: { baseline: hash(baselineSource), candidate: hash(candidateSource) }, sharedSourceSha256, fixtureSha256,
  frameRate: 60, results,
  limits: ['Instrumented Three interpolant evaluation counts, not elapsed CPU time, GPU work or device FPS.',
    'Both sides use the same current preparation/retargeting code and shipped bone-axis fixtures; only hubCharacterMotion.ts is substituted from the baseline commit.',
    'Fixtures exercise both real rig hierarchies without licensed mesh or texture payloads. This is not rendered garment/hair approval or live multiplayer evidence.',
    'Position/rotation maxima compare every root and bone on every sampled frame. Appearance and animation recipes are unchanged.'],
};
if (output) { await mkdir(dirname(resolve(output)), { recursive: true }); await writeFile(output, JSON.stringify(report, null, 2) + '\n'); }
console.log(JSON.stringify({ baseline: report.baseline, sourceSha256: report.sourceSha256,
  results: results.map(({ hero, frames, baselineEvaluations, candidateEvaluations, maxPositionMeters, maxAngleRadians }) =>
    ({ hero, frames, baselineEvaluations, candidateEvaluations, maxPositionMeters, maxAngleRadians })) }, null, 2));

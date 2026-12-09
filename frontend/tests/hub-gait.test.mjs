import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { AnimationMixer, BufferGeometry, Float32BufferAttribute, Quaternion, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshBVH } from 'three-mesh-bvh';
import { createServer } from 'vite';
import { loadWardrobeGeometry } from '../scripts/load-wardrobe-geometry.mjs';
import { HUB_GAITS, gaitCycleDistance, sampleGaitFoot, sampleHubGait } from '../src/game/hub/hubGait.ts';

const clamp = value => Math.max(0, Math.min(1, value));
function segmentDistance(a, b, c, d) {
  const u = b.clone().sub(a), v = d.clone().sub(c), w = a.clone().sub(c);
  const aa = u.dot(u), bb = u.dot(v), cc = v.dot(v), dd = u.dot(w), ee = v.dot(w);
  const determinant = aa * cc - bb * bb;
  let s = determinant > 1e-10 ? clamp((bb * ee - cc * dd) / determinant) : 0;
  let t = (bb * s + ee) / cc;
  if (t < 0) { t = 0; s = clamp(-dd / aa); }
  else if (t > 1) { t = 1; s = clamp((bb - dd) / aa); }
  return a.clone().addScaledVector(u, s).distanceTo(c.clone().addScaledVector(v, t));
}
function posedSurface(mesh) {
  const vertices = mesh.geometry.getAttribute('position').count;
  const positions = new Float32BufferAttribute(new Float32Array(vertices * 3), 3);
  const point = new Vector3();
  for (let index = 0; index < vertices; ++index) {
    mesh.getVertexPosition(index, point).applyMatrix4(mesh.matrixWorld);
    positions.setXYZ(index, point.x, point.y, point.z);
  }
  const geometry = new BufferGeometry().setAttribute('position', positions);
  if (mesh.geometry.index) geometry.setIndex(mesh.geometry.index.clone());
  return new MeshBVH(geometry);
}
function disposeSource(root) {
  const geometries = new Set(), materials = new Set(), skeletons = new Set();
  root.traverse(object => {
    if (object.geometry) geometries.add(object.geometry);
    if (object.material) for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material);
    if (object.skeleton) skeletons.add(object.skeleton);
  });
  geometries.forEach(item => item.dispose()); materials.forEach(item => item.dispose()); skeletons.forEach(item => item.dispose());
}

test('stance contact matches resolved ground speed and swing has a separate recovery and foot roll', () => {
  for (const [kind, speed] of [['walk', 1.2], ['brisk', 2.45], ['run', 5.15]]) {
    const gait = HUB_GAITS[kind], cadence = speed / gaitCycleDistance(kind);
    let minimum = Infinity, maximum = -Infinity;
    for (let index = 0; index <= 40; ++index) {
      const phase = gait.contact * index / 41;
      const worldContact = sampleGaitFoot(phase, kind).forward + speed * phase / cadence;
      minimum = Math.min(minimum, worldContact); maximum = Math.max(maximum, worldContact);
    }
    assert.ok(maximum - minimum < 1e-10, `${kind}: the stance contact does not slide against matching world travel`);
    assert.ok(sampleGaitFoot(gait.contact * .95, kind).pitch > .25, 'the heel lifts for toe-off');
    assert.ok(sampleGaitFoot(gait.contact + (1 - gait.contact) * .5, kind).lift > .08, 'the recovery clears the floor');
    for (const channel of ['forward', 'lift', 'pitch']) {
      assert.ok(Math.abs(sampleGaitFoot(1 - 1e-6, kind)[channel] - sampleGaitFoot(0, kind)[channel]) < .0001, `${kind} ${channel} closes smoothly`);
    }
    let flight = 0;
    for (let index = 0; index < 1000; ++index) {
      if (!sampleGaitFoot(index / 1000, kind).contact && !sampleGaitFoot(index / 1000 + .5, kind).contact) ++flight;
    }
    assert.equal(flight > 0, kind === 'run', 'walk keeps support while running has a distinct flight interval');
  }
});

test('running pelvis passes through toe-off and landing without a height step', () => {
  const epsilon = 1e-6;
  for (const boundary of [0, HUB_GAITS.run.contact, .5, .5 + HUB_GAITS.run.contact]) {
    const before = sampleHubGait(boundary - epsilon, 'run');
    const after = sampleHubGait(boundary + epsilon, 'run');
    assert.ok(Math.abs(after.rise - before.rise) < .00001,
      `running stays continuous across phase ${boundary}; a hidden pelvis step cannot be repaired by clip interpolation`);
  }
});

test('opt-in pelvis and ball-joint tracks preserve every legacy emote track when absent', async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
  try {
    const { scene } = await new GLTFLoader().parseAsync(await readFile('tests/fixtures/villager-female-rig.json', 'utf8'), '');
    const { buildEmoteClips } = await vite.ssrLoadModule('/src/game/characters/garageEmotes.ts');
    const legacy = { id: 'legacy', name: 'legacy', duration: 1, keys: [[0, {}], [1, { torso: [.02, .03, 0] }]] };
    const [clip] = buildEmoteClips(scene, [legacy]);
    const joints = [scene, ...['spine_02', 'head', 'upperarm_l', 'lowerarm_l', 'hand_l', 'upperarm_r', 'lowerarm_r', 'hand_r', 'thigh_l', 'calf_l', 'foot_l', 'thigh_r', 'calf_r', 'foot_r'].map(name => scene.getObjectByName(name))];
    assert.deepEqual(clip.tracks.map(track => track.name).sort(), [...joints.map(joint => `${joint.uuid}.quaternion`), `${scene.uuid}.position`].sort());
    const [withPelvis] = buildEmoteClips(scene, [{ ...legacy, keys: [[0, {}], [1, { pelvis: [0, .1, 0] }]] }]);
    assert.deepEqual(withPelvis.tracks.map(track => track.name).sort(), [...clip.tracks.map(track => track.name), `${scene.getObjectByName('pelvis').uuid}.quaternion`].sort());
    const [withToes] = buildEmoteClips(scene, [{ ...legacy, keys: [[0, {}], [1, { toes: { l: -.3, r: -.2 } }]] }]);
    assert.deepEqual(withToes.tracks.map(track => track.name).sort(), [...clip.tracks.map(track => track.name), ...['l', 'r'].map(side => `${scene.getObjectByName(`ball_${side}`).uuid}.quaternion`)].sort());
  } finally { await vite.close(); }
});

test('actual hero bones keep hands outside leg capsules and the posed stock skirt through all grounded gaits', async t => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
  try {
    const { prepareVillager, applyVillagerLook } = await vite.ssrLoadModule('/src/game/characters/villagerModel.ts');
    const { characterLook } = await vite.ssrLoadModule('/src/game/characters/characterCatalog.ts');
    const { buildEmoteClips } = await vite.ssrLoadModule('/src/game/characters/garageEmotes.ts');
    const { createHubCharacterEmotes, measureHubGait, measureHubVaultRig } = await vite.ssrLoadModule('/src/game/hub/hubCharacterMotion.ts');
    for (const female of [true, false]) await t.test(female ? 'Vesper stock skirt' : 'Rook stock trousers', async t => {
      const path = female ? 'public/models/characters/villagers/villager-female/villager-female.portrait.glb' : 'public/models/characters/villagers/villager-male/villager-male.glb';
      const bytes = await readFile(path);
      if (bytes.subarray(0, 4).toString() !== 'glTF') return t.skip('Real hero asset is an LFS pointer; materialize the existing official GLB for surface clearance evidence.');
      const scene = await loadWardrobeGeometry(bytes), model = prepareVillager(scene, { female, fitted: !female });
      applyVillagerLook(model, characterLook({ id: female ? 'mara-vega' : 'jules-okafor', outfit: female ? 'shop-crew' : 'race-crew' }));
      const root = model.root, rig = measureHubGait(root);
      const clips = buildEmoteClips(root, createHubCharacterEmotes(rig, measureHubVaultRig(root))),
        mixer = new AnimationMixer(root);
      const point = name => root.getObjectByName(name).getWorldPosition(new Vector3());
      const skin = [];
      root.getObjectByName('CLOTH_BOTTOM_SKIRT')?.traverse(object => { if (object.isMesh && object.visible) skin.push(object); });
      if (female) assert.ok(skin.length > 0, 'surface clearance uses the actual stock skirt mesh');
      const ballRest = root.getObjectByName('ball_l').getWorldQuaternion(new Quaternion()).normalize();
      try {
        for (const kind of ['idle', 'walk', 'brisk', 'run', 'backWalk', 'backRun']) {
          const action = mixer.clipAction(clips.find(clip => clip.name === `hub-${kind} ${kind}`));
          action.play(); action.paused = true;
          let legGap = Infinity, skirtGap = Infinity, handSpan = 0, kneeFlex = 0, opposition = 0, skirtContact;
          const handsZ = [], feetZ = [];
          for (let frame = 0; frame < 48; ++frame) {
            action.time = frame / 48 * (kind === 'idle' ? 4.6 : 1); mixer.update(0); root.updateMatrixWorld(true);
            const surfaces = female ? skin.map(posedSurface) : [];
            for (const side of ['l', 'r']) {
              const wrist = point(`hand_${side}`), finger = point(`middle_03_${side}`);
              handSpan = Math.max(handSpan, Math.abs(wrist.x), Math.abs(finger.x));
              for (const leg of ['l', 'r']) {
                const hip = point(`thigh_${leg}`), knee = point(`calf_${leg}`), ankle = point(`foot_${leg}`);
                legGap = Math.min(legGap, segmentDistance(wrist, finger, hip, knee) - .035 - (female ? .075 : .085),
                  segmentDistance(wrist, finger, knee, ankle) - .035 - (female ? .055 : .065));
                const flex = Math.PI - hip.clone().sub(knee).angleTo(ankle.clone().sub(knee));
                kneeFlex = Math.max(kneeFlex, flex);
              }
              for (const surface of surfaces) for (let sample = 0; sample <= 6; ++sample) {
                const closest = surface.closestPointToPoint(wrist.clone().lerp(finger, sample / 6));
                if (closest.distance - .035 < skirtGap) skirtContact = { frame, side, wrist: wrist.toArray(), finger: finger.toArray(), surface: closest.point.toArray() };
                skirtGap = Math.min(skirtGap, closest.distance - .035);
              }
            }
            handsZ.push(point('hand_l').z); feetZ.push(point('foot_l').z);
            surfaces.forEach(surface => surface.geometry.dispose());
          }
          const avg = values => values.reduce((sum, value) => sum + value, 0) / values.length;
          const handMean = avg(handsZ), footMean = avg(feetZ);
          opposition = handsZ.reduce((sum, value, i) => sum + (value - handMean) * (feetZ[i] - footMean), 0) / handsZ.length;
          if (kind === 'idle') {
            t.diagnostic(JSON.stringify({ kind, legGap: +legGap.toFixed(4), skirtGap: female ? +skirtGap.toFixed(4) : null, maxHandAcross: +handSpan.toFixed(4) }));
            assert.ok(legGap >= .01, `standing hands stay clear of the leg capsules (${legGap})`);
            if (female) assert.ok(skirtGap >= .005, `standing hand capsule clears the stock skirt (${skirtGap})`);
            assert.ok(handSpan < .44, 'the standing pose keeps a bounded arm span');
            action.stop(); continue;
          }
          const gait = kind === 'backRun' ? 'run' : kind;
          const speed = gait === 'run' ? 5.15 : gait === 'brisk' ? 2.45 :
            gait === 'backWalk' ? 1.5 : 1.2;
          const cadence = speed / gaitCycleDistance(gait, rig.scale);
          const contacts = [];
          for (let index = 0; index <= 16; ++index) {
            const phase = HUB_GAITS[gait].contact * (.2 + .45 * index / 16);
            action.time = phase; mixer.update(0); root.updateMatrixWorld(true);
            contacts.push(point('foot_l').z + speed * phase / cadence);
          }
          const slip = Math.max(...contacts) - Math.min(...contacts);
          t.diagnostic(JSON.stringify({ kind, legGap: +legGap.toFixed(4), skirtGap: female ? +skirtGap.toFixed(4) : null,
            maxHandAcross: +handSpan.toFixed(4), kneeFlex: +kneeFlex.toFixed(3), contactSlip: +slip.toFixed(4), opposition: +opposition.toFixed(4), ...(skirtGap < 0 ? { skirtContact } : {}) }));
          assert.ok(legGap >= .01, `${kind} hand capsule clears both leg capsules by at least 1 cm (${legGap})`);
          if (female) assert.ok(skirtGap >= .005, `${kind} hand capsule clears the posed stock skirt (${skirtGap})`);
          assert.ok(handSpan < .44, `${kind} does not achieve clearance with oversized sideways wings`);
          assert.ok(kneeFlex > (gait === 'run' ? .9 : .55), `${kind} has knee flexion in recovery`);
          assert.ok(opposition < -.005, `${kind} arms oppose the same-side foot`);
          assert.ok(slip < .015, `${kind} planted ankle slides less than 1.5 cm over central stance (${slip})`);
          action.time = HUB_GAITS[gait].contact * .96; mixer.update(0); root.updateMatrixWorld(true);
          const ball = root.getObjectByName('ball_l').getWorldQuaternion(new Quaternion()).normalize();
          assert.ok(ball.angleTo(ballRest) < .035, 'toe-off bends the ball joint to keep the forefoot approximately flat');
          action.stop();
        }
        // Supplemental *dressed* QA only runs when the actual official GLB
        // is available. The lightweight fixture has no clothing triangles.
        // Keep this cheap by sampling just three meaningful phases per clip.
        // Diagnostics identify garment/hand intersections for visual review;
        // don't mislabel skeleton-only evidence as passed garment clearance.
        for (const kind of ['jumpTakeoff','jumpApex','jumpFall','jumpLand','vault','vaultHighFar']) {
          const clip = clips.find(item => item.name === `hub-${kind} ${kind}`);
          assert.ok(clip, `${kind} fits the loaded ${female ? 'female' : 'male'} avatar`);
          const action = mixer.clipAction(clip);
          action.play(); action.paused = true;
          let legGap = Infinity, skirtGap = Infinity, minForefoot = Infinity, maxForefoot = -Infinity;
          let overlap = null;
          for (const phase of [.16,.51,.86]) {
            action.time = phase * clip.duration;
            mixer.update(0); root.updateMatrixWorld(true);
            const surfaces = female ? skin.map(posedSurface) : [];
            for (const side of ['l','r']) {
              const wrist = point(`hand_${side}`), finger = point(`middle_03_${side}`);
              const toe = point(`ball_${side}`);
              minForefoot = Math.min(minForefoot, toe.y);
              maxForefoot = Math.max(maxForefoot, toe.y);
              assert.ok([...wrist.toArray(),...finger.toArray(),...toe.toArray()].every(Number.isFinite),
                `${kind}: fitted wrists and ankles must have finite world positions`);
              for (const leg of ['l','r']) {
                const hip = point(`thigh_${leg}`), knee = point(`calf_${leg}`), ankle = point(`foot_${leg}`);
                legGap = Math.min(legGap,
                  segmentDistance(wrist, finger, hip, knee) - .035 - (female ? .075 : .085),
                  segmentDistance(wrist, finger, knee, ankle) - .035 - (female ? .055 : .065));
              }
              for (const surface of surfaces) {
                for (const alpha of [0,.5,1]) {
                  const closest = surface.closestPointToPoint(wrist.clone().lerp(finger, alpha));
                  if (closest.distance - .035 < skirtGap) {
                    skirtGap = closest.distance - .035;
                    overlap = { phase, side, surface: closest.point.toArray() };
                  }
                }
              }
            }
            surfaces.forEach(surface => surface.geometry.dispose());
          }
          t.diagnostic(JSON.stringify({
            dressedMotion:kind, legGap:+legGap.toFixed(4),
            skirtGap:female ? +skirtGap.toFixed(4) : null,
            forefootRange:[+minForefoot.toFixed(4),+maxForefoot.toFixed(4)],
            ...(skirtGap<0 ? { garmentOverlap: overlap } : {}),
          }));
          action.stop();
        }
      } finally { mixer.stopAllAction(); mixer.uncacheRoot(root); model.dispose(); disposeSource(scene); }
    });
  } finally { await vite.close(); }
});

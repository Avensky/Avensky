import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { AnimationMixer, Box3, BufferGeometry, Float32BufferAttribute, Matrix4, Quaternion, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshBVH } from 'three-mesh-bvh';
import { createServer } from 'vite';
import { hubAuditRigs } from '../scripts/hub-audit-rigs.ts';
import { dressedRig } from './support/hub-dressed-rig.mjs';
import { DEFAULT_GAIT_RIG, HUB_GAITS, gaitCycleDistance, sampleGaitFoot, sampleHubGait } from '../src/game/hub/hubGait.ts';
import { fitRunning } from '../src/game/hub/fitRunning.ts';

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
// Use the real mixer and skinned triangles. Checking only the ankle or the
// hand at mid-stride misses the lining cutting through the moving hem.
function checkSkirtLayers(root, motion) {
  const outer = root.getObjectByName('CLOTH_BOTTOM_SKIRT');
  const inner = root.getObjectByName('CLOTH_UNDER_UNDERSKIRT');
  const source = [outer.geometry, inner.geometry];
  const compile = outer.material.onBeforeCompile, key = outer.material.customProgramCacheKey;
  const originalKey = outer.material.customProgramCacheKey();
  const vertexColors = outer.material.vertexColors, liningColors = inner.material.vertexColors;
  const relief = outer.material.normalScale.clone(), liningRelief = inner.material.normalScale.clone();
  const shoe = root.getObjectByName('CLOTH_FEET_SHOES');
  const identity = new Matrix4();
  let z = 0;
  for (const speed of [1.05, 2.45, 5.15, -1.35, -2.8, 0]) {
    for (let tick = 0; tick < 90; tick++) {
      z += speed / 60;
      motion.update(1 / 60, { grounded: true, speed: Math.abs(speed), yaw: 0, feet: [0, 0, z] });
      if (tick < 24 || tick % 5) continue;
      assert.ok(outer.visible && inner.visible);
      const [dress, lining, shoes] = [outer, inner, shoe].map(posedSurface);
      try {
        const pose = `${speed} m/s tick ${tick}`;
        if (speed === 2.45 || speed === 5.15) {
          for (const side of ['l', 'r']) {
            const wrist = root.getObjectByName('hand_' + side).getWorldPosition(new Vector3());
            const finger = root.getObjectByName('middle_03_' + side).getWorldPosition(new Vector3());
            for (let i = 0; i <= 6; i++) {
              const gap = dress.closestPointToPoint(wrist.clone().lerp(finger, i / 6)).distance - .035;
              assert.ok(gap >= .005, `hand ${side} clears the moving skirt at ${pose} (${gap})`);
            }
          }
        }
        lining.geometry.boundsTree = lining;
        shoes.geometry.boundsTree = shoes;
        assert.ok(!dress.intersectsGeometry(lining.geometry, identity), `two separate skirt layers at ${pose}`);
        assert.ok(!dress.intersectsGeometry(shoes.geometry, identity), `shoes inside the outer hem at ${pose}`);
        assert.ok(!lining.intersectsGeometry(shoes.geometry, identity), `shoes clear the lining at ${pose}`);
        for (const layer of [dress, lining]) layer.geometry.computeBoundingBox();
        // Check both ends of the silhouette, including the higher knee
        // and trailing heel at running speeds. The actor faces +Z.
        const frontReach = dress.geometry.boundingBox.max.z - root.position.z;
        const rearReach = root.position.z - dress.geometry.boundingBox.min.z;
        const running = Math.abs(speed) > 2.45;
        const frontLimit = running ? .94 : speed === 2.45 ? .78 : .66;
        assert.ok(frontReach < frontLimit, `front hem extends ${frontReach} m at ${pose}`);
        assert.ok(rearReach < (running ? .78 : .66), `rear hem extends ${rearReach} m at ${pose}`);
        const reveal = dress.geometry.boundingBox.min.y - lining.geometry.boundingBox.min.y;
        assert.ok(reveal > .025 && reveal < .12, `visible underskirt below the outer hem at ${pose} (${reveal})`);
      } finally {
        for (const layer of [dress, lining, shoes]) layer.geometry.dispose();
      }
    }
  }
  assert.notEqual(outer.geometry, source[0]);
  assert.notEqual(inner.geometry, source[1]);
  // Compare the inner and outer edges of the authored folds at each height.
  // A clearance clamp can pass the collision checks while flattening the hem.
  const { position, normal, tangent, color } = outer.geometry.attributes;
  const original = source[0].attributes.position;
  const radius = (p, i) => Math.hypot(p.getX(i), p.getZ(i) - .022);
  const depth = values => Math.max(...values) - Math.min(...values);
  for (const y of [.20, .25, .30, .35, .40, .45, .50]) {
    const before = [], after = [];
    for (let i = 0; i < original.count; ++i) {
      if (original.getY(i) < y || original.getY(i) >= y + .05) continue;
      before.push(radius(original, i));
      after.push(radius(position, i));
    }
    assert.ok(depth(after) >= .8 * depth(before), `retain the pleats at ${y} m`);
    assert.ok(Math.max(...after) > Math.max(...before), `flare the outer edge at ${y} m`);
  }
  assert.ok(outer.material.vertexColors && color.count === position.count);
  assert.equal(inner.material.vertexColors, liningColors);
  // The whole waistband must follow the original rig, including the dipped
  // edges that would otherwise fold through one another while backpedaling.
  for (let i = 0; i < original.count; ++i) {
    if (original.getY(i) < .95) continue;
    for (const key of ['skinIndex', 'skinWeight']) {
      for (let j = 0; j < 4; ++j) {
        assert.equal(outer.geometry.attributes[key].getComponent(i, j), source[0].attributes[key].getComponent(i, j));
      }
    }
  }
  // Inward shading on a stretched fold produces bright streaks even when
  // the layers never meet. Check every side down to the trim, including UV seams.
  const n = new Vector3(), along = new Vector3();
  const panels = new Set();
  for (let i = 0; i < position.count; ++i) {
    if (position.getY(i) > .92) continue;
    const x = position.getX(i), z = position.getZ(i) - .022;
    panels.add(Math.floor(Math.atan2(x, z) / (Math.PI / 4)));
    n.fromBufferAttribute(normal, i);
    along.fromBufferAttribute(tangent, i);
    assert.ok((n.x * x + n.z * z) / Math.hypot(x, z) > .8, 'pleat shading faces out');
    assert.ok(Math.abs(n.length() - 1) < 1e-5 && Math.abs(along.length() - 1) < 1e-5);
    assert.ok(Math.abs(n.dot(along)) < 1e-5, 'weave tangent follows the fitted surface');
    assert.equal(tangent.getW(i), source[0].attributes.tangent.getW(i));
  }
  assert.equal(panels.size, 8, 'the fitted fabric surrounds both legs');
  assert.ok(outer.material.normalScale.length() < relief.length());
  assert.deepEqual(inner.material.normalScale, liningRelief);
  assert.notEqual(outer.material.customProgramCacheKey(), originalKey);
  motion.reset();
  assert.equal(outer.material.onBeforeCompile, compile);
  assert.equal(outer.material.customProgramCacheKey, key);
  assert.equal(outer.material.vertexColors, vertexColors);
  assert.deepEqual(outer.material.normalScale, relief, 'restore the original cloth relief on handoff');
  assert.equal(outer.geometry, source[0], 'restore the authored dress for vehicle handoff');
  assert.equal(inner.geometry, source[1]);
}

function checkVaultRecovery(root, motion, female) {
  motion.reset();
  const dt = 1 / 60, hips = root.getObjectByName('pelvis');
  const rest = hips.position.clone(), origin = root.position.clone();
  const stand = { grounded: true, speed: 0, yaw: 0, feet: [0, 0, 0] };
  const vault = { ...stand, grounded: false, vaulting: true, vault_height: .89, vault_front: .59 };
  const identity = new Matrix4();
  const layers = female ? ['CLOTH_BOTTOM_SKIRT', 'CLOTH_UNDER_UNDERSKIRT'].map(n => root.getObjectByName(n)) : [];
  for (let tick = 0; tick < 70; tick++) {
    const y = 1.06 * Math.min(tick / 22, 1, (70 - tick) / 23);
    const z = 1.62 * clamp((tick - 22) / 25);
    const feet = [0, y, z];
    motion.update(dt, { ...vault, feet, presentation: { feet, yaw: 0 }, vault_progress: tick / 70 });
    assert.ok(root.position.distanceTo(origin) < 1e-5, 'vault leaves world travel to the server');
    if (!female || ![6, 9, 10, 11, 12, 14, 22, 34, 47, 60].includes(tick)) continue;
    const [dress, lining] = layers.map(posedSurface);
    try {
      const rail = new Box3(new Vector3(-1, .81 - y, .59 - z), new Vector3(1, .89 - y, .67 - z));
      lining.geometry.boundsTree = lining;
      assert.ok(!dress.intersectsGeometry(lining.geometry, identity), 'separate layers at tick ' + tick);
      for (const layer of [dress, lining])
        assert.ok(!layer.intersectsBox(rail, identity), 'cloth clears the bar at tick ' + tick);
    } finally { dress.geometry.dispose(); lining.geometry.dispose(); }
  }
  const landed = { ...stand, feet: [0, 0, 1.62] };
  for (let tick = 0; tick < 7; tick++) motion.update(dt, landed);
  assert.ok(hips.position.distanceTo(rest) > .04, 'knees take the landing load');
  for (let tick = 0; tick < 60; tick++) motion.update(dt, landed);
  assert.ok(hips.position.distanceTo(rest) < .0001, 'no accumulated crouch at idle');
  for (const interrupted of [{ ...vault, vault_progress: .2 }, { ...stand, swimming: true },
    { ...stand, climbing: true }, { ...stand, dead: true }, { ...stand, grounded: false }]) {
    motion.reset();
    motion.update(dt, { ...vault, vault_progress: .93 });
    motion.update(dt, interrupted);
    for (let tick = 0; tick < 7; tick++) motion.update(dt, stand);
    assert.ok(hips.position.distanceTo(rest) < .0001, 'interrupted vault cannot queue a landing');
  }
  motion.reset();
}

function checkSkirtStop(root, motion) {
  // Reproduce the run out from the 89 cm rail and brake on the lead leg.
  const dt = 1 / 60, identity = new Matrix4();
  const liner = root.getObjectByName('CLOTH_UNDER_UNDERSKIRT');
  const legs = root.getObjectByName('BODY_OUTFIT_CUT');
  const ramp = x => clamp(x) ** 2 * (3 - 2 * clamp(x));
  let z = 0;
  for (let tick = 0; tick <= 355; ++tick) {
    const t = tick * dt, v = tick - 174;
    const pace = v < 0 ? 2.45 + 2.7 * (ramp((t - .06) / .40) - ramp((t - 2.36) / .49))
      : 4.95 * (ramp((t - 4.15) / .51) - ramp((t - 5.53) / .40));
    z += pace * dt;
    const vaulting = v >= 0 && v < 70;
    const feet = [0, 0, z];
    motion.update(dt, { feet, yaw: 0, presentation: { feet, yaw: 0 }, speed: pace, grounded: !vaulting,
      vaulting, vault_progress: vaulting ? v / 70 : 0, vault_height: .89, vault_front: .59 });
    if (tick < 339) continue;
    const cloth = posedSurface(liner), body = posedSurface(legs);
    try {
      const hit = cloth.bvhcast(body, identity, { intersectsTriangles: (a, b) =>
        Math.min(a.a.y, a.b.y, a.c.y) < .79 && a.intersectsTriangle(b) });
      assert.ok(!hit, 'braking knee clears the lining at tick ' + tick);
    } finally { cloth.geometry.dispose(); body.geometry.dispose(); }
  }
  motion.reset();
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

test('forward jog and sprint fit the arms and free foot without changing either support track', () => {
  for (const pace of ['brisk', 'run']) {
    const { contact } = HUB_GAITS[pace];
    for (const runner of ['Dorian', 'Vesper']) {
      const rig = { ...DEFAULT_GAIT_RIG, runner };
      const skirt = { ...rig, skirtRoom: .068 };
      assert.deepEqual(fitRunning(0, pace, rig), fitRunning(1, pace, rig));
      const sample = fitRunning(.25, pace, rig);
      assert.notDeepEqual(sample.left, sampleHubGait(.25, pace, rig).left);
      assert.deepEqual(fitRunning(.25, pace, DEFAULT_GAIT_RIG), sampleHubGait(.25, pace));
      for (let i = 0; i < 64; ++i) {
        const phase = i / 64;
        const base = sampleHubGait(phase, pace, rig);
        const fitted = fitRunning(phase, pace, rig);
        const dressed = fitRunning(phase, pace, skirt);
        assert.deepEqual(dressed.pelvis, base.pelvis);
        assert.equal(fitted.rise, base.rise);
        assert.ok(Math.abs(fitted.head[0] + fitted.torso[0]) < .09, 'keep the gaze forward');
        for (const side of ['l', 'r']) {
          const p = (phase + (side === 'r' ? .5 : 0)) % 1;
          const foot = base.feet[side];
          assert.deepEqual(dressed.feet[side].slice(0, 3), foot.slice(0, 3));
          if (p <= contact) {
            assert.deepEqual(fitted.feet[side], foot);
            assert.deepEqual(dressed.feet[side], foot);
          } else if (p > contact + .1 && p < .7) {
            assert.ok(fitted.feet[side][4] > dressed.feet[side][4], 'limit the heel inside the lining');
          }
        }
      }
    }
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

test('dressed rigs keep hands clear of legs and stock garments throughout traversal', async t => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
  try {
    const { prepareVillager, applyVillagerLook } = await vite.ssrLoadModule('/src/game/characters/villagerModel.ts');
    const { characterLook } = await vite.ssrLoadModule('/src/game/characters/characterCatalog.ts');
    const { buildEmoteClips } = await vite.ssrLoadModule('/src/game/characters/garageEmotes.ts');
    const { createHubCharacterMotion, createHubCharacterEmotes, measureHubGait, measureHubVaultRig } = await vite.ssrLoadModule('/src/game/hub/hubCharacterMotion.ts');
    for (const asset of hubAuditRigs) await t.test(asset.name + ' dressed mesh', async t => {
      const scene = await dressedRig(t, asset);
      if (!scene) return;
      const female = asset.name === 'Vesper';
      const model = prepareVillager(scene, { female, fitted: !female });
      assert.equal(model.root.userData.animationRigName, asset.name);
      applyVillagerLook(model, characterLook({ id: female ? 'mara-vega' : 'jules-okafor', outfit: female ? 'shop-crew' : 'race-crew' }));
      const root = model.root, rig = measureHubGait(root);
      assert.equal(!!rig.walk, asset.name !== 'Rook', 'only Dorian and Vesper use the fitted walk');
      assert.equal(rig.runner, asset.name === 'Rook' ? undefined : asset.name);
      const clips = buildEmoteClips(root, createHubCharacterEmotes(rig, measureHubVaultRig(root))),
        mixer = new AnimationMixer(root);
      const point = name => root.getObjectByName(name).getWorldPosition(new Vector3());
      const skin = [];
      root.getObjectByName(asset.bottom)?.traverse(object => { if (object.isMesh && object.visible) skin.push(object); });
      assert.ok(skin.length > 0, 'surface clearance uses the actual stock garment mesh');
      const detailed = ['l', 'r'].flatMap(side => [
        'hand', 'foot', 'ball',
        ...['thumb', 'index', 'middle', 'ring', 'pinky'].flatMap(digit =>
          [1, 2, 3].map(part => `${digit}_0${part}`)),
      ].map(name => root.getObjectByName(`${name}_${side}`)));
      assert.ok(detailed.every(joint => joint?.isBone), 'all 36 distal joints exist on the dressed rig');
      const continuity = kind => {
        const previous = detailed.map(() => new Quaternion());
        let first = true;
        return () => {
          for (const [i, joint] of detailed.entries()) {
            const q = joint.quaternion;
            assert.ok(Math.abs(q.lengthSq() - 1) < .015, `${kind} ${joint.name} rotation is finite and normalized`);
            if (!first) assert.ok(previous[i].angleTo(q) < 1, `${kind} ${joint.name} snaps between samples`);
            previous[i].copy(q);
          }
          first = false;
        };
      };
      const ballRest = root.getObjectByName('ball_l').getWorldQuaternion(new Quaternion()).normalize();
      try {
        for (const kind of ['idle', 'walk', 'brisk', 'run', 'backWalk', 'backRun']) {
          const action = mixer.clipAction(clips.find(clip => clip.name === `hub-${kind} ${kind}`));
          action.play(); action.paused = true;
          let legGap = Infinity, garmentGap = Infinity, handSpan = 0, kneeFlex = 0, opposition = 0, garmentContact;
          const handsZ = [], feetZ = [], checkJoints = continuity(kind);
          for (let frame = 0; frame < 48; ++frame) {
            action.time = frame / 48 * (kind === 'idle' ? 4.6 : 1); mixer.update(0); root.updateMatrixWorld(true);
            checkJoints();
            const surfaces = skin.map(posedSurface);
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
                if (closest.distance - .035 < garmentGap) garmentContact = { frame, side, wrist: wrist.toArray(), finger: finger.toArray(), surface: closest.point.toArray() };
                garmentGap = Math.min(garmentGap, closest.distance - .035);
              }
            }
            handsZ.push(point('hand_l').z); feetZ.push(point('foot_l').z);
            surfaces.forEach(surface => surface.geometry.dispose());
          }
          const avg = values => values.reduce((sum, value) => sum + value, 0) / values.length;
          const handMean = avg(handsZ), footMean = avg(feetZ);
          opposition = handsZ.reduce((sum, value, i) => sum + (value - handMean) * (feetZ[i] - footMean), 0) / handsZ.length;
          if (kind === 'idle') {
            t.diagnostic(JSON.stringify({ kind, legGap: +legGap.toFixed(4), garmentGap: +garmentGap.toFixed(4), maxHandAcross: +handSpan.toFixed(4) }));
            assert.ok(legGap >= .01, `standing hands stay clear of the leg capsules (${legGap})`);
            assert.ok(garmentGap >= .005, `standing hand capsule clears the stock garment (${garmentGap})`);
            assert.ok(handSpan < .44, 'the standing pose keeps a bounded arm span');
            action.stop(); continue;
          }
          const gait = kind === 'backRun' ? 'run' : kind;
          const speed = gait === 'run' ? 5.15 : gait === 'brisk' ? 2.45 :
            gait === 'backWalk' ? 1.5 : 1.2;
          const cadence = speed / gaitCycleDistance(gait, rig);
          const fitted = gait === 'walk' && rig.walk;
          const contact = fitted ? .5 : HUB_GAITS[gait].contact;
          const contacts = [];
          for (let index = 0; index <= 16; ++index) {
            const phase = contact * (.2 + (fitted ? .4 : .45) * index / 16);
            action.time = phase; mixer.update(0); root.updateMatrixWorld(true);
            contacts.push(point('foot_l').z + speed * phase / cadence);
          }
          const slip = Math.max(...contacts) - Math.min(...contacts);
          t.diagnostic(JSON.stringify({ kind, legGap: +legGap.toFixed(4), garmentGap: +garmentGap.toFixed(4),
            maxHandAcross: +handSpan.toFixed(4), kneeFlex: +kneeFlex.toFixed(3), contactSlip: +slip.toFixed(4), opposition: +opposition.toFixed(4), ...(garmentGap < 0 ? { garmentContact } : {}) }));
          assert.ok(legGap >= .01, `${kind} hand capsule clears both leg capsules by at least 1 cm (${legGap})`);
          assert.ok(garmentGap >= .005, `${kind} hand capsule clears the posed stock garment (${garmentGap})`);
          assert.ok(handSpan < .44, `${kind} does not achieve clearance with oversized sideways wings`);
          assert.ok(kneeFlex > (gait === 'run' ? .9 : .55), `${kind} has knee flexion in recovery`);
          assert.ok(opposition < -.005, `${kind} arms oppose the same-side foot`);
          assert.ok(slip < .015, `${kind} planted ankle slides less than 1.5 cm over central stance (${slip})`);
          if (fitted) {
            // The heel rises before toe-off. Check the loaded ball through that roll.
            for (const side of ['l', 'r']) {
              const planted = [];
              for (let i = 0; i <= 34; i++) {
                const phase = (side === 'l' ? .12 : .62) + i / 100;
                action.time = phase; mixer.update(0); root.updateMatrixWorld(true);
                planted.push(point('ball_' + side).z + speed * phase / cadence);
              }
              const drift = Math.max(...planted) - Math.min(...planted);
              t.diagnostic(`walk forefoot drift ${side} ${(1000 * drift).toFixed(2)} mm`);
              assert.ok(drift < .015, `planted forefoot slides less than 1.5 cm through heel rise (${drift})`);
            }
          }
          action.time = contact * .96; mixer.update(0); root.updateMatrixWorld(true);
          const ball = root.getObjectByName('ball_l').getWorldQuaternion(new Quaternion()).normalize();
          assert.ok(ball.angleTo(ballRest) < .035, 'toe-off bends the ball joint to keep the forefoot approximately flat');
          action.stop();
        }
        // Sample the whole traversal, including the brief brace and recovery
        // where sparse midpoint checks missed hand penetration.
        for (const kind of ['jumpTakeoff', 'jumpRise', 'jumpApex', 'jumpFall', 'jumpLand', 'runningJump', 'pullUp',
          'vault', 'vaultLowFar', 'vaultHighNear', 'vaultHighFar',
          'climb', 'hang', 'shimmy', 'corner', 'swim', 'tread']) {
          const clip = clips.find(item => item.name === `hub-${kind} ${kind}`);
          assert.ok(clip, `${kind} fits the loaded ${female ? 'female' : 'male'} avatar`);
          const action = mixer.clipAction(clip);
          action.play(); action.paused = true;
          let legGap = Infinity, garmentGap = Infinity, minForefoot = Infinity, maxForefoot = -Infinity;
          let overlap = null;
          const checkJoints = continuity(kind);
          for (let frame = 0; frame <= 48; ++frame) {
            const phase = frame / 48;
            action.time = phase * clip.duration;
            mixer.update(0); root.updateMatrixWorld(true);
            checkJoints();
            if (kind === 'swim' || kind === 'tread') {
              // Same distance from the server's feet anchor as FLOAT_DEPTH in swimming.rs.
              const water = .79, head = point('head'), hips = point('pelvis');
              assert.ok(head.y > water + .045 && head.y < water + .32 && hips.y < water,
                `${kind}: head must clear the surface with hips submerged (head ${head.y}, hips ${hips.y})`);
              if (kind === 'swim') {
                assert.ok(head.z > hips.z + .36, 'stroke leans into the direction of travel');
                for (const side of ['l', 'r']) {
                  const ankle = point(`foot_${side}`);
                  assert.ok(ankle.z < hips.z - .45 && ankle.y < water, 'kick trails the hips underwater');
                }
              } else assert.ok(Math.abs(head.z - hips.z) < .25, 'treading stays upright');
            }
            const surfaces = skin.map(posedSurface);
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
                for (let sample = 0; sample <= 6; ++sample) {
                  const closest = surface.closestPointToPoint(wrist.clone().lerp(finger, sample / 6));
                  if (closest.distance - .035 < garmentGap) {
                    garmentGap = closest.distance - .035;
                    overlap = { phase, side, surface: closest.point.toArray() };
                  }
                }
              }
            }
            surfaces.forEach(surface => surface.geometry.dispose());
          }
          t.diagnostic(JSON.stringify({
            dressedMotion:kind, legGap:+legGap.toFixed(4),
            garmentGap:+garmentGap.toFixed(4),
            forefootRange:[+minForefoot.toFixed(4),+maxForefoot.toFixed(4)],
            ...(garmentGap<0 ? { garmentOverlap: overlap } : {}),
          }));
          assert.ok(legGap >= .01, `${kind}: hand intersects leg clearance (${legGap})`);
          assert.ok(garmentGap >= .005, `${kind}: hand intersects garment clearance (${garmentGap})`);
          action.stop();
        }
        // The final hand solve runs after clip blending. Sample its release
        // against the deformed garment at the hub's four-tick packet cadence.
        const motion = createHubCharacterMotion(root);
        try {
          if (female) checkSkirtLayers(root, motion);
          if (rig.runner) checkVaultRecovery(root, motion, female);
          if (female) checkSkirtStop(root, motion);
          for (const [height, front] of [[.835, .56], [.89, .59]]) {
            motion.reset();
            const check = continuity('vault brace');
            let shown = 0, gap = Infinity;
            for (let i = 0; i <= 20; ++i) {
              const tick = i - i % 4, rise = (height + .17) * tick / 22;
              shown += (rise - shown) * (1 - Math.exp(-16 / 60));
              motion.update(1 / 60, { grounded: false, speed: 0, feet: [0, rise, 0], yaw: 0,
                presentation: { feet: [0, shown, 0], yaw: 0 }, vaulting: true,
                vault_progress: tick / 70, vault_height: height, vault_front: front });
              check();
              for (const mesh of skin) {
                const surface = posedSurface(mesh);
                for (const side of ['l', 'r']) {
                  const wrist = point('hand_' + side), finger = point('middle_03_' + side);
                  for (let k = 0; k <= 6; ++k) {
                    const sample = wrist.clone().lerp(finger, k / 6);
                    gap = Math.min(gap, surface.closestPointToPoint(sample).distance - .035);
                  }
                }
                surface.geometry.dispose();
              }
            }
            assert.ok(gap >= .005, `vault at ${front} m intersects the posed garment (${gap})`);
          }
        } finally { motion.dispose(); }
      } finally { mixer.stopAllAction(); mixer.uncacheRoot(root); model.dispose(); disposeSource(scene); }
    });
  } finally { await vite.close(); }
});

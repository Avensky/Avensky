import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Group, Line3, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createServer } from 'vite';

// Match the seated reach of Rook's centimetre rig with the public skeleton.
// The unmodified fixture puts his knees 40–50 mm too low for this check.
async function seatedRook(prepareGarageCockpit, brz, live) {
  const { scene: root } = await new GLTFLoader().parseAsync(await readFile('tests/fixtures/villager-male-rig.json', 'utf8'), '');
  const rig = new Group(), frame = new Group();
  rig.userData.avenskyRig = 'rook-dorian-v1';
  rig.add(...root.children);
  rig.scale.setScalar(.01);
  rig.traverse(node => {
    node.position.multiplyScalar(100);
    // Shoulder height and headroom determine arm reach and seated hip height.
    if (node.name.startsWith('spine_')) node.position.multiplyScalar(.80);
    if (node.name.startsWith('neck_')) node.position.multiplyScalar(1.25);
    if (/^(lowerarm|hand|middle_metacarpal|middle_01)_[lr]$/.test(node.name)) node.position.multiplyScalar(.845);
  });
  for (const side of ['l', 'r']) {
    rig.getObjectByName('calf_' + side).position.setLength(40.1);
    const foot = rig.getObjectByName('foot_' + side);
    foot.position.setLength(43.7);
    const toe = foot.getWorldPosition(new Vector3()).add(new Vector3(side === 'l' ? .038 : -.023, -.071, .184));
    rig.getObjectByName('ball_' + side).position.copy(foot.worldToLocal(toe));
  }
  root.name = 'garage-villager-male';
  root.add(rig);
  const wheel = new Group();
  wheel.name = brz.steeringParts[0];
  frame.add(root, wheel);
  frame.position.set(10, 2, -4);
  frame.rotation.y = .85;
  frame.updateMatrixWorld(true);
  const station = live ? { ...brz, drivingSet: undefined } : brz;
  const cockpit = prepareGarageCockpit(frame, [], undefined, station)(root, new Group(), live);
  const point = name => frame.worldToLocal(root.getObjectByName(name).getWorldPosition(new Vector3()));
  return { cockpit, frame, root, point };
}

test('Rook clears the BRZ wheel and console while operating the controls', async t => {
  const vite = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true }, appType: 'custom', logLevel: 'error' });
  try {
    const { prepareGarageCockpit, sampleCockpitMotion } = await vite.ssrLoadModule('/src/game/preview/garageCockpit.ts');
    const { GARAGE_STATIONS: { brz } } = await vite.ssrLoadModule('/src/game/preview/garageStations.ts');
    const { createGaragePedalRig } = await vite.ssrLoadModule('/src/game/preview/garagePedalRig.ts');
    const { prepareDriverPedals } = await vite.ssrLoadModule('/src/vehicles/drivers/driverPedals.ts');
    const { applyBrzWheelCenter, brzWheelScale, brzWheelLift } = await vite.ssrLoadModule('/src/vehicles/cockpit/brzWheelFit.ts');
    const { BRZ_NEUTRAL_KNOB } = await vite.ssrLoadModule('/src/vehicles/cockpit/brzGearLever.ts');
    const pads = createGaragePedalRig(new Group(), new Vector3(...brz.pedals), brz.drivingSet);
    t.after(() => pads.dispose());
    const axis = new Vector3(0, brz.tilt, -1).normalize();

    function clearRim(point, lift, label) {
      const center = applyBrzWheelCenter(new Vector3(), lift), scale = brzWheelScale(lift);
      for (const side of ['l', 'r']) {
        const shin = new Line3(point('calf_' + side), point('foot_' + side));
        // The upper shin crosses the lower arc well ahead of the knee joint.
        // Allow 60 mm for the clothed leg and 12 mm for the stock rim tube.
        let gap = Infinity;
        for (let i = 0; i <= 20; i++) {
          const offset = shin.at(i / 50, new Vector3()).sub(center);
          const depth = offset.dot(axis), radius = offset.projectOnPlane(axis).length();
          gap = Math.min(gap, Math.hypot(depth, radius - scale * brz.radius));
        }
        assert.ok(gap > .060 + .012 * scale, `${label} ${side} knee crowds the rim at ${gap.toFixed(3)} m`);
      }
    }

    await t.test('garage pedal strokes keep the soles planted below the rim', async t => {
      const { cockpit, point } = await seatedRook(prepareGarageCockpit, brz, false);
      t.after(() => cockpit.stop());
      for (const id of ['drive-gas', 'drive-brake', 'drive-clutch', 'drive-race-start', 'drive-drift']) {
        for (let i = 0; i <= 40; i++) {
          const phase = i / 40, pose = sampleCockpitMotion(id, phase);
          cockpit.sample(id, phase);
          clearRim(point, 0, `${id} ${phase}`);
          const sole = side => point('ball_' + side).add(new Vector3(0, -.012, 0));
          assert.ok(sole('l').distanceTo(pads.clutch(pose.clutch)) < .004, 'left shoe follows clutch');
          if (pose.brakeFoot === 0 || pose.brakeFoot === 1) {
            const pad = pose.brakeFoot ? pads.brake(pose.brake) : pads.throttle(pose.throttle);
            assert.ok(sole('r').distanceTo(pad) < .004, 'right shoe follows throttle and brake');
          }
        }
      }
    });

    await t.test('garage turns and control reaches keep the sleeves clear of both knees', async t => {
      const { cockpit, point } = await seatedRook(prepareGarageCockpit, brz, false);
      t.after(() => cockpit.stop());
      for (const id of ['199', '200', 'drive-honk', 'drive-ignition', 'drive-signals', 'drive-cruise', 'drive-drift']) {
        for (let i = 0; i <= 40; i++) {
          cockpit.sample(id, i / 40);
          const knees = [point('calf_l'), point('calf_r')];
          for (const side of ['l', 'r']) {
            const arm = new Line3(point('lowerarm_' + side), point('hand_' + side));
            // Allow for the fitted cuff and jeans at the bend of the knee.
            for (const knee of knees) {
              const gap = arm.closestPointToPoint(knee, true, new Vector3()).distanceTo(knee);
              assert.ok(gap > .094, `${id} ${i / 40} ${side} sleeve crowds a knee at ${gap.toFixed(3)} m`);
            }
          }
        }
      }
    });

    await t.test('the knees clear the rim through pedal transfers at both trim limits', async t => {
      const { cockpit, frame, root, point } = await seatedRook(prepareGarageCockpit, brz, true);
      cockpit.sample(null, 0, undefined, undefined, false);
      root.updateWorldMatrix(true, true);
      const pedals = prepareDriverPedals(root, frame, 'rook-pedals');
      t.after(() => { pedals.dispose(); cockpit.stop(); });
      const rest = { throttle: 0, brake: 0, brakeFoot: 0, clutchReach: 0, clutch: 0 };
      for (let i = 0; i <= 20; i++) {
        const amount = i / 20;
        for (const inputs of [{ throttle: amount }, { brakeFoot: amount }, { brakeFoot: 1, brake: amount },
          { clutchReach: amount }, { clutchReach: 1, clutch: amount }]) {
          const pose = { ...rest, ...inputs };
          pedals.update(pose, true);
          for (const lift of [0, brzWheelLift(.994, -25), brzWheelLift(1.034), brzWheelLift(1.034, 25)]) {
            clearRim(point, lift, `${JSON.stringify(inputs)} lift ${lift.toFixed(3)}`);
          }
          // Rook's shoe tips sit ahead of the ball markers. Allow for ankle pitch.
          if (pose.clutchReach === 0 || pose.clutchReach === 1) {
            const pad = pose.clutchReach ? pads.clutch(pose.clutch) : new Vector3(.577, .248, .803);
            const sole = point('ball_l').add(new Vector3(-.036, -.006, .036));
            assert.ok(sole.distanceTo(pad) < .010, 'left shoe follows footrest and clutch');
          }
          if (pose.brakeFoot === 0 || pose.brakeFoot === 1) {
            const pad = pose.brakeFoot ? pads.brake(pose.brake) : pads.throttle(pose.throttle);
            const sole = point('ball_r').add(new Vector3(.022, -.006, .035));
            assert.ok(sole.distanceTo(pad) < .010, 'right shoe follows throttle and brake');
          }
        }
      }
    });

    await t.test('garage shifts keep the right sleeve above the parking brake and fingers on the knob', async t => {
      const { cockpit, frame, point } = await seatedRook(prepareGarageCockpit, brz, false);
      t.after(() => cockpit.stop());
      // The BRZ parking brake runs diagonally across the driver's path to the knob.
      const brake = new Line3(new Vector3(.081, .439, -.099), new Vector3(.081, .512, .140));
      // Read the moving knob from the model-free preview shifter.
      let knob;
      frame.getObjectByName('garage-preview-shifter').traverse(node => {
        if (node.geometry?.type === 'SphereGeometry') knob = node;
      });
      for (const id of ['drive-shift-up', 'drive-shift-down', 'drive-clutch', 'drive-race-start']) {
        for (let i = 0; i <= 40; i++) {
          const phase = i / 40;
          cockpit.sample(id, phase);
          const arm = new Line3(point('lowerarm_r'), point('hand_r'));
          // Sample the forearm, including the cuff behind the wrist.
          for (let j = 0; j <= 20; j++) {
            const p = arm.at(j / 20, new Vector3());
            const gap = brake.closestPointToPoint(p, true, new Vector3()).distanceTo(p);
            assert.ok(gap > .075, `${id} ${phase} sleeve crowds parking brake at ${gap.toFixed(3)} m`);
          }
          if (sampleCockpitMotion(id, phase).reachControl === 1) {
            const target = frame.worldToLocal(knob.getWorldPosition(new Vector3()));
            assert.ok(target.distanceTo(new Vector3(...BRZ_NEUTRAL_KNOB)) < .060, 'shifter stays at the BRZ gate');
            assert.ok(point('middle_01_r').distanceTo(target) < .060, 'hand follows the moving knob');
          }
        }
      }
    });
  } finally { await vite.close(); }
});

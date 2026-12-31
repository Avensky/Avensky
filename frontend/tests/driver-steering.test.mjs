import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { Group, Line3, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createServer } from 'vite';
import assert from 'node:assert/strict';
import { advanceDriverSteering, driverPalmGrip, sampleDriverSteering, releaseDriverSteering, driverSteeringAngle } from '../src/vehicles/drivers/driverSteering.ts';

test('one-handed steering follows the wheel then rolls the palm continuously through either lock', () => {
  for (const sign of [-1, 1]) {
    let previous = driverPalmGrip(0);
    for (let i = 1; i <= 360; i++) {
      const steer = sign * i / 360, pose = driverPalmGrip(steer);
      assert.equal(pose.release, 0);
      assert.ok(Math.abs(pose.angle) > Math.abs(previous.angle));
      assert.ok(Math.abs(previous.angle - pose.angle) < .007 && pose.roll - previous.roll < .006);
      if (i <= 60) {
        assert.equal(pose.angle, driverSteeringAngle(steer));
        assert.equal(pose.roll, 0);
      } else assert.ok(pose.roll > previous.roll && Math.abs(pose.angle) < Math.abs(driverSteeringAngle(steer)));
      previous = pose;
    }
    assert.ok(Math.abs(previous.angle) < Math.PI / 3);
    assert.equal(previous.roll, Math.PI / 3);
    assert.deepEqual(driverPalmGrip(sign * 10), previous);
  }
  assert.deepEqual(driverPalmGrip(NaN), driverPalmGrip(0));
});

test('visual steering eases both directions without changing authoritative input or depending on frame rate', () => {
  const values = [30, 60, 120].map(hz => {
    const state = { value: 0, velocity: 0 };
    const input = { steer: 1 };
    for (let i = 0; i < hz / 2; i++) advanceDriverSteering(state, input.steer, 1 / hz);
    assert(state.value > .99 && state.value < 1);
    assert.equal(input.steer, 1);
    const before = state.value;
    advanceDriverSteering(state, -1, 1 / hz);
    assert(state.value > .8 && state.value <= before, 'a reversal does not teleport the wheel across center');
    for (let i = 1; i < hz / 2; i++) advanceDriverSteering(state, -1, 1 / hz);
    assert(state.value < -.98 && state.value > -1);
    return state.value;
  });
  values.forEach(value => assert(Math.abs(value - values[0]) < 1e-10));
  assert.equal(driverSteeringAngle(1), -3 * Math.PI / 4);
  assert.equal(driverSteeringAngle(-1), 3 * Math.PI / 4);
});

test('hands and wheel share a single frame sample and vehicle/session changes discard the old turn', () => {
  const actor = 'steering-frame-test';
  try {
    assert.equal(sampleDriverSteering(actor, 'brz', 1, 4), 0);
    const wheel = sampleDriverSteering(actor, 'brz', 1, 4 + 1 / 60);
    assert(wheel > 0 && wheel < .1);
    assert.equal(sampleDriverSteering(actor, 'SCION_FR-S', -1, 4 + 1 / 60), wheel, 'same visual frame has exactly one angle');
    assert.equal(sampleDriverSteering(actor, 'ae86', 1, 5), 0);
    assert.equal(sampleDriverSteering(actor, 'brz', 1, 6), 0);
    assert(sampleDriverSteering(actor, 'brz', 1, 6.1) > 0);
    releaseDriverSteering(actor, 'brz');
    assert.equal(sampleDriverSteering(actor, 'brz', -1, 7), 0);
    assert.equal(sampleDriverSteering(actor, 'brz', -1, 1), 0, 'a replacement render clock begins neutral');
  } finally { releaseDriverSteering(actor, 'brz'); }
});

test('Rook keeps a hand on the BRZ rim and both forearms clear of raised knees', async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true }, appType: 'custom', logLevel: 'error' });
  let cockpit, steering, pedals;
  try {
    const { prepareGarageCockpit } = await vite.ssrLoadModule('/src/game/preview/garageCockpit.ts');
    const { GARAGE_STATIONS: { brz } } = await vite.ssrLoadModule('/src/game/preview/garageStations.ts');
    const { prepareDriverSteeringPose } = await vite.ssrLoadModule('/src/vehicles/drivers/driverSteeringPose.ts');
    const { prepareDriverPedals } = await vite.ssrLoadModule('/src/vehicles/drivers/driverPedals.ts');
    const { BRZ_NEUTRAL_KNOB } = await vite.ssrLoadModule('/src/vehicles/cockpit/brzGearLever.ts');
    const { applyBrzWheelCenter, brzWheelScale } = await vite.ssrLoadModule('/src/vehicles/cockpit/brzWheelFit.ts');

    // Exercise the centimetre armature with the public skeleton fixture.
    const { scene: root } = await new GLTFLoader().parseAsync(await readFile('tests/fixtures/villager-male-rig.json', 'utf8'), '');
    const rig = new Group(), frame = new Group();
    rig.userData.avenskyRig = 'rook-dorian-v1';
    rig.add(...root.children);
    rig.traverse(node => node.position.multiplyScalar(100));
    rig.scale.setScalar(.01);
    root.add(rig);
    root.name = 'garage-villager-male';
    frame.add(root);
    frame.position.set(10, 2, -4);
    frame.rotation.y = .85;
    frame.updateMatrixWorld(true);
    const station = { ...brz, drivingSet: undefined };
    cockpit = prepareGarageCockpit(frame, [], undefined, station)(root, new Group(), true);
    cockpit.sample(null, 0, undefined, undefined, false);
    root.updateWorldMatrix(true, true);
    steering = prepareDriverSteeringPose(root, frame, station);
    pedals = prepareDriverPedals(root, frame, 'rook-wheel');
    const point = name => frame.worldToLocal(root.getObjectByName(name).getWorldPosition(new Vector3()));
    const center = new Vector3(...brz.rim), up = new Vector3(0, 1, brz.tilt).normalize();
    const axis = up.clone().cross(new Vector3(1, 0, 0));
    const knob = new Vector3(...BRZ_NEUTRAL_KNOB);
    const lever = { left: 0, forward: 0, pull: 0, brakeGrip: 0, knobStyle: 0, windowRest: 0, reach: 1 };
    for (const inputs of [{}, { throttle: 1 }, { brakeFoot: 1, brake: 1 }, { clutchReach: .5 }, { clutchReach: 1, clutch: 1 }]) {
      const shifting = Boolean(inputs.clutchReach);
      pedals.update({ clutchReach: 0, clutch: 0, throttle: 0, brakeFoot: 0, brake: 0, ...inputs }, true);
      const knees = [point('calf_l'), point('calf_r')];
      for (const lift of [0, .028, .078]) {
        applyBrzWheelCenter(center, lift);
        const radius = brz.radius * brzWheelScale(lift);
        for (let i = -50; i <= 50; i++) {
          steering.update(i / 50, shifting ? lever : undefined, shifting ? knob : undefined, lift);
          let contacts = 0;
          for (const side of ['l', 'r']) {
            const forearm = new Line3(point('lowerarm_' + side), point('hand_' + side));
            for (const knee of knees) {
              const closest = forearm.closestPointToPoint(knee, true, new Vector3());
              assert.ok(closest.distanceTo(knee) > .10, `${side} forearm crowds a knee at steer ${i / 50}`);
            }
            if (side === 'r' && shifting) continue;
            const offset = point('middle_01_' + side).sub(center);
            const depth = offset.dot(axis);
            const clearance = Math.hypot(depth, offset.projectOnPlane(axis).length() - radius);
            if (Math.abs(clearance - .036) < .004) contacts++;
            if (i === 0) assert.ok(offset.dot(up) > (lift ? .02 : .05), 'neutral grip stays on the upper rim');
          }
          assert.ok(contacts > 0, 'one hand holds the rim through each regrip');
        }
      }
    }
  } finally { steering?.dispose(); pedals?.dispose(); cockpit?.stop(); await vite.close(); }
});

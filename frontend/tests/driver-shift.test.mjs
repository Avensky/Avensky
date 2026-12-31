import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Box3, BoxGeometry, BufferGeometry, Group, InterleavedBuffer, InterleavedBufferAttribute, Matrix4, Mesh, Quaternion, Ray, Triangle, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createServer } from 'vite';
import { createDriverShift } from '../src/vehicles/drivers/driverShift.ts';

const input = { gear: 2, throttle: 1, brake: 0, delta: .05, automatic: false, reducedMotion: false };

test('automatic assist and manual shifts cross the H with clutch down, then return the foot to its rest', () => {
  const slots = new Map([[-1,[1.85,1]], [0,[0,0]], [1,[1,1]], [2,[1,-1]], [3,[0,1]], [4,[0,-1]], [5,[-1,1]], [6,[-1,-1]]]);
  for (const automatic of [false,true]) for (const hz of [15,30,60,120]) {
    const shift = createDriverShift();
    const sample = gear => shift({...input, automatic, gear, speedKph: 42, delta: 1 / hz});
    let pose = sample(2);
    assert.deepEqual([pose.left, pose.forward, pose.reach, pose.clutchReach, pose.clutch], [1,-1,1,0,0]);
    for (const gear of [3,4,5,6,3,2,1,0,-1,1]) {
      const [x,z] = slots.get(gear), start = pose.left;
      let lifted = false, pressed = false, crossed = false, released = false;
      for (let i = 0; i < hz; i++) {
        pose = sample(gear);
        assert.equal(pose.reach, 1);
        if (pose.clutchReach > 0 && pose.clutchReach < 1) {
          assert.equal(pose.clutch, 0, 'no pedal travel while the foot moves sideways');
          if (!pressed) lifted = true;
          else released = true;
        }
        if (pose.clutch === 1) pressed = true;
        if (pose.left !== start && pose.left !== x) {
          assert.equal(pose.forward, 0, 'never cut diagonally through a gear');
          assert.equal(pose.clutch, 1);
          assert.equal(pose.throttle, 0);
          crossed = true;
        }
        if (pose.forward !== 0 && Math.abs(pose.forward) < 1) {
          assert.equal(pose.clutch, 1, 'keep clutch down through engagement');
          assert.equal(pose.throttle, 0);
        }
      }
      assert(lifted && pressed && released);
      if (start !== x) assert(crossed, 'visible cross-gate frame at ' + hz + ' Hz');
      assert.deepEqual([pose.left,pose.forward,pose.clutchReach,pose.clutch,pose.throttle], [x,z,0,0,1]);
    }
  }
});

test('gas lifts before the stick moves and returns progressively through the clutch bite at 15–120 Hz', () => {
  for (const gear of [1, 3]) {
    let reference;
    for (const automatic of [false, true]) for (const hz of [15, 30, 60, 120]) {
      const shift = createDriverShift();
      const drive = { ...input, automatic, speedKph: 45, delta: 1 / hz };
      shift(drive);
      const samples = [];
      let previous = 0, overlap = 0;
      for (let i = 1; i <= hz; i++) {
        const { clutch, clutchReach, throttle, forward } = shift({ ...drive, gear });
        if (i === hz / 15) {
          assert.equal(forward, -1);
          assert(throttle > .4 && throttle < .85, 'a low frame rate still shows the gas lifting');
        }
        if (clutch === 1) assert.equal(throttle, 0);
        if (forward === 1) {
          assert(throttle >= previous && throttle <= 1 - clutch + 1e-9);
          if (clutch > 0 && throttle > 0) overlap++;
          previous = throttle;
        }
        if (i % (hz / 15) === 0) samples.push([clutchReach, clutch, throttle].map(n => Math.round(n * 1e6)));
      }
      assert(overlap >= 3, 'several frames of gas take-up before full clutch release');
      reference ??= samples;
      assert.deepEqual(samples, reference, 'the same pedal positions at matching timestamps');
    }
  }
});

test('releasing gas during take-up cancels the press and a second shift starts from the visible pedals', () => {
  for (const automatic of [false, true]) {
    const shift = createDriverShift();
    const frame = (throttle, gear = 3, delta = 1 / 60) => shift({ ...input, automatic, gear, throttle, delta });
    frame(1, 2);
    for (let i = 0; i < 36; i++) frame(1);
    const mid = { ...frame(1, 3, 0) };
    assert(mid.clutch > .4 && mid.clutch < .7 && mid.throttle > .15 && mid.throttle < .4);
    const easing = frame(0).throttle;
    assert(easing > 0 && easing < mid.throttle);
    for (let i = 0; i < 12; i++) assert(frame(0).throttle <= easing);
    assert.equal(frame(0).throttle, 0);
    const pressing = { ...frame(1) };
    assert(pressing.throttle > 0 && pressing.throttle < .2);
    assert.deepEqual(frame(0, 4, 0), pressing);
    assert.equal(frame(0, 4, .1).throttle, 0);
  }
});

test('a new ratio during a shift restarts from the moving knob without a diagonal shortcut', () => {
  const shift = createDriverShift();
  const sample = (gear, delta = .05) => shift({...input, gear, delta, automatic:true});
  sample(2);
  for (let i = 0; i < 6; i++) sample(3);
  const before = {...sample(3,0)};
  assert(before.left > 0 && before.left < 1 && before.forward === 0);
  assert.deepEqual(sample(5,0),before);
  for (let i = 0; i < 12; i++) {
    const pose = sample(5);
    if (pose.left !== -1) assert.equal(pose.forward,0);
  }
  const end = sample(5);
  assert.deepEqual([end.left,end.forward],[-1,1]);
});

test('mode changes alone do not start a shift, and stale or reduced motion bypasses the stroke', () => {
  const shift = createDriverShift();
  const sample = (override = {}) => shift({ ...input, ...override });
  sample();
  const auto = sample({automatic: true});
  assert.deepEqual([auto.left, auto.forward, auto.reach, auto.clutchReach], [1,-1,1,0]);
  const reverse = sample({gear: -1, reducedMotion: true});
  assert(reverse.left > 1 && reverse.forward === 1 && reverse.reach === 1);
  const neutral = sample({gear: 0, reducedMotion: true});
  assert.equal(neutral.left + neutral.forward, 0);
  const transfer = sample({brake: .7});
  assert.equal(transfer.throttle + transfer.brake, 0);
  assert.equal(sample({brake: .7}).brake, .7);
  assert.equal(shift().reach, 0);
  assert.equal(sample({gear: 1}).reach, 1);
  for (const gear of [null, NaN, 7, -2, 1.5]) {
    const stale = sample({gear});
    assert.deepEqual([stale.clutch, stale.clutchReach, stale.left, stale.forward], [0,0,0,0]);
  }
  assert.equal(sample({gear: 1, automatic: true, throttle: -1, delta: .1}).brake, 1);
  assert.equal(sample({gear: -1, automatic: true, throttle: -1, delta: .1, reducedMotion: true}).throttle, 1);
});

test('the right hand starts on the knob and stays there through turns, braking and console looks', () => {
  for (const automatic of [false, true]) for (const hz of [30, 60, 120]) {
    const shift = createDriverShift();
    const drive = (seconds, extra = {}, steer = 0) => {
      let pose;
      for (let i = 0; i < seconds * hz; i++) pose = shift({ ...input, delta: 1 / hz, automatic, speedKph: 52, ...extra }, steer);
      return pose;
    };
    const rest = drive(1 / hz);
    assert.deepEqual([rest.reach, rest.brakeGrip, rest.pull, rest.clutch, rest.knobStyle], [1, 0, 0, 0, 0]);
    const styles = new Set();
    for (let i = 0; i < 21 * hz; ++i) {
      const previous = rest.knobStyle;
      drive(1 / hz);
      assert.equal(rest.reach, 1);
      assert.ok(Math.abs(rest.knobStyle - previous) < 2.3 / hz);
      if (Number.isInteger(rest.knobStyle)) styles.add(rest.knobStyle);
    }
    assert.deepEqual([...styles], [0, 1, -1]);
    for (let i = 0; i < hz * 5; i++) assert.equal(drive(1 / hz).reach, 1, 'no timed return to the wheel');
    for (const turn of [.1, .8, 1, -.7, -1]) assert.equal(drive(.3, {}, turn).reach, 1);
    assert.equal(drive(5).reach, 1);
    assert.equal(drive(.3, { brake: 1 }).reach, 1);
    for (const speedKph of [0, 3, 13]) assert.equal(drive(1, { speedKph, throttle: 0 }).reach, 1);
    for (let i = 0; i < hz / 3; i++) shift({ ...input, automatic, speedKph: 0, delta: 1 / hz }, 0, false, -.6);
    assert.equal(rest.reach, 1, 'looking down at the console keeps the arm clear');
    assert.equal(drive(1).reach, 1);
    assert.equal(drive(.4, { speedKph: null }).reach, 1, 'a missing reading does not replace the live pose');
    assert.equal(drive(5, { reducedMotion: true }).reach, 1);
    assert.equal(rest.knobStyle, 0);
    assert.equal(drive(5, { gear: -1 }).reach, 1);
    assert.equal(drive(5, { gear: 0 }).reach, 1);
    assert.equal(shift().reach, 0, 'leaving the live driver view restores both hands');
    const parked = shift({ ...input, automatic, gear: 0, speedKph: 0, delta: 0, parking: 1 });
    assert.deepEqual([parked.reach, parked.pull, parked.brakeGrip], [1, 1, 0]);
  }
});

test('the right hand stays on the knob through a straight shift, then transfers to the parking brake', () => {
  for (const hz of [30, 60, 120]) {
    const shift = createDriverShift();
    const drive = (gear, handbrake = 0) => shift({ ...input, gear, handbrake, delta: 1 / hz, speedKph: 44 });
    for (let i = 0; i < hz * 7; i++) drive(2);
    assert.equal(drive(2).knobStyle, 1);
    for (let i = 1; i <= hz; i++) {
      const pose = drive(3);
      assert.equal(pose.reach, 1, 'no rebound toward the wheel during the shift');
      if (i / hz >= .13 && i / hz <= .30) assert.equal(pose.knobStyle, 0);
    }
    for (let i = 1; i <= hz / 2; i++) {
      const pose = drive(3, 1);
      assert.equal(pose.reach, 1);
      if (pose.pull > 0) assert.equal(pose.brakeGrip, 1, 'close the hand before the cable moves');
      if (i / hz >= .15) assert.deepEqual([pose.brakeGrip, pose.knobStyle], [1, 0]);
    }
    assert.equal(drive(3, 1).pull, 1);
  }
});

test('open-window cruising leaves one hand steering at every transition and yields to driver input', () => {
  for (const hz of [30, 60, 120]) for (const automatic of [false, true]) {
    const drive = { ...input, speedKph: 40, delta: 1 / hz, automatic };
    for (const event of ['steer', 'brake', 'handbrake', 'slow', 'close', 'shift', 'stale', 'reduced']) {
      const shift = createDriverShift();
      for (let i = 0; i < 3 * hz; i++) {
        const pose = shift(drive, 0, true);
        if (i < hz) assert.equal(pose.windowRest, 0);
        if (i < hz) assert.equal(pose.reach, 1);
        if (i >= 2 * hz) assert.equal(pose.reach, 0);
        assert.equal(pose.reach * pose.windowRest, 0);
      }
      assert.equal(shift(drive, 0, true).windowRest, 1);
      let pull = 0, reach = 0;
      for (let i = 0; i < hz; i++) {
        const pose = shift(event === 'stale' ? undefined : {
          ...drive, brake: event === 'brake' ? .9 : 0, handbrake: event === 'handbrake' && !i ? 1 : 0,
          gear: event === 'shift' ? 3 : 2, speedKph: event === 'slow' ? 3 : 40, reducedMotion: event === 'reduced',
        }, event === 'steer' ? .63 : 0, event !== 'close');
        assert.equal(pose.windowRest * pose.reach, 0, 'both hands released during ' + event);
        if (i >= hz / 2 || ['stale', 'reduced'].includes(event)) assert.equal(pose.windowRest, 0, event);
        pull = Math.max(pull, pose.pull);
        reach = Math.max(reach, pose.reach);
      }
      if (event === 'handbrake') assert.equal(pull, 1);
      if (event === 'shift') assert.equal(reach, 1);
    }
    const shift = createDriverShift();
    for (let i = 0; i < hz * 29; i++) {
      const pose = shift(drive, 0, true);
      assert.equal(pose.windowRest * pose.reach, 0);
      if (i === 9 * hz || i === 19 * hz) assert.equal(pose.reach, 1);
      if (i === 27 * hz) assert.equal(pose.windowRest, 1, 'repeat the window pose after holding the knob');
      if (i === 12 * hz) assert.deepEqual([pose.windowRest, pose.reach], [0, 1]);
    }
  }
});

test('hard stops, short brake pulses, crawl and throttle take-up work in either mode', () => {
  for (const automatic of [false,true]) for (const gear of [1, 2, -1]) {
    const shift = createDriverShift();
    const frame = (extra) => shift({ ...input, automatic, gear, throttle: 0, speedKph: 35, delta: .05, ...extra });
    assert.equal(frame().clutchReach, 0);
    assert.equal(frame({brake:.3}).clutchReach, 0);
    const hard = frame({brake:1});
    assert(hard.clutchReach > 0 && hard.clutchReach < 1);
    for (let i = 0; i < 3; i++) frame();
    assert.equal(hard.clutch,1,'even a brief hard stop reaches the clutch');
    for (let i = 0; i < 12; i++) frame();
    assert.equal(hard.clutchReach,0);
    for (let i = 0; i < 5; i++) frame({brake:1});
    assert.deepEqual([hard.clutch,hard.brake,hard.throttle],[1,1,0]);
    for (let i = 0; i < 6; i++) frame({speedKph:2});
    assert.equal(hard.clutch,1);
    for (let i = 0; i < 4; i++) frame({speedKph:2,throttle:gear < 0 ? -.9 : .9});
    assert(hard.clutch > 0 && hard.clutch < 1 && hard.throttle > 0);
    for (let i = 0; i < 20; i++) frame({gear:0,speedKph:0});
    assert.equal(hard.clutchReach, 0, 'neutral needs no continued pedal pressure');
    assert.equal(frame({gear:0,brake:1,speedKph:0}).clutch, 0);
    assert.equal(frame({gear:null,speedKph:NaN,throttle:NaN}).clutch, 0);
  }
});

test('a short e-brake pulse survives the reach and manual shifts take priority over a pending pull', () => {
  for (const hz of [30, 60, 120]) {
    const shift = createDriverShift();
    const frame = extra => shift({ ...input, speedKph: 40, delta: 1 / hz, ...extra });
    frame();
    assert.equal(frame({ handbrake: 1, gear: 3 }).pull, 0);
    let peak = 0;
    for (let i = 1; i < hz; i++) {
      const p = frame({ gear: 3 });
      if ((i + 1) / hz < .28) assert.equal(p.brakeGrip + p.pull, 0);
      if (p.pull > 0) assert(p.reach > .95 && p.brakeGrip > .95);
      peak = Math.max(peak, p.pull);
    }
    assert.equal(peak, 1);
    for (let i = 0; i < hz; i++) frame({ gear: 3, parking: .4 });
    const parked = frame({ gear: 3, parking: .4 });
    assert.deepEqual([parked.pull, parked.reach, parked.brakeGrip], [.4, 1, 0], 'leave the lever set and return to the knob');
    for (let i = 0; i < hz * .6; i++) frame({ gear: 3 });
    assert.deepEqual([parked.reach, parked.pull, parked.brakeGrip], [1, 0, 0]);
    for (let i = 0; i < hz; i++) frame({ gear: 3 });
    assert.deepEqual([parked.reach, parked.pull, parked.brakeGrip], [1, 0, 0], 'rest on the gear knob after releasing the brake');
    const limited = frame({ gear: 3, handbrake: 1, reducedMotion: true });
    assert.deepEqual([limited.pull, limited.reach, limited.brakeGrip], [1, 1, 0]);
    const stale = shift();
    assert.deepEqual([stale.pull, stale.reach, stale.clutch, stale.throttle, stale.brake], [0, 0, 0, 0, 0]);
  }
});

test('the left forearm clears the driver ledge and retracts before the window rises', async t => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] }, appType: 'custom', logLevel: 'error' });
  t.after(() => vite.close());
  const { prepareLocalHeroSeat } = await vite.ssrLoadModule('/src/vehicles/drivers/localHeroSeat.ts');
  const { prepareBrzDoors, driverWindow } = await vite.ssrLoadModule('/src/vehicles/cockpit/brzDoors.ts');
  const { bindBrzWheelLift } = await vite.ssrLoadModule('/src/vehicles/cockpit/brzWheelPosition.ts');
  for (const sex of ['female', 'male']) {
    const { scene } = await new GLTFLoader().parseAsync(await readFile(`tests/fixtures/villager-${sex}-rig.json`, 'utf8'), '');
    const frame = new Group(), car = new Group();
    frame.add(scene); scene.name = 'garage-villager-' + sex;
    frame.position.set(-22, 2, 10); frame.rotation.set(.11, 1.9, -.13);
    for (const name of ['WINDOW_LEFT', 'WINDOW_LEFT_TINT', 'WINDOW_RIGHT', 'WINDOW_RIGHT_TINT']) {
      const pane = new Mesh(new BoxGeometry(.01, .32, .7));
      pane.name = name; car.add(pane);
    }
    const doors = prepareBrzDoors(car, sex);
    const toggle = id => doors.actions.find(a => a.id === id).activate();
    const seat = prepareLocalHeroSeat(scene, 'brz', undefined, sex);
    const lift = bindBrzWheelLift(sex);
    lift.update(sex === 'female' ? .051 : .072);
    const point = name => frame.worldToLocal(scene.getObjectByName(name).getWorldPosition(new Vector3()));
    const step = () => {
      seat.update(true, 0, { ...input, speedKph: 44, delta: 1 / 60 });
      doors.update({ signal: 'live', speedKph: 44 }, 1 / 60, true, false);
    };
    step();
    const steering = point('middle_01_r'), home = point('middle_01_l'), eye = point('head');
    const glass = car.getObjectByName('WINDOW_LEFT');
    toggle('window-right');
    for (let i = 0; i < 180; i++) step();
    assert.ok(home.distanceTo(point('middle_01_l')) < .001, 'passenger window never invites a reach');
    toggle('window-left');
    for (let i = 0; i < 200; i++) {
      step();
      const elbow = point('lowerarm_l'), wrist = point('hand_l');
      if (glass.visible) assert.equal(driverWindow(sex).available, false);
      if (elbow.x > .704) assert.ok(elbow.y > .845, 'lift over the trim before moving outside');
      if (wrist.x > .710) assert.ok(wrist.y > .850);
      assert.ok(steering.distanceTo(point('middle_01_r')) < .001);
      assert.ok(eye.distanceTo(point('head')) < .001);
    }
    assert.ok(driverWindow(sex).occupied);
    const elbow = point('lowerarm_l'), wrist = point('hand_l'), finger = point('middle_03_l');
    assert.ok(elbow.x > .70 && Math.abs(elbow.y - .883) < .002);
    assert.ok(Math.abs(wrist.x - .803) < .002 && Math.abs(wrist.y - .874) < .002);
    assert.ok(finger.x > .82 && finger.y > .822 && finger.z < .18);
    toggle('window-left');
    step();
    assert.ok(!glass.visible && !driverWindow(sex).available);
    for (let i = 0; i < 90; i++) {
      step();
      if (glass.visible) assert.ok(home.distanceTo(point('middle_01_l')) < .001, 'glass rose through the hand');
    }
    assert.ok(glass.visible && !driverWindow(sex).occupied);
    lift.dispose(); seat.stop(); doors.dispose();
    assert.equal(driverWindow(sex), undefined);
  }
});

// Run the same measurements on the installed showroom GLB when available.
// The small public fixture keeps one fixed console vertex and one knob sample.
async function leverFixture() {
  if (process.env.AVENSKY_BRZ_GLB) {
    const { loadVehicleGeometry } = await import('../scripts/load-vehicle-geometry.mjs');
    const gltf = await loadVehicleGeometry(new Uint8Array(await readFile(process.env.AVENSKY_BRZ_GLB)));
    return gltf.scene.getObjectByName('VEHICLE_ROOT');
  }
  const car = new Group(), mesh = new Mesh(new BufferGeometry());
  mesh.name = 'Mesh117_black1_0';
  const position = new InterleavedBufferAttribute(new InterleavedBuffer(new Float32Array(9793 * 6), 6), 3, 0);
  position.setXYZ(0, .0025, .565, .222);
  position.setXYZ(1, .081, .527, .211);
  mesh.geometry.setAttribute('position', position);
  car.add(mesh);
  return car;
}

// Probe the skinned arm and sleeve geometry before any GPU cuff adjustments.
// The separate gauge-clearance test covers the shader-displaced skirt.
async function radioClearance(vite, car) {
  const { loadVehicleGeometry } = await import('../scripts/load-vehicle-geometry.mjs');
  const { prepareVillager, applyVillagerLook } = await vite.ssrLoadModule('/src/game/characters/villagerModel.ts');
  const { characterLook } = await vite.ssrLoadModule('/src/game/characters/characterCatalog.ts');
  const { prepareLocalHeroSeat } = await vite.ssrLoadModule('/src/vehicles/drivers/localHeroSeat.ts');
  const { prepareBrzGearLever } = await vite.ssrLoadModule('/src/vehicles/cockpit/brzGearLever.ts');
  const { bindBrzWheelLift } = await vite.ssrLoadModule('/src/vehicles/cockpit/brzWheelPosition.ts');
  const { brzWheelLift } = await vite.ssrLoadModule('/src/vehicles/cockpit/brzWheelFit.ts');
  const { BRZ_RADIO_KNOBS, BRZ_RADIO_KEYS } = await vite.ssrLoadModule('/src/vehicles/cockpit/brzStackHardware.ts');
  const controls = [...Object.values(BRZ_RADIO_KNOBS), ...BRZ_RADIO_KEYS.map(key => key.point)];
  assert.equal(controls.length, 8);
  const face = car.getObjectByName('Mesh116__Color_B05_1_0'), positions = face.geometry.attributes.position;
  const box = new Box3();
  for (let i = 0; i < positions.count; i++) {
    if (positions.getY(i) >= .741) continue;
    box.expandByPoint(car.worldToLocal(face.localToWorld(new Vector3().fromBufferAttribute(positions, i))));
  }
  assert.ok(!box.isEmpty());
  const display = [];
  for (let x = 0; x < 9; x++) for (let y = 0; y < 5; y++) {
    const row = (y + .5) / 5;
    display.push(box.min.clone().lerp(box.max, row).setX(box.min.x + (box.max.x - box.min.x) * (x + .5) / 9));
  }
  const gltf = await loadVehicleGeometry(new Uint8Array(await readFile(process.env.AVENSKY_HERO_GLB)));
  const hero = prepareVillager(gltf.scene, { female: true, animateFace: true });
  const parent = new Group(), player = 'brz-radio-sightlines';
  let seat, lift, lever;
  try {
    applyVillagerLook(hero, characterLook({ id: 'mara-vega', outfit: 'shop-crew' }));
    parent.add(hero.root);
    seat = prepareLocalHeroSeat(hero.root, 'brz', undefined, player);
    const eye = new Vector3(...seat.eye), close = eye.clone().add(new Vector3(0, -.01, .035));
    lift = bindBrzWheelLift(player);
    lift.update(brzWheelLift(eye.y));
    lever = prepareBrzGearLever(car, player);
    const meshes = ['BODY_OUTFIT_CUT', 'CLOTH_ARMS_SLEEVES', 'CLOTH_TOP_CORSET'].map(name => hero.root.getObjectByName(name));
    const ray = new Ray(), hit = new Vector3();
    for (const [label, steer] of [['two hands', 0], ['park', 0], ['left', -1], ['right', 1], ['center', 0]]) {
      const parked = label === 'park';
      seat.update(true, steer, label === 'two hands' ? undefined : {
        ...input, automatic: true, gear: parked ? 0 : 2, speedKph: parked ? 0 : 35, parking: parked ? 1 : 0,
      });
      parent.updateMatrixWorld(true);
      const surfaces = meshes.map(mesh => ({
        index: mesh.geometry.index,
        points: Array.from({ length: mesh.geometry.attributes.position.count }, (_, i) =>
          mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld)),
      }));
      for (const origin of [eye, close]) {
        const blocked = target => {
          ray.origin.copy(origin); ray.lookAt(target);
          for (const { points, index } of surfaces) for (let i = 0; i < index.count; i += 3) {
            if (ray.intersectTriangle(points[index.getX(i)], points[index.getX(i + 1)], points[index.getX(i + 2)], false, hit)
              && origin.distanceToSquared(hit) < origin.distanceToSquared(target)) return true;
          }
          return false;
        };
        if (label === 'two hands') {
          assert.ok(display.some(blocked) && controls.some(blocked), 'the two-handed control must reproduce obstruction');
        } else {
          assert.equal(display.filter(blocked).length, 0, label + ' screen');
          assert.equal(controls.filter(blocked).length, 0, label + ' knobs and buttons');
        }
      }
    }
  } finally { seat?.stop(); lever?.dispose(); lift?.dispose(); hero.dispose(); }
}

// Joint coordinates alone miss skin that cuts through the handle. Check the
// actual fingers against the triangles that move in the installed cockpit.
async function handContact(vite, car, file, rook) {
  const { loadVehicleGeometry } = await import('../scripts/load-vehicle-geometry.mjs');
  const { prepareVillager, applyVillagerLook } = await vite.ssrLoadModule('/src/game/characters/villagerModel.ts');
  const { characterLook } = await vite.ssrLoadModule('/src/game/characters/characterCatalog.ts');
  const { prepareLocalHeroSeat } = await vite.ssrLoadModule('/src/vehicles/drivers/localHeroSeat.ts');
  const { prepareBrzGearLever } = await vite.ssrLoadModule('/src/vehicles/cockpit/brzGearLever.ts');
  const model = await loadVehicleGeometry(await readFile(file));
  const hero = prepareVillager(model.scene, { female: !rook, animateFace: true });
  const parent = new Group(), player = 'lever-grip';
  let seat, lever;
  try {
    applyVillagerLook(hero, characterLook(rook ? { id: 'jules-okafor', outfit: 'night-run' } : { id: 'mara-vega', outfit: 'shop-crew' }));
    parent.add(hero.root);
    seat = prepareLocalHeroSeat(hero.root, 'brz', undefined, player);
    const body = hero.root.getObjectByName(rook ? 'Rook_BODY_Visible' : 'BODY_OUTFIT_CUT');
    const { skinIndex, skinWeight } = body.geometry.attributes;
    const thumbPad = [], indexTip = new Set();
    const groups = new Map(['thumb', 'index', 'middle', 'ring', 'pinky', 'hand'].map(name => [name, []]));
    for (let i = 0; i < skinIndex.count; i++) {
      let slot = 0;
      for (let k = 1; k < 4; k++) if (skinWeight.getComponent(i, k) > skinWeight.getComponent(i, slot)) slot = k;
      const bone = body.skeleton.bones[skinIndex.getComponent(i, slot)].name;
      if (bone === 'thumb_03_r') thumbPad.push(i);
      if (bone === 'index_03_r') indexTip.add(i);
      // The palm surface is weighted to the wrist and metacarpals together.
      if (bone.endsWith('_r')) groups.get(bone.includes('metacarpal') ? 'hand' : bone.split('_')[0])?.push(i);
    }
    const mesh = car.getObjectByName('Mesh117_black1_0'), index = mesh.geometry.index;
    const matrix = new Matrix4().copy(car.matrixWorld).invert().multiply(mesh.matrixWorld);
    const vertex = i => new Vector3().fromBufferAttribute(mesh.geometry.attributes.position, index.getX(i)).applyMatrix4(matrix);
    const handle = [], cap = [];
    for (let i = 0; i < index.count; i += 3) {
      const p = vertex(i);
      if (p.y > .48 && Math.abs(p.x - .081) < .029 && p.z > .07 && p.z < .218) handle.push(i);
      if (p.y > .518 && Math.abs(p.x - .0025) < .036 && p.z > .19 && p.z < .27) cap.push(i);
    }
    // Select the flat end of the release button in the rest mesh. Follow
    // these triangles as the handle rises, excluding its shaft and bevel.
    const button = handle.filter(i => {
      const tri = [vertex(i), vertex(i+1), vertex(i+2)];
      return tri.every(p => p.z > .213 && p.y > .523 && Math.abs(p.x - .081) < .006)
        && new Triangle(...tri).getNormal(new Vector3()).z > .94;
    });
    assert.equal(button.length, 8);
    assert.ok(thumbPad.length && indexTip.size);
    lever = prepareBrzGearLever(car, player);
    const point = new Vector3(), near = new Vector3(), normal = new Vector3(), offset = new Vector3();
    const check = (surface, gap) => {
      const triangles = surface.map(i => new Triangle(vertex(i), vertex(i+1), vertex(i+2)));
      for (const [name, indices] of groups) {
        if (surface === cap && (name === 'pinky' || name === 'hand')) continue;
        if (surface === button && name === 'hand') continue;
        let closest = Infinity, deepest = 0;
        const vertices = surface === button && name === 'thumb' ? thumbPad : indices;
        for (const i of vertices) {
          body.getVertexPosition(i, point).applyMatrix4(body.matrixWorld);
          let distance = Infinity, signed = 0;
          for (const face of triangles) {
            face.closestPointToPoint(point, near);
            const d = point.distanceToSquared(near);
            if (d >= distance) continue;
            distance = d;
            signed = face.getNormal(normal).dot(offset.subVectors(point, near));
          }
          if (surface === button && name === 'index' && indexTip.has(i)) {
            assert.ok(distance > .010 ** 2, 'the index fingertip stays under the grip, clear of the button');
          }
          closest = Math.min(closest, distance);
          deepest = Math.min(deepest, signed);
        }
        const distance = Math.sqrt(closest);
        if (surface === button) {
          if (name === 'thumb') assert.ok(distance < .001, 'thumb pad to button in mm ' + distance * 1000);
          else assert.ok(distance > .0005, name + ' must stay off the release button');
          continue;
        }
        const contact = surface === handle && name === 'hand' ? .010 : gap;
        if (contact) assert.ok(distance < contact, name + ' gap in mm ' + distance * 1000);
        assert.ok(deepest > -.002, name + ' penetration in mm ' + -deepest * 1000);
      }
    };
    const hand = hero.root.getObjectByName('hand_r');
    const orientation = () => hand.getWorldQuaternion(new Quaternion()).normalize();
    let forward;
    const sample = (gear, handbrake, frames, delta = 1/60) => {
      for (let i = 0; i < frames; i++) {
        seat.update(true, .3, { ...input, gear, handbrake, speedKph: 45, delta });
        if (forward) assert.ok(orientation().angleTo(forward) < .0001, 'no turning on approach, pull or return');
      }
      parent.updateMatrixWorld(true);
    };
    // Second puts the cap closest to the grip. Exercise the approach
    // and return at 60 Hz as well as the held endpoints.
    const both = handle.concat(cap);
    sample(2, 0, 40);
    forward = orientation();
    check(cap, .003);
    for (let i = 0; i < 8; i++) {
      sample(2, 1, 1);
      check(both);
    }
    // The fingertip passes the lip between the eighth and ninth frames.
    for (const delta of [.136 - 8/60, .002]) {
      sample(2, 1, 1, delta);
      check(both);
    }
    // Finish the 140 ms reach before the first pull. Check contact at
    // eighths of the stroke in both directions, including the resting lever.
    sample(2, 1, 1, .0021);
    const joint = n => hero.root.getObjectByName('index_0' + n + '_r').getWorldPosition(new Vector3());
    const bends = [];
    const grip = () => {
      check(button);
      check(handle, .006);
      const bend = joint(2).sub(joint(1)).angleTo(joint(3).sub(joint(2)));
      assert.ok(bend > .65 && bend < 1.1, 'index stays loosely curled under the handle');
      bends.push(bend);
    };
    grip();
    for (const handbrake of [1, 0]) {
      // On release the pressure latch consumes one frame before lowering.
      if (!handbrake) sample(2, 0, 1);
      for (let i = 0; i < 8; i++) {
        sample(2, handbrake, 1, 1/64);
        grip();
      }
    }
    assert.ok(Math.max(...bends) - Math.min(...bends) < Math.PI / 180, 'index curl varies by less than one degree');
    sample(2, 0, 6);
    for (let i = 0; i < 9; i++) {
      sample(2, 0, 1);
      check(both);
    }
    forward = undefined;
    for (const gear of [2, 3, 5]) {
      sample(gear, 0, 40);
      check(cap, .003);
    }
  } finally { seat?.stop(); lever?.dispose(); hero.dispose(); }
}

test('seated drivers follow the moving BRZ lever and all three pedals while steering', async t => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] }, appType: 'custom', logLevel: 'error' });
  try {
    const { advanceSwitchGrip } = await vite.ssrLoadModule('/src/vehicles/drivers/driverSteeringPose.ts');
    const { prepareLocalHeroSeat } = await vite.ssrLoadModule('/src/vehicles/drivers/localHeroSeat.ts');
    const { bindBrzPedalSource } = await vite.ssrLoadModule('/src/vehicles/cockpit/brzPedalSource.ts');
    const { prepareBrzGearLever, moveBrzGearLever } = await vite.ssrLoadModule('/src/vehicles/cockpit/brzGearLever.ts');
    const { bindBrzWheelLift, applyBrzWheelCenter, brzWheelScale } = await vite.ssrLoadModule('/src/vehicles/cockpit/brzWheelPosition.ts');
    const { GARAGE_STATIONS: {brz} } = await vite.ssrLoadModule('/src/game/preview/garageStations.ts');
    const car = await leverFixture(), mesh = car.getObjectByName('Mesh117_black1_0');
    car.updateWorldMatrix(true, true);
    await t.test('installed Vesper clears the radio at the seated and closer eyes', {
      skip: !(process.env.AVENSKY_BRZ_GLB && process.env.AVENSKY_HERO_GLB) && 'Set AVENSKY_BRZ_GLB and AVENSKY_HERO_GLB.',
    }, () => radioClearance(vite, car));
    for (const [name, env] of [['Vesper', 'AVENSKY_HERO_GLB'], ['Rook', 'AVENSKY_ROOK_GLB']]) {
      await t.test(name + ' grips both installed levers throughout the pull and return', {
        skip: !(process.env.AVENSKY_BRZ_GLB && process.env[env]) && 'Set AVENSKY_BRZ_GLB and ' + env + '.',
      }, () => handContact(vite, car, process.env[env], name === 'Rook'));
    }
    const source = mesh.geometry, original = source.attributes.position.array.slice();
    const rim = new Vector3(...brz.rim);
    const axis = new Vector3(0, 1, brz.tilt).normalize().cross(new Vector3(1, 0, 0));
    const standOff = (joint, center, radius) => {
      const offset = joint.clone().sub(center), depth = offset.dot(axis);
      return Math.hypot(depth, offset.projectOnPlane(axis).length() - radius);
    };
    const toCar = new Matrix4().copy(car.matrixWorld).invert().multiply(mesh.matrixWorld);
    const vertex = (geometry, i) => new Vector3().fromBufferAttribute(geometry.attributes.position, i).applyMatrix4(toCar);
    const cap = [], fixed = [], button = [];
    for (let i = 0; i < source.attributes.position.count; i++) {
      const p = vertex(source, i);
      if (p.y > .555 && Math.abs(p.x) < .036 && p.z > .19 && p.z < .27) cap.push(i);
      if (p.y < .45 || Math.abs(p.x) > .04) fixed.push(i);
      if (p.z > .205 && p.z < .217 && p.x > .071 && p.x < .093 && p.y > .51) button.push(i);
    }
    assert(cap.length && fixed.length && button.length);
    for (const sex of ['female', 'male']) {
      const { scene: root } = await new GLTFLoader().parseAsync(await readFile(`tests/fixtures/villager-${sex}-rig.json`, 'utf8'), '');
      root.name = 'garage-villager-' + sex;
      const frame = new Group(); frame.add(root);
      frame.position.set(12, 2, -8); frame.rotation.set(-.08, 1.3, .05);
      const point = name => frame.worldToLocal(root.getObjectByName(name).getWorldPosition(new Vector3()));
      const seat = prepareLocalHeroSeat(root, 'brz', undefined, sex);
      const lever = prepareBrzGearLever(car, sex);
      const head = point('head');
      const update = (override = {}, steer = .45) => seat.update(true, steer, { ...input, ...override });
      update({automatic: true});
      const restingOffset = point('middle_01_r').sub(moveBrzGearLever(sex, 1, -1));
      assert(restingOffset.y > .034 && restingOffset.z < -.010 && Math.abs(restingOffset.length() - .043) < .003,
        'the middle knuckle rests above the knob on the first live frame');
      // The actor can arrive before the detailed car. Repeating an identical
      // frame must still exchange the fallback plates for the installed set.
      const fallback = frame.getObjectByName('garage-drive-pedals');
      const stock = car.getObjectByName('Mesh124_black1_0');
      const shared = stock?.geometry;
      const unbind = bindBrzPedalSource(sex, car);
      update({automatic: true});
      const pedals = frame.getObjectByName('garage-drive-pedals');
      assert.notEqual(pedals, fallback);
      assert.equal(fallback.parent, null);
      if (stock) assert.equal(stock.geometry.index.count, 64 * 3, 'only the footrest is static');
      const pedal = name => pedals.getObjectByName('garage-pedal-' + name);
      const assertContact = name => {
        const side = name === 'clutch' ? 'l' : 'r';
        const face = pedal(name).children[1];
        if (stock) assert.equal(face.name, 'brz-pedal-' + name);
        const contact = stock ? new Vector3() : new Vector3(0, 0, -.01);
        if (stock && name === 'throttle') contact.set(0, -.040, -.0155);
        const distance = point('ball_' + side).distanceTo(frame.worldToLocal(face.localToWorld(contact)));
        assert(distance > .065 && distance < .10, sex + ' ball behind ' + name + ' tread ' + distance);
      };
      assert.notEqual(mesh.geometry, source);
      assert(pedal('clutch').visible && pedal('throttle').rotation.x > .30);
      assertContact('throttle');
      update({brake: 1, delta: .1});
      assert(pedal('clutch').visible && pedal('brake').rotation.x < -.36);
      assertContact('brake');
      assert.notEqual(mesh.geometry, source);
      // Measure in the cabin frame so road rotation cannot hide a wrist turn.
      const orientation = () => frame.getWorldQuaternion(new Quaternion()).invert()
        .multiply(root.getObjectByName('hand_r').getWorldQuaternion(new Quaternion())).normalize();
      const heading = () => {
        const axis = point('middle_01_r').sub(point('hand_r'));
        return Math.atan2(axis.x, axis.z);
      };
      const facing = orientation(), yaw = heading(), fromSecond = point('lowerarm_r');
      let tilt = 0;
      const knob = moveBrzGearLever(sex, 1, -1);
      for (const steer of [.35, .4, .45, .5, .55, .6, .6, .6, .6, .6]) {
        frame.rotation.y += .1;
        update({gear: 3}, steer);
        tilt = Math.max(tilt, facing.angleTo(orientation()));
        assert(Math.abs(heading() - yaw) < .001, 'no sideways turn across the H');
        if (steer < .45) continue;
        const error = point('middle_01_r').distanceTo(knob.clone().add(restingOffset));
        assert(error < .015, sex + ' lever ' + error);
        assert(Math.abs(standOff(point('middle_01_l'), rim, brz.radius) - .036) < .002);
        assertContact('clutch');
        assert(point('head').distanceTo(head) < .0001);
      }
      assert(tilt > .01 && tilt < .04, 'only a slight tilt while moving between slots');
      assert(point('lowerarm_r').distanceTo(fromSecond) > .035, 'elbow carries the shift into third');
      // Validate actual rendered vertices, including the GLB's interleaved
      // layout, independently of the solver's hand target.
      assert(cap.every(i => vertex(mesh.geometry, i).z - vertex(source, i).z > .019));
      assert(fixed.every(i => vertex(mesh.geometry, i).equals(vertex(source, i))));
      assert.deepEqual(source.attributes.position.array, original);
      assert.equal(moveBrzGearLever('other', 1, 1), undefined);
      const height = sex === 'male' ? .072 : .064;
      const lift = bindBrzWheelLift(sex);
      const raised = applyBrzWheelCenter(rim.clone(), height);
      const radius = brz.radius * brzWheelScale(height) + .036;
      lift.update(height);
      const gearBefore = cap.map(i => vertex(mesh.geometry, i));
      const before = point('middle_01_r');
      const arm = point('lowerarm_r');
      const takeBrake = delta => {
        update({gear: 3, handbrake: 1, speedKph: 36, delta}, .48);
        assert(facing.angleTo(orientation()) < .0001, 'the palm stays forward as the lever rises');
      };
      takeBrake(.07);
      assert.ok(point('middle_01_r').y > before.y + .025, 'lift the hand over the cap');
      takeBrake(.07);
      assert(point('lowerarm_r').distanceTo(arm) > .05, 'the elbow draws back to reach the brake');
      for (let i = 0; i < 10; i++) takeBrake(.05);
      const handle = moveBrzGearLever(sex, 0, 1, 1, 1);
      const knuckle = point('middle_01_r').sub(handle);
      assert(knuckle.distanceTo(new Vector3(-.026, .053, .055)) < .005,
        'the knuckles follow the button end of the raised handle');
      assert(button.every(i => vertex(mesh.geometry, i).y - vertex(source, i).y > .093), 'lever button moves up');
      assert(cap.every((i, j) => vertex(mesh.geometry, i).equals(gearBefore[j])), 'cable leaves gear knob alone');
      assert(Math.abs(standOff(point('middle_01_l'), raised, radius - .036) - .036) < .002);
      assertContact('clutch');
      assert.equal(pedal('clutch').rotation.x, -.4);
      for (let i = 0; i < 12; i++) {
        update({gear: 3, brake: 1, speedKph: 45}, 0);
        assert(facing.angleTo(orientation()) < .0001, 'the palm stays forward through release');
      }
      assert(button.every(i => vertex(mesh.geometry, i).equals(vertex(source, i))), 'handbrake returns');
      assert.equal(pedal('clutch').rotation.x, -.4);
      assert.equal(pedal('brake').rotation.x, -.37);
      const capGrip = knob.clone().add(restingOffset);
      assert(Math.abs(point('middle_01_l').distanceTo(raised) - radius) < .002);
      assert(point('middle_01_r').distanceTo(capGrip) < .015, 'right hand returns directly to the knob');
      assertContact('clutch'); assertContact('brake');
      // The left hand can ease down for the door. A console look no longer
      // brings the right arm up from the shift knob.
      for (const [side, x] of [['l', .76], ['r', -.54]]) {
        const near = 'middle_01_' + side, far = 'middle_01_' + (side === 'l' ? 'r' : 'l');
        const start = point(near), opposite = point(far);
        const down = new Vector3(x, -.55, .45).normalize();
        const parked = { ...input, gear: 3, throttle: 0, speedKph: 0 };
        assert.equal(Math.abs(advanceSwitchGrip(0, new Vector3(-.19, -.17, .95), 0, 0, .1, false)), 0);
        assert.equal(Math.abs(advanceSwitchGrip(0, down, 4, 0, .1, false)), 0);
        assert.equal(Math.abs(advanceSwitchGrip(0, down, 0, .5, .1, false)), 0);
        let angle = 0;
        for (let i = 0; i < 15; i++) {
          const next = advanceSwitchGrip(angle, down, 0, 0, 1 / 60, false);
          assert(Math.abs(next - angle) < .067);
          angle = next;
          seat.update(true, 0, parked, angle);
          if (side === 'l') assert(Math.abs(point(near).distanceTo(raised) - radius) < .002);
          else assert(point(near).distanceTo(capGrip) < .015);
          assert(point(far).distanceTo(opposite) < .002);
        }
        if (side === 'l') assert(start.y - point(near).y > .095, 'left arm clears the switch row');
        else assert(point(near).distanceTo(start) < .002);
        assert.equal(advanceSwitchGrip(0, down, 0, 0, .01, true), angle);
        seat.update(true, 0, parked);
        assert(point(near).distanceTo(start) < .002);
      }
      for (let i = 0; i < 50; i++) update({gear: 3, speedKph: 55, delta: .1}, 0);
      assert(point('middle_01_r').distanceTo(knob.clone().add(restingOffset)) < .015);
      assert(point('head').distanceTo(head) < .0001);
      // Follow a complete lock-to-lock reversal with the actual bone chains.
      // The grip rolls around the wheel tube, so center distance alone would
      // incorrectly mark the palm as detached near full lock.
      const hand = root.getObjectByName('hand_l'), finger = root.getObjectByName('middle_02_l');
      const closed = finger.quaternion.clone(), straight = hand.quaternion.clone();
      const previous = straight.clone();
      for (let i = 0; i <= 480; i++) {
        const steer = i < 120 ? i / 120 : i < 360 ? (240 - i) / 120 : (i - 480) / 120;
        update({ gear: 3, speedKph: 55, delta: 1 / 60 }, steer);
        const knuckle = point('middle_01_l'), wrist = point('hand_l'), elbow = point('lowerarm_l');
        assert(Math.abs(standOff(knuckle, raised, radius - .036) - .036) < .002, sex + ' palm contact at ' + steer);
        assert(knuckle.x > raised.x + .10, 'the steering arm stays on the door side of the hub');
        assert(point('middle_01_r').distanceTo(capGrip) < .015, 'the right hand stays clear at both locks');
        assert(elbow.y < seat.eye[1] - .25);
        assert(wrist.clone().sub(elbow).angleTo(knuckle.clone().sub(wrist)) < 1.13, 'avoid a folded wrist');
        assert(previous.angleTo(hand.quaternion) < .05, 'no wrist pop through the roll or reversal');
        previous.copy(hand.quaternion);
        assert(point('head').distanceTo(head) < .0001);
        if (steer === 1) {
          assert(knuckle.sub(raised).dot(axis) > .029, 'the palm rolls onto the near side of the rim');
          assert(finger.quaternion.angleTo(closed) > .3, 'fingers relax for the palm stroke');
        }
      }
      assert(hand.quaternion.angleTo(straight) < .001, 'return to the same steering grip');
      // Exercise all six confirmed gates in both modes.
      // Verify actual skeleton contact during all three holds, including the
      // far forward position where the shorter driver's reach is limited.
      for (const automatic of [false, true]) for (const ratio of [1, 2, 3, 4, 5, 6]) {
        const drive = { gear: ratio, automatic, speedKph: 53, delta: .1 };
        for (let i = 0; i < 7; ++i) update({ ...drive, brake: 1 }, 0);
        const center = moveBrzGearLever(sex, 1 - Math.floor((ratio - 1) / 2), ratio % 2 ? 1 : -1).clone();
        const rests = [];
        for (let i = 1; i <= 170; ++i) {
          update(drive, 0);
          if (![15, 70, 170].includes(i)) continue;
          const palm = point('middle_01_r'), contact = center.clone().add(restingOffset);
          assert(palm.distanceTo(contact) < .015, sex + ' ratio ' + ratio + ' at ' + i);
          assert(point('middle_02_r').distanceTo(center) > .032 && point('middle_03_r').distanceTo(center) > .032);
          assert(Math.abs(point('middle_01_l').distanceTo(raised) - radius) < .002);
          assert(point('head').distanceTo(head) < .0001);
          assert(facing.angleTo(orientation()) < .0001, 'resting grip keeps the hand forward');
          rests.push({ elbow: point('lowerarm_r'), index: point('index_03_r'), ring: point('ring_03_r') });
        }
        const [base, open, relaxed] = rests;
        assert(open.index.distanceTo(base.index) > .006 && relaxed.ring.distanceTo(base.ring) > .006);
        // The shorter rig reaches full extension in third and fifth.
        const extended = sex === 'female' && (ratio === 3 || ratio === 5);
        const travel = open.elbow.distanceTo(relaxed.elbow);
        assert(extended ? travel < .002 : travel > .005);
      }
      assert.deepEqual(source.attributes.position.array, original);
      seat.update(false, 0);
      assert(Math.abs(point('middle_01_l').distanceTo(rim) - (brz.radius + .036)) < .002, 'exterior returns to stock rim');
      lift.dispose();
      assert.equal(pedals.visible, false);
      assert.deepEqual(mesh.geometry.attributes.position.array, original);
      if (stock) assert.equal(stock.geometry, shared);
      const exteriorHand = point('middle_01_r');
      update({gear: 0, throttle: 0}, 0);
      assert(point('middle_01_r').distanceTo(exteriorHand) < .001, 'switching to the idle cockpit keeps the shifter grip');
      seat.update(false, 0);
      assert(point('middle_01_r').distanceTo(exteriorHand) < .001, 'returning to exterior keeps the same neutral grip');
      const rest = point('ball_r');
      update({brake: 1, delta: .1});
      assert(point('ball_r').distanceTo(rest) > .01);
      const replace = bindBrzPedalSource(sex, car);
      assert(point('ball_r').distanceTo(rest) < .00001);
      if (stock) assert.equal(stock.geometry, shared);
      update({brake: 1, delta: .1});
      unbind(); // late cleanup of the old car must leave its successor intact
      if (stock) assert.notEqual(stock.geometry, shared);
      replace();
      if (stock) assert.equal(stock.geometry, shared);
      assert(point('ball_r').distanceTo(rest) < .00001);
      seat.stop(); lever.dispose();
      assert.equal(mesh.geometry, source);
      assert(!frame.getObjectByName('garage-drive-pedals'));
      assert.equal(moveBrzGearLever(sex, 0, 0), undefined);
    }
  } finally { await vite.close(); }
});

test('BRZ pedals keep their GPU resources across recovery and release them with the seat or car', async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] }, appType: 'custom', logLevel: 'error' });
  const player = 'pedal-lifetime';
  let seat, unbind, unbindReplacement;
  try {
    const { prepareLocalHeroSeat } = await vite.ssrLoadModule('/src/vehicles/drivers/localHeroSeat.ts');
    const { bindBrzPedalSource } = await vite.ssrLoadModule('/src/vehicles/cockpit/brzPedalSource.ts');
    const { scene: hero } = await new GLTFLoader().parseAsync(await readFile('tests/fixtures/villager-female-rig.json', 'utf8'), '');
    const car = await leverFixture(), stock = car.getObjectByName('Mesh124_black1_0'), original = stock?.geometry;
    const frame = new Group(); frame.add(hero); hero.name = 'garage-villager-female';
    seat = prepareLocalHeroSeat(hero, 'brz', undefined, player);
    const active = () => seat.update(true, 0, { ...input, brake: 1, delta: .1 });
    const rig = () => frame.getObjectByName('garage-drive-pedals');
    const shoeToe = new Vector3(0, -.038, .077);
    function checkRestingFeet() {
      for (const [side, angle, target] of [['l', -.37, [.577, .248, .803]], ['r', -.19, [.244, .208, .637]]]) {
        const ball = frame.worldToLocal(hero.getObjectByName('ball_' + side).getWorldPosition(new Vector3()));
        const toe = ball.add(shoeToe.clone().applyAxisAngle(new Vector3(1, 0, 0), angle));
        assert(toe.distanceTo(new Vector3(...target)) < .001, 'seated toe clears the chassis at its resting tread');
      }
    }
    checkRestingFeet();
    assert(!rig(), 'cold exterior seating needs no animated pedal geometry');
    function observeDisposals(group) {
      const counts = new Map();
      group.traverse(mesh => {
        if (!mesh.isMesh) return;
        for (const asset of [mesh.geometry, mesh.material, mesh.material.map]) {
          if (!asset || counts.has(asset)) continue;
          counts.set(asset, 0);
          asset.addEventListener('dispose', () => counts.set(asset, counts.get(asset) + 1));
        }
      });
      assert(counts.size >= 8, 'observed all three tread plates, stems and their materials');
      return expected => {
        for (const [asset,count] of counts)
          assert.equal(count, expected, (asset.name || asset.type) + ' disposal count');
      };
    }
    function recover(existing, releases) {
      const drivingFootrest = stock?.geometry;
      for (const firstPerson of [false, false, true]) seat.update(firstPerson, 0); // exterior and a telemetry gap
      frame.position.set(-18, -4, 8); frame.rotation.set(1.7, .5, 2.1);
      checkRestingFeet();
      assert(!existing.visible || existing.parent === null, 'inactive pedals are outside the rendered scene');
      if (stock) assert.equal(stock.geometry, original, 'the parked car shows the complete authored pedal geometry');
      releases(0);
      active();
      assert.equal(rig(), existing, 'the first driving frame reuses the same pedal rig');
      if (stock) assert.equal(stock.geometry, drivingFootrest, 'reuse the exact driving footrest geometry');
      assert(existing.visible && existing.parent, 'the restored rig is visible and mounted');
      releases(0);
    }

    active(); // driver can arrive before the model
    const fallback = rig(), fallbackReleases = observeDisposals(fallback);
    recover(fallback, fallbackReleases);

    unbind = bindBrzPedalSource(player, car);
    active();
    fallbackReleases(1);
    const installed = rig(), installedReleases = observeDisposals(installed);
    recover(installed, installedReleases);
    if (stock) assert.notEqual(stock.geometry, original);
    seat.update(false, 0);
    unbindReplacement = bindBrzPedalSource(player, car);
    installedReleases(1); // release even when a suspended source is replaced
    active();
    unbind(); // stale owner
    const replacement = rig(), replacementReleases = observeDisposals(replacement);
    assert.notEqual(replacement, installed);
    if (stock) assert.notEqual(stock.geometry, original);
    seat.update(false, 0);
    seat.stop(); seat.stop(); unbindReplacement();
    replacementReleases(1);
    if (stock) assert.equal(stock.geometry, original);
    assert(!rig());
  } finally { seat?.stop(); unbind?.(); unbindReplacement?.(); await vite.close(); }
});

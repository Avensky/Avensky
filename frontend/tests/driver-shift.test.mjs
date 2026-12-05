import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { BufferGeometry, Group, InterleavedBuffer, InterleavedBufferAttribute, Matrix4, Mesh, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createServer } from 'vite';
import { createDriverShift } from '../src/vehicles/drivers/driverShift.ts';

const input = { gear: 2, throttle: 1, brake: 0, delta: .05, automatic: false, reducedMotion: false };

test('a manual stroke unloads the gas, passes through neutral and feeds gas back as the clutch comes up', () => {
  for (const hz of [30, 60, 120]) {
    const shift = createDriverShift();
    const second = shift(input);
    assert.deepEqual([second.left, second.forward, second.reach, second.throttle], [1, -1, 0, 1]);
    const sample = () => shift({ ...input, gear: 3, delta: 1 / hz });
    const step = () => { for (let i = 0; i < hz / 10; ++i) sample(); };
    step();
    assert.equal(second.clutch, 1);
    assert.equal(second.throttle, 0);
    assert.equal(second.forward, -1);
    step();
    assert.equal(second.forward, 0);
    assert.equal(second.reach, 1);
    assert(second.left > 0 && second.left < 1);
    step();
    assert.equal(second.left, 0);
    assert.equal(second.forward, 1);
    assert(second.clutch > 0 && second.clutch < 1 && second.throttle > 0 && second.throttle < 1);
    step(); step();
    assert.deepEqual([second.clutch, second.reach, second.throttle], [0, 0, 1]);
  }
});

test('automatic, stale and reduced motion states cancel the stroke, and braking has priority', () => {
  const shift = createDriverShift();
  const sample = (override = {}) => shift({ ...input, ...override });
  sample();
  assert(sample({gear: 3}).reach > 0);
  assert.equal(sample({gear: 4, automatic: true}).reach, 0);
  assert.equal(sample({gear: 5, automatic: true}).clutch, 0);
  const reverse = sample({gear: -1, reducedMotion: true});
  assert(reverse.left > 1 && reverse.forward === 1 && reverse.reach === 0);
  const neutral = sample({gear: 0, reducedMotion: true});
  assert.equal(neutral.left + neutral.forward, 0);
  const transfer = sample({brake: .7});
  assert.equal(transfer.throttle + transfer.brake, 0);
  assert.equal(sample({brake: .7}).brake, .7);
  assert.equal(shift().reach, 0);
  assert.equal(sample({gear: 1}).reach, 0);
  assert.equal(sample({gear: null}).clutch, 0);
  assert.equal(sample({gear: 1, automatic: true, throttle: -1, delta: .1}).brake, 1);
  assert.equal(sample({gear: -1, automatic: true, throttle: -1, delta: .1}).throttle, 1);
});

test('cruising alternates between the knob and a two-handed grip and yields to turns and braking', () => {
  for (const automatic of [false, true]) for (const hz of [30, 60, 120]) {
    const shift = createDriverShift();
    const drive = (seconds, extra = {}, steer = 0) => {
      let pose;
      for (let i = 0; i < seconds * hz; i++) pose = shift({ ...input, delta: 1 / hz, automatic, speedKph: 52, ...extra }, steer);
      return pose;
    };
    assert.equal(drive(3).reach, 0);
    const rest = drive(2);
    assert.deepEqual([rest.reach, rest.brakeGrip, rest.pull, rest.clutch], [1, 0, 0, 0]);
    assert.equal(drive(3).reach, 0);
    assert.equal(drive(8).reach, 1);
    assert.equal(drive(.3, {}, .8).reach, 0);
    assert.equal(drive(5).reach, 1);
    assert.equal(drive(.3, { brake: .6 }).reach, 0);
    assert.equal(drive(5, { speedKph: 0 }).reach, 0);
    assert.equal(drive(5, { reducedMotion: true }).reach, 0);
  }
});

test('hard stops, low-speed release and throttle take-up move only the assisted manual clutch', () => {
  for (const gear of [1, 2, -1]) {
    const shift = createDriverShift();
    const frame = (extra) => shift({ ...input, gear, throttle: 0, speedKph: 35, delta: .1, ...extra });
    assert.equal(frame().clutch, 0);
    const hard = frame({ brake: 1 });
    assert.deepEqual([hard.clutch, hard.brake, hard.throttle], [1, 1, 0]);
    assert.equal(frame({ speedKph: 2 }).clutch, 1);
    const launch = frame({ speedKph: 2, throttle: gear < 0 ? -.9 : .9 });
    assert(launch.clutch > 0 && launch.clutch < 1 && launch.throttle > 0);
    for (let i = 0; i < 4; i++) frame();
    assert.equal(frame().clutch, 0);
    assert.equal(frame({ gear: 0, speedKph: 0 }).clutch, 1, 'shift to neutral');
    for (let i = 0; i < 5; i++) frame({ gear: 0, speedKph: 0 });
    assert.equal(frame({ gear: 0, speedKph: 0 }).clutch, 0, 'neutral needs no continued pedal pressure');
    assert.equal(frame({ brake: 1, speedKph: 0, automatic: true }).clutch, 0);
    assert.equal(frame({ speedKph: NaN, throttle: NaN }).clutch, 0);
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
    assert.deepEqual([parked.pull, parked.reach], [.4, 0], 'leave the lever set and return the hand');
    for (let i = 0; i < hz; i++) frame({ gear: 3 });
    assert.equal(parked.pull + parked.reach, 0);
    const limited = frame({ gear: 3, handbrake: 1, reducedMotion: true });
    assert.deepEqual([limited.pull, limited.reach, limited.brakeGrip], [1, 0, 0]);
    const stale = shift();
    assert.deepEqual([stale.pull, stale.reach, stale.clutch, stale.throttle, stale.brake], [0, 0, 0, 0, 0]);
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

test('seated drivers follow the moving BRZ lever and all three pedals while steering', async () => {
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
    const source = mesh.geometry, original = source.attributes.position.array.slice();
    const rim = new Vector3(...brz.rim);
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
      const distance = (side, name) => {
        const face = pedal(name).children[1];
        if (stock) assert.equal(face.name, 'brz-pedal-' + name);
        const contact = stock ? new Vector3() : new Vector3(0, 0, -.01);
        if (stock && name === 'throttle') contact.set(0, -.040, -.0155);
        return point('ball_' + side).distanceTo(frame.worldToLocal(face.localToWorld(contact)));
      };
      assert.equal(mesh.geometry, source);
      assert(!pedal('clutch').visible && pedal('throttle').rotation.x > .30);
      assert(distance('r', 'throttle') < .048, sex + ' gas ' + distance('r', 'throttle'));
      update({brake: 1, delta: .1});
      assert(pedal('clutch').visible && pedal('brake').rotation.x < -.36);
      assert(distance('r', 'brake') < .048, sex + ' brake ' + distance('r', 'brake'));
      assert.notEqual(mesh.geometry, source);
      const knob = moveBrzGearLever(sex, 1, -1);
      for (const steer of [.35, .4, .45, .5, .55, .6]) {
        frame.rotation.y += .1;
        update({gear: 3}, steer);
        if (steer < .45) continue;
        const error = point('middle_01_r').distanceTo(knob.clone().add(new Vector3(0, .040, -.016)));
        assert(error < .015, sex + ' lever ' + error);
        assert(Math.abs(point('middle_01_l').distanceTo(rim) - (brz.radius + .036)) < .002);
        assert(distance('l', 'clutch') < .048, sex + ' clutch ' + distance('l', 'clutch'));
        assert(point('head').distanceTo(head) < .0001);
      }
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
      for (let i = 0; i < 12; i++) update({gear: 3, handbrake: 1, speedKph: 36}, .48);
      const handle = moveBrzGearLever(sex, 0, 1, 1, 1);
      const palmError = point('middle_01_r').distanceTo(handle.clone().add(new Vector3(0, .040, -.016)));
      assert(palmError < .015, sex + ' cable grip ' + palmError);
      assert(button.every(i => vertex(mesh.geometry, i).y - vertex(source, i).y > .093), 'lever button moves up');
      assert(cap.every((i, j) => vertex(mesh.geometry, i).equals(gearBefore[j])), 'cable leaves gear knob alone');
      assert(Math.abs(point('middle_01_l').distanceTo(raised) - radius) < .002);
      assert(distance('l', 'clutch') < .048);
      assert.equal(pedal('clutch').rotation.x, -.4);
      for (let i = 0; i < 12; i++) update({gear: 3, brake: 1, speedKph: 45}, 0);
      assert(button.every(i => vertex(mesh.geometry, i).equals(vertex(source, i))), 'handbrake returns');
      assert.equal(pedal('clutch').rotation.x, -.4);
      assert.equal(pedal('brake').rotation.x, -.37);
      for (const hand of ['l', 'r']) {
        assert(Math.abs(point('middle_01_' + hand).distanceTo(raised) - radius) < .002, 'wheel lift keeps both grips aligned');
      }
      assert(distance('l', 'clutch') < .048 && distance('r', 'brake') < .048);
      // Door and center-stack looks ease down one side of the rim at rest.
      // Keep the opposite hand at nine/three and restore both for driving.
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
          assert(Math.abs(point(near).distanceTo(raised) - radius) < .002);
          assert(point(far).distanceTo(opposite) < .002);
        }
        assert(start.y - point(near).y > (side === 'l' ? .095 : .136), 'arm clears the switch row');
        assert.equal(advanceSwitchGrip(0, down, 0, 0, .01, true), angle);
        seat.update(true, 0, parked);
        assert(point(near).distanceTo(start) < .002);
      }
      for (let i = 0; i < 50; i++) update({gear: 3, speedKph: 55, delta: .1}, 0);
      assert(point('middle_01_r').distanceTo(knob.clone().add(new Vector3(0, .040, -.016))) < .015);
      assert(point('head').distanceTo(head) < .0001);
      assert.deepEqual(source.attributes.position.array, original);
      seat.update(false, 0);
      assert(Math.abs(point('middle_01_l').distanceTo(rim) - (brz.radius + .036)) < .002, 'exterior returns to stock rim');
      lift.dispose();
      assert.equal(pedals.visible, false);
      assert.deepEqual(mesh.geometry.attributes.position.array, original);
      if (stock) assert.equal(stock.geometry, shared);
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

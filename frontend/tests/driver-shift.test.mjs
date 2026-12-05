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
  mesh.geometry.setAttribute('position', position);
  car.add(mesh);
  return car;
}

test('seated drivers follow the moving BRZ lever and all three pedals while steering', async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] }, appType: 'custom', logLevel: 'error' });
  try {
    const { prepareLocalHeroSeat } = await vite.ssrLoadModule('/src/vehicles/drivers/localHeroSeat.ts');
    const { prepareBrzGearLever, moveBrzGearLever } = await vite.ssrLoadModule('/src/vehicles/cockpit/brzGearLever.ts');
    const { GARAGE_STATIONS: {brz} } = await vite.ssrLoadModule('/src/game/preview/garageStations.ts');
    const car = await leverFixture(), mesh = car.getObjectByName('Mesh117_black1_0');
    car.updateWorldMatrix(true, true);
    const source = mesh.geometry, original = source.attributes.position.array.slice();
    const rim = new Vector3(...brz.rim);
    const toCar = new Matrix4().copy(car.matrixWorld).invert().multiply(mesh.matrixWorld);
    const vertex = (geometry, i) => new Vector3().fromBufferAttribute(geometry.attributes.position, i).applyMatrix4(toCar);
    const cap = [], fixed = [];
    for (let i = 0; i < source.attributes.position.count; i++) {
      const p = vertex(source, i);
      if (p.y > .555 && Math.abs(p.x) < .036 && p.z > .19 && p.z < .27) cap.push(i);
      if (p.y < .45 || Math.abs(p.x) > .04) fixed.push(i);
    }
    assert(cap.length && fixed.length);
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
      const pedals = frame.getObjectByName('garage-drive-pedals');
      const pedal = name => pedals.getObjectByName('garage-pedal-' + name);
      const distance = (side, name) => point('ball_' + side).distanceTo(frame.worldToLocal(
        pedal(name).children[1].localToWorld(new Vector3(0, 0, -.01))));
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
      seat.update(false, 0);
      assert.equal(pedals.visible, false);
      assert.deepEqual(mesh.geometry.attributes.position.array, original);
      seat.stop(); lever.dispose();
      assert.equal(mesh.geometry, source);
      assert(!frame.getObjectByName('garage-drive-pedals'));
      assert.equal(moveBrzGearLever(sex, 0, 0), undefined);
    }
  } finally { await vite.close(); }
});

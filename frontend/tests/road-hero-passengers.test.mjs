import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { PerspectiveCamera } from 'three';
import seatCatalog from '../../avenlab-server/src/assets/rideshare-seats.json' with { type: 'json' };
import { createCabinVisibility, roadPassengerSpot, roadPassengers } from '../src/vehicles/drivers/heroPassengers.ts';
import { passengerCabin } from '../src/vehicles/drivers/rideSharePassengers.ts';
import { bindSecondaryVehicleView } from '../src/vehicles/drivers/secondaryVehicleViews.ts';

test('booked players replace stale seats without renumbering the other party members', () => {
  const seats = roadPassengers([
    { player: 'cab', seats: ['rear_right', 'rear_center', 'rear_left'] },
    { player: 'next', seats: ['front_passenger'] },
  ], [{ driver: 'cab', rider: 'rider', seat: 'rear_center' }]);
  assert.deepEqual([...seats.get('cab').values()], [
    { seat: 'rear_right', index: 0 },
    { seat: 'rear_center', index: 0, rider: 'rider' },
    { seat: 'rear_left', index: 2 },
  ]);
  assert.deepEqual([...seats.get('next').values()], [{ seat: 'front_passenger', index: 0 }]);
});

test('every hero passenger fit places the pelvis at the existing seat height, with or without a hat', () => {
  for (const [model, profile] of Object.entries(seatCatalog.vehicles)) {
    for (const seat of seatCatalog.layouts[profile.layout]) for (const hat of [true, false]) {
      const spot = roadPassengerSpot(model, seat, hat);
      const { elements } = passengerCabin(model, seat)[hat ? 'hat' : 'bare'];
      assert.equal(spot.standing, false);
      assert.equal(spot.position[0], elements[12]);
      assert(Math.abs(spot.position[1] + .1 - elements[13]) < 1e-8);
      assert.equal(spot.position[2], elements[14]);
      assert(spot.floor < spot.position[1]);
    }
  }
  assert.equal(roadPassengerSpot('brz', 'third_row_left', false), undefined);
  assert.equal(roadPassengerSpot('tank', 'front_passenger', true), undefined);
});

test('only nearby visible occupied cabins are mounted, including mirror views', () => {
  const camera = new PerspectiveCamera(60, 1, .01, 100);
  const cars = Array.from({ length: 7 }, (_, id) => ({ id: String(id) }));
  const distances = [8, 11, 12, 14, 16, 89, -12];
  const read = id => distances[id] == null ? null : { position: [0, 0, -distances[id]] };
  const select = createCabinVisibility();
  const visible = (low = false) => select(cars, read, camera, 720, low);
  const first = visible();
  assert.deepEqual(first, ['0', '1', '2', '3']);
  assert.equal(visible(), first, 'unchanged selection preserves array identity');
  assert.deepEqual(visible(true), ['0', '1']);
  distances.splice(0, 5, null, null, null, null, null);
  assert.deepEqual(visible(), []);
  const mirror = new PerspectiveCamera(60, 1, .01, 100);
  mirror.rotation.y = Math.PI;
  const handle = bindSecondaryVehicleView('road-hero-passengers');
  try {
    handle.update(mirror, { width: 512, height: 512 });
    assert.deepEqual(visible(), ['6']);
    distances[6] = -33;
    assert.deepEqual(visible(), ['6'], 'keep a nearby rig across small changes in camera distance');
    distances[6] = -35;
    assert.deepEqual(visible(), []);
  } finally { handle.dispose(); }
});

test('game and preview modules cannot import the retired passenger renderers', async () => {
  for (const directory of ['src', 'previews']) {
    const root = new URL('../' + directory + '/', import.meta.url);
    for (const path of await readdir(root, { recursive: true })) {
      if (!/\.[cm]?[jt]sx?$/.test(path)) continue;
      // These modules have no runtime callers. Only the historical CPU benchmark and its tests use them.
      if (directory === 'src' && /^vehicles[\\/]drivers[\\/]driver(Batch|Geometry|Fleet)\.ts$/.test(path)) continue;
      const source = await readFile(new URL(path, root), 'utf8');
      assert.doesNotMatch(source, /["'`][^"' `\n]*\/(driverFleet|driverGeometry|driverBatch|busCrowd)(?:\.tsx?)?["'`]|createBusCrowd\(|createPassengerFleet\(|createDriverFleet\(/, path);
    }
  }
  const audit = await readFile(new URL('../previews/local-hero-driving-audit.ts', import.meta.url), 'utf8');
  assert.match(audit, /isCompleteRookDorian/);
  assert.doesNotMatch(audit, /villager-male\.glb/);
});

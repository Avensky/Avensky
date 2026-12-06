import test from 'node:test';
import assert from 'node:assert/strict';
import { BoxGeometry, Color, DoubleSide, Group, InstancedMesh, Matrix4, MeshBasicMaterial, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { GARAGE_STATIONS } from '../src/game/preview/garageStations.ts';
import { createDriverGeometries, DRIVER_CROWN, DRIVER_HAT_CROWN, DRIVER_PARTS } from '../src/vehicles/drivers/driverGeometry.ts';
import { createDriverBatch, createDriverPalette, updateDriverPalette } from '../src/vehicles/drivers/driverBatch.ts';
import { driverCabin } from '../src/vehicles/drivers/driverCabin.ts';
import { createCurbsideFleet } from '../src/vehicles/drivers/curbsideFleet.ts';
import { createDriverFleet, createPassengerFleet } from '../src/vehicles/drivers/driverFleet.ts';
import { createPassengerSelector, createPlayerPassengerSelector, passengerAppearance, passengerCabin } from '../src/vehicles/drivers/rideSharePassengers.ts';
import seatCatalog from '../../avenlab-server/src/assets/rideshare-seats.json' with { type: 'json' };
import { driverVisible } from '../src/vehicles/drivers/driverVisibility.ts';
import { createPassengerCameraFocus } from '../src/game/hub/hubPassengerCamera.ts';
import { HubCameraObstruction } from '../src/game/hub/hubCameraObstruction.ts';

const appearance = { body: 'female', skin: '#d49673', hair: '#4a251b', hairStyle: 'long', headwear: 'hat', headwearColor: '#eed29a', top: '#6f203f', bottom: '#172b4a' };
const near = (actual, expected) => assert(Math.abs(actual - expected) < 1e-6, `${actual} differs from ${expected}`);
function camera() {
  const value = new PerspectiveCamera(60, 1, .1, 3000);
  value.position.set(0, 1, 8); value.lookAt(0, .6, 0); value.updateMatrixWorld();
  return value;
}
const totalInstances = fleet => Object.values(fleet.batches).reduce((sum, mesh) => sum + mesh.count, 0);

test('all offered seats occupy distinct cabin positions and respect right- and left-hand driver stations', () => {
  for (const [vehicle, profile] of Object.entries(seatCatalog.vehicles)) {
    const [x, , z] = GARAGE_STATIONS[vehicle].seat;
    assert.deepEqual(profile.driverSeatXZ, [x, z], `${vehicle} server cabin matches authored driving station`);
    const station = GARAGE_STATIONS[vehicle], taken = new Set([station.seat.toString()]);
    let backZ = Infinity;
    for (const seat of seatCatalog.layouts[profile.layout]) {
      const cabin = passengerCabin(vehicle, seat);
      const { x, y, z } = new Vector3().setFromMatrixPosition(cabin.bare);
      assert(!taken.has([x,y,z].toString()), vehicle + ' · ' + seat);
      taken.add([x,y,z].toString());
      assert(y + DRIVER_CROWN < station.roof);
      if (seat === 'front_passenger') {
        near(x, -station.seat[0]); near(z, station.seat[2]);
      } else {
        assert(z < station.seat[2] - .5);
        assert.equal(Math.sign(x), seat.endsWith('right') ? -1 : seat.endsWith('left') ? 1 : 0);
        if (seat === 'rear_right') backZ = z;
        if (seat.startsWith('third_row')) assert(z < backZ - .5);
      }
    }
  }
  assert.equal(passengerCabin('supra', 'rear_right'), null);
  assert.equal(passengerCabin('sierra', 'third_row_right'), null);
  assert.equal(passengerCabin('tank', 'front_passenger'), null);
});

test('a boarded party renders on the moving car and repeat dispatch polls keep its instance buffers', () => {
  const select = createPassengerSelector();
  const seated = [{ player: 'local', seats: ['rear_right', 'rear_left'] }, { player: 'peer', seats: ['front_passenger'] }];
  const current = select({ board: { rideshare_cars: seated } });
  assert.equal(select({ board: { rideshare_cars: structuredClone(seated) } }), current);
  assert.deepEqual(select({ board: null }), []);
  const positions = { local: [-2,0,-1], peer: [2,0,-2] };
  const riders = createPassengerFleet([{ id: 'local', vehicle_id: 'brz' }, { id: 'peer', vehicle_id: 'supra' }], current, {
    pose: id => ({ position: positions[id], rotation: [0,0,0,1] }),
    offset: (_, out) => out.set(0,0,0), appearance: () => assert.fail('riders have their own appearance'),
  });
  try {
    riders.update(camera(), 800, 0, false);
    assert.equal(riders.batches.skin.count, 3);
    assert.equal(riders.batches.bottom.count, 3);
    const matrix = new Matrix4();
    riders.batches.skin.getMatrixAt(0, matrix);
    near(matrix.elements[12], positions.local[0] + passengerCabin('brz', 'rear_right').bare.elements[12]);
    const before = matrix.elements[14];
    positions.local[2] -= 1;
    riders.update(camera(), 800, .02, false);
    riders.batches.skin.getMatrixAt(0, matrix);
    near(matrix.elements[14], before - 1);
    riders.batches.skin.getMatrixAt(2, matrix);
    near(matrix.elements[12], positions.peer[0] + passengerCabin('supra', 'front_passenger').bare.elements[12]);
  } finally { riders.dispose(); }
});

test('a live player keeps their own appearance in the carrying vehicle without overlapping the driver or a stale NPC', () => {
  const select = createPlayerPassengerSelector();
  const people = (stage, seat) => ({ walker: { taxi: { live: true, stage, driver: 'brz-driver', seat } } });
  assert.deepEqual(select({ actors: people('ready', undefined) }), []);
  const players = select({ actors: people('riding', 'rear_right') });
  assert.deepEqual(players, [{ rider: 'walker', driver: 'brz-driver', seat: 'rear_right' }]);
  assert.equal(select({ actors: people('riding', 'rear_right') }), players);
  assert.deepEqual(select({ actors: { walker: { taxi: { stage: 'riding' } } } }), []);
  const looks = [], moves = [], car = { id: 'brz-driver', vehicle_id: 'brz' };
  const riders = createPassengerFleet([car], [{ player: car.id, seats: ['rear_right'] }], {
    appearance: id => { looks.push(id); return appearance; },
    pose: id => { moves.push(id); return { position: [0,0,0], rotation: [0,0,0,1] }; },
    offset: (_, out) => out.set(0,0,0),
  }, players);
  try {
    riders.update(camera(), 800, 0, false);
    assert.deepEqual(looks, ['walker']); assert.deepEqual(moves, [car.id]);
    assert.equal(riders.batches.skin.count, 1); assert.equal(riders.batches.hat.count, 1);
    const skin = new Color(); riders.batches.skin.getColorAt(0, skin);
    near(skin.r, new Color(appearance.skin).r);
  } finally { riders.dispose(); }

  // Test the passenger geometry itself against the seated driver's eye, including
  // the short BRZ back seats, both steering sides and a front-only sports car.
  const person = createDriverGeometries('passenger'), point = new Vector3();
  try {
    for (const [model, profile] of Object.entries(seatCatalog.vehicles)) {
      const eye = new Vector3(0,.65,.055).applyMatrix4(driverCabin(model).bare);
      for (const seat of seatCatalog.layouts[profile.layout]) {
        const fit = passengerCabin(model, seat).hat;
        for (const part of Object.values(person)) {
          const vertices = part.getAttribute('position');
          for (let i = 0; i < vertices.count; i++) {
            point.fromBufferAttribute(vertices, i).applyMatrix4(fit);
            assert(point.distanceTo(eye) > .25, model + ' · ' + seat + ' intersects driver view');
          }
        }
      }
    }
  } finally { Object.values(person).forEach(part => part.dispose()); }
});
function palette(value = appearance) {
  const result = createDriverPalette(); updateDriverPalette(result, value); return result;
}

test('the live passenger camera orbits the exact moving seat and ignores only the carrying vehicle instance', () => {
  const read = createPassengerCameraFocus(), offset = new Vector3(.04,-.61,.08);
  const turn = new Quaternion().setFromAxisAngle(new Vector3(0,1,0), Math.PI / 3);
  const pose = { position: [15,3,-22], rotation: turn.toArray() };
  for (const seat of ['rear_right', 'third_row_right', 'front_passenger']) {
    const frame = read('fortuner', seat, pose, offset);
    const expected = new Vector3(0,.65,-.025).applyMatrix4(passengerCabin('fortuner', seat).bare)
      .add(offset).applyQuaternion(turn).add(new Vector3(...pose.position));
    near(frame.position.distanceTo(expected), 0); near(frame.yaw, Math.PI / 3);
    if (seat === 'front_passenger') assert(passengerCabin('fortuner', seat).bare.elements[12] > 0, 'opposite this right-hand driver');
  }
  const before = read('fortuner', 'third_row_left', pose, offset).position.clone();
  pose.position[2] += 8;
  near(read('fortuner', 'third_row_left', pose, offset).position.distanceTo(before), 8);

  const geometry = new BoxGeometry(2,2,2), material = new MeshBasicMaterial({ side: DoubleSide });
  const cars = new InstancedMesh(geometry, material, 2), eye = new Vector3(), anchor = new Vector3();
  try {
    cars.userData.cameraVehicleRoster = [{ id: 'carrier' }, { id: 'neighbour' }];
    cars.setMatrixAt(0, new Matrix4()); cars.setMatrixAt(1, new Matrix4().makeTranslation(0,0,-4));
    cars.updateMatrixWorld();
    const camera = new HubCameraObstruction(), objects = [cars];
    const reach = (carrier, at) => camera.constrain(anchor, eye.set(0,0,-7), objects, at, carrier).distanceTo(anchor);
    near(reach('carrier', 0), 2.7);
    near(reach('carrier', 2), 2.7);
    near(reach(undefined, 3), .7);
    near(reach('neighbour', 4), .7);
  } finally { cars.dispose(); geometry.dispose(); material.dispose(); }
});

test('the driver silhouette has a fixed geometry budget, three body shapes and no textures or skinning', () => {
  const geometries = createDriverGeometries();
  try {
    const triangles = part => geometries[part].index.count / 3;
    for (const body of ['female', 'male', 'neutral']) {
      const worstCase = ['skin', body, 'bottom', 'longHair', 'hat'].reduce((sum, part) => sum + triangles(part), 0);
      assert(worstCase <= 650, `${body}: ${worstCase} triangles`);
    }
    const shoulderWidth = body => {
      const positions = geometries[body].getAttribute('position');
      let width = 0;
      for (let i = 0; i < positions.count; i++) if (positions.getY(i) > .40) width = Math.max(width, Math.abs(positions.getX(i)));
      return width;
    };
    assert(shoulderWidth('female') < shoulderWidth('neutral'));
    assert(shoulderWidth('neutral') < shoulderWidth('male'));
    for (const geometry of Object.values(geometries)) {
      assert.deepEqual(Object.keys(geometry.attributes).sort(), ['normal', 'position']);
      for (const attribute of Object.values(geometry.attributes)) assert(attribute.array.every(Number.isFinite));
      assert(geometry.boundingBox.max.y <= DRIVER_HAT_CROWN + 1e-6);
    }
  } finally { Object.values(geometries).forEach(geometry => geometry.dispose()); }
});

test('64 occupants share eight possible draws and only changed instance buffers are uploaded', () => {
  const batch = createDriverBatch(64), colors = palette(), transform = new Matrix4();
  try {
    const frame = () => {
      batch.begin();
      for (let i = 0; i < 64; i++) batch.add(transform.makeTranslation(i, 0, 0), appearance, colors);
      batch.end();
    };
    frame();
    assert.equal(batch.root.children.length, 8);
    assert.equal(batch.root.children.filter(mesh => mesh.visible).length, 5);
    assert.equal(batch.batches.skin.count, 64);
    const versions = Object.values(batch.batches).map(mesh => [mesh.instanceMatrix.version, mesh.instanceColor.version]);
    frame();
    assert.deepEqual(Object.values(batch.batches).map(mesh => [mesh.instanceMatrix.version, mesh.instanceColor.version]), versions);
    const dye = { ...appearance, top: '#4477aa' }; updateDriverPalette(colors, dye);
    frame();
    assert.equal(batch.batches.female.instanceMatrix.version, versions[1][0]);
    assert.equal(batch.batches.female.instanceColor.version, versions[1][1] + 1);
    const top = new Color(); batch.batches.female.getColorAt(5, top);
    const expected = new Color(dye.top); near(top.r, expected.r); near(top.g, expected.g); near(top.b, expected.b);
    for (const mesh of Object.values(batch.batches)) {
      assert.equal(mesh.material, batch.batches.skin.material);
      assert.equal(mesh.material.map, null); assert.equal(mesh.castShadow, false); assert.equal(mesh.receiveShadow, false);
    }
    batch.begin(); batch.end(); assert.equal(totalInstances(batch), 0);
  } finally { batch.dispose(); }
});

test('every supported cabin reuses the calibrated seat side and keeps hair or headwear under the roof', () => {
  for (const [model, station] of Object.entries(GARAGE_STATIONS)) {
    const cabin = driverCabin(model);
    if (station.kind === 'bridge') { assert.equal(cabin, null); continue; }
    for (const [fit, crown] of [[cabin.bare, DRIVER_CROWN], [cabin.hat, DRIVER_HAT_CROWN]]) {
      const hip = new Vector3().setFromMatrixPosition(fit);
      near(hip.x, station.seat[0]); near(hip.z, station.seat[2]);
      assert(hip.y <= station.seat[1]);
      assert(hip.y + crown * cabin.units <= station.roof - .024 * cabin.units);
    }
  }
  assert.equal(driverCabin(' Toyota_AE86 ').model, 'ae86');
  assert.equal(driverCabin('scion-fr-s').model, 'brz');
  assert.equal(driverCabin('camaro-2017').model, 'camaro');
  assert.equal(driverCabin('toyota-a90').model, 'supra');
  assert.equal(driverCabin('unknown'), null);
});

test('pixel visibility has a stable enter/leave band and respects low-detail mode', () => {
  assert.equal(driverVisible(8, true, false), true);
  assert.equal(driverVisible(7, true, false), false);
  assert.equal(driverVisible(7, true, true), true);
  assert.equal(driverVisible(5, true, true), false);
  assert.equal(driverVisible(11, true, false, true), false);
  assert.equal(driverVisible(10, true, true, true), true);
  assert.equal(driverVisible(200, false, true), false);
  for (const value of [NaN, Infinity, -1]) assert.equal(driverVisible(value, true, true), false);
});

test('the live frame path draws occupied cars only and updates or removes appearances without roster changes', () => {
  const cars = [{ id: 'driver', vehicle_id: 'ae86' }, { id: 'empty', vehicle_id: 'brz' }];
  const appearances = new Map([['driver', appearance]]), reads = [];
  const fleet = createDriverFleet(cars, {
    appearance: id => appearances.get(id),
    pose: id => { reads.push(id); return { position: [0, 0, 0], rotation: [0, 0, 0, 1] }; },
    offset: (_car, out) => out.set(0, 0, 0),
  });
  try {
    const view = camera(); fleet.update(view, 800, 0, false);
    assert.deepEqual(reads, ['driver']); assert.equal(totalInstances(fleet), 5);
    const changed = { ...appearance, body: 'male', skin: '#553322', top: '#4477aa', hairStyle: 'none', headwear: 'none' };
    appearances.set('driver', changed);
    fleet.update(view, 800, .02, false);
    assert.equal(fleet.batches.male.count, 1); assert.equal(fleet.batches.female.count, 0);
    assert.equal(fleet.batches.hat.count, 0); assert.equal(fleet.batches.longHair.count, 0);
    const color = new Color(); fleet.batches.skin.getColorAt(0, color);
    const expected = new Color(changed.skin); near(color.r, expected.r); near(color.g, expected.g); near(color.b, expected.b);
    appearances.delete('driver');
    const before = reads.length; fleet.update(view, 800, .03, false);
    assert.equal(reads.length, before); assert.equal(totalInstances(fleet), 0);
    assert(Object.values(fleet.batches).every(mesh => !mesh.visible));
  } finally { fleet.dispose(); }
});

test('the driver follows the shared interpolated body pose and the same local visual offset', () => {
  const rotation = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), .7);
  const pose = { position: [0, .7, -2], rotation: rotation.toArray() };
  const fleet = createDriverFleet([{ id: 'driver', vehicle_id: 'ae86' }], {
    appearance: () => appearance, pose: () => pose, offset: (_car, out) => out.set(0, -.855, 0),
  });
  try {
    fleet.update(camera(), 800, 0, false);
    assert.equal(fleet.batches.skin.count, 1);
    const actual = new Matrix4(); fleet.batches.skin.getMatrixAt(0, actual);
    const expected = new Matrix4().compose(new Vector3(...pose.position).add(new Vector3(0, -.855, 0).applyQuaternion(rotation)), rotation, new Vector3(1, 1, 1)).multiply(driverCabin('ae86').hat);
    actual.elements.forEach((value, index) => near(value, expected.elements[index]));
    pose.position[0] += .4;
    fleet.update(camera(), 800, .02, false);
    fleet.batches.skin.getMatrixAt(0, actual); near(actual.elements[12], expected.elements[12] + .4);
  } finally { fleet.dispose(); }
});

test('tiny or off-screen occupants stop pose work between visibility polls', () => {
  let reads = 0;
  const pose = { position: [0, 0, -1000], rotation: [0, 0, 0, 1] };
  const fleet = createDriverFleet([{ id: 'driver', vehicle_id: 'ae86' }], {
    appearance: () => appearance, pose: () => { reads++; return pose; }, offset: (_car, out) => out.set(0, 0, 0),
  });
  try {
    const view = camera(); fleet.update(view, 800, 0, false); assert.equal(reads, 1); assert.equal(totalInstances(fleet), 0);
    fleet.update(view, 800, .02, false); fleet.update(view, 800, .08, false); assert.equal(reads, 1);
    pose.position = [1000, 0, 0]; fleet.update(view, 800, .11, false); assert.equal(reads, 2); assert.equal(totalInstances(fleet), 0);
    pose.position = [0, 0, 0]; fleet.update(view, 800, .22, false); assert.equal(fleet.batches.skin.count, 1);
  } finally { fleet.dispose(); }
});

test('each committed fleet owns and releases its geometry, instance buffers and one material once', () => {
  for (let mount = 0; mount < 2; mount++) {
    const batch = createDriverBatch(2), parent = new Group(), disposed = { mesh: 0, geometry: 0, material: 0 };
    parent.add(batch.root);
    for (const part of DRIVER_PARTS) {
      batch.batches[part].addEventListener('dispose', () => disposed.mesh++);
      batch.batches[part].geometry.addEventListener('dispose', () => disposed.geometry++);
    }
    batch.batches.skin.material.addEventListener('dispose', () => disposed.material++);
    batch.dispose(); batch.dispose();
    assert.deepEqual(disposed, { mesh: 8, geometry: 8, material: 1 });
    assert.equal(batch.root.parent, null); assert.equal(batch.root.children.length, 0); assert.equal(parent.children.length, 0);
  }
});

test('NPCs follow the surveyed curb and door path, keep their clothes in each assigned seat, and walk away', () => {
  const crowd = createCurbsideFleet(), view = camera(), matrix = new Matrix4(), color = new Color();
  const id = 'curb:3:15', seats = ['rear_right','rear_left'];
  const waiting = { id, phase: 'waiting', yaw: Math.PI / 2, positions: [[-2,.12,-1],[-2,.12,0]] };
  const boarding = { ...waiting, phase: 'boarding', driver: 'driver', seats, progress: 0, duration_s: 4,
    doors: [[0,.12,-3],[0,.12,-2]], via: [[-2,.12,-3],[-2,.12,-2]] };
  const position = i => {
    crowd.batches.skin.getMatrixAt(i, matrix);
    return new Vector3().setFromMatrixPosition(matrix);
  };
  let cab;
  try {
    crowd.update([waiting], view, 800, 0, false);
    assert.equal(crowd.batches.skin.count, 2); assert.equal(crowd.batches.leg.count, 4);
    near(position(0).x, -2); near(position(0).y, .12 + .894); near(position(1).z, 0);
    near(matrix.elements[8], 1);
    const tops = [];
    for (let i = 0; i < 2; i++) {
      const appearance = passengerAppearance(id, i);
      const sameBodyBefore = Array.from({ length: i }, (_, j) => passengerAppearance(id, j).body).filter(body => body === appearance.body).length;
      crowd.batches[appearance.body].getColorAt(sameBodyBefore, color); tops.push(color.getHexString());
      assert.equal(tops[i], appearance.top.slice(1).toLowerCase());
    }
    const frames = [boarding];
    crowd.update(frames, view, 800, 1, false);
    crowd.update(frames, view, 800, 1.35, false);
    near(position(0).x,-2); assert(position(0).z < -1); near(position(1).z, 0);
    crowd.update(frames, view, 800, 2.52, false);
    near(position(0).x, -2); near(position(0).z, -3); // 50% of the first member's walk: round the bumper.
    const before = position(0).clone();
    crowd.update([{ ...boarding, progress: .2 }], view, 800, 2.52, false);
    near(position(0).distanceTo(before), 0); // delayed poll never pulls a walker backward
    const newDoors = boarding.doors.map(([x,y,z]) => [x+.4,y,z]);
    crowd.update([{ ...boarding, doors: newDoors, progress: 0 }], view, 800, 3, false);
    near(position(0).x, -2); near(position(0).z, -1); // a second stop after interrupted boarding
    crowd.update([{ ...boarding, progress: 1 }], view, 800, 5, false);
    assert.equal(crowd.batches.skin.count, 1);
    near(position(0).x, 0); near(position(0).z, -2); // the last rider at the door
    crowd.update([], view, 800, 5.1, false);
    assert.equal(totalInstances(crowd), 0);
    const select = createPassengerSelector();
    const car = { player: 'driver', seats, party: id };
    const cars = select({ board: { rideshare_cars: [car] } });
    assert.notEqual(cars, select({ board: { rideshare_cars: [{ ...car, party: 'new party' }] } }));
    cab = createPassengerFleet([{ id: 'driver', vehicle_id: 'brz' }], cars, {
      pose: () => ({ position:[0,0,0], rotation:[0,0,0,1] }), offset: (_, out) => out.set(0,0,0), appearance: () => null,
    });
    cab.update(view, 800, 5.1, false);
    for (let i = 0; i < 2; i++) {
      const { body } = passengerAppearance(id, i);
      const index = i === 1 && body === passengerAppearance(id, 0).body ? 1 : 0;
      cab.batches[body].getColorAt(index, color); assert.equal(color.getHexString(), tops[i]);
    }
    const alighting = { ...boarding, phase: 'alighting' };
    crowd.update([alighting], view, 800, 7, false);
    assert.equal(crowd.batches.skin.count, 1);
    near(position(0).x, 0); near(position(0).z, -3); // the first rider steps out
    crowd.update([{ ...alighting, progress: .38 }], view, 800, 8.52, false);
    near(position(0).x, -2); near(position(0).z, -3);
    crowd.update([{ ...alighting, progress: 1 }], view, 800, 11, false);
    near(position(0).x, -2); near(position(1).z, 0);
    crowd.update(undefined, view, 800, 12, false);
    assert.equal(totalInstances(crowd), 0);
  } finally { crowd.dispose(); cab?.dispose(); }
});

test('idle curb groups share bounded draw calls, reuse buffers across polls and cull in low detail', () => {
  const crowd = createCurbsideFleet(), view = camera();
  const party = { id: 'test', phase:'waiting', positions: [[0,0,-1]] };
  const parties = Array.from({ length: 12 }, (_, i) => ({ ...party, id: 'group-' + i,
    positions: Array.from({ length: 6 }, (_, j) => [(j - 2.5) * .6, 0, -1 - i * 1.4]) }));
  try {
    crowd.update(parties, view, 800, 0, true);
    assert.equal(crowd.batches.skin.count, 72); assert.equal(crowd.batches.arm.count,144);
    assert(Object.values(crowd.batches).filter(mesh => mesh.visible).length <= 10);
    const versions = () => Object.values(crowd.batches).map(mesh => [mesh.instanceMatrix.version, mesh.instanceColor.version]);
    const before = versions();
    crowd.update(structuredClone(parties), view, 800, .25, true);
    assert.deepEqual(versions(), before);
    crowd.update([{ ...party, positions:[[0,0,-1000],[5000,0,0]] }], view, 800, .5, true);
    assert.equal(totalInstances(crowd), 0);
  } finally { crowd.dispose(); }
});

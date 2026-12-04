import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { DataTexture, Group, PerspectiveCamera, Vector2 } from 'three';
import { coverSize, coverSpan, rainCover, rainHeightField, rainRoofUpdate, rainShelter } from '../src/world/rainCover.ts';

const loop = JSON.parse(readFileSync(new URL(
  '../../avenlab-server/src/assets/blocks/harbor_loop_colliders.json', import.meta.url
), 'utf8'));

// Match the nearest-filtered texture query for a visible point along a streak.
function covered(field, x, y, z) {
  const i = Math.floor((x - field.left) * coverSize / coverSpan);
  const j = Math.floor((z - field.top) * coverSize / coverSpan);
  assert.ok(i >= 0 && j >= 0 && i < coverSize && j < coverSize);
  const above = field.heights[j * coverSize + i] - y;
  return above > 0 && above <= 120;
}

test('the workshop and tunnel keep their foreground dry while rain falls across the opening', () => {
  const field = rainHeightField(loop);
  const shelter = rainShelter(loop);
  for (const [x, insideZ, outsideZ, kind] of [[-383, -310, -304, 'roof'], [-540, 77, 84, 'tunnel']]) {
    for (const eyeZ of [insideZ, outsideZ]) {
      field.update(x, eyeZ);
      assert.equal(covered(field, x, 2, insideZ), true);
      assert.equal(covered(field, x, 2, outsideZ), false);
      assert.equal(covered(field, x, 10, insideZ), false);
      assert.equal(shelter(x, 2, insideZ), kind);
      assert.equal(shelter(x, 2, outsideZ), 'street');
    }
  }
});

test('recentring preserves world-space cover and avoids rebuilding as a parked camera sways', () => {
  const field = rainHeightField(loop);
  assert.equal(field.update(-384, -320), true);
  const data = field.heights;
  assert.equal(covered(field, -380, 3, -307), true);
  for (const x of [-376.1, -375.9, -376.1]) assert.equal(field.update(x, -320), false);
  assert.equal(field.update(-372, -320), true);
  assert.equal(field.heights, data);
  assert.equal(covered(field, -380, 3, -307), true);
  assert.equal(covered(field, -380, 3, -306), false);
  assert.equal(field.update(420, -420), true);
  assert.equal(covered(field, 420, 3, -420), false);
});

test('rotated sloping roofs agree with point sensors across fixed grid offsets and repeated cells', () => {
  const roof = { solid: true, position: [0, 5, 0], size: [16, 1, 6], yaw: 90, piece: 'urban-tunnel-shell',
    parts: [{ shape: 'box', position: [0, .5, 0], size: [1, 1, 1], rise: 4 }] };
  for (const repeat of [true, false]) {
    const map = { cell: [24, 24], layout: { kind: 'fixed_grid', origin: [-1, 1] },
      authored_layout: { repeat, objects: [roof] } };
    const field = rainHeightField(map);
    field.update(-12, 24);
    const sensor = rainCover(map);
    for (const [x, y, z, expected] of [
      [-24, 5, 18, true], [-24, 5, 30, false], [-20, 1, 24, false], [0, 2, 24, repeat],
    ]) {
      assert.equal(sensor(x, y, z), expected);
      assert.equal(covered(field, x, y, z), expected);
    }
  }
});

test('the rear camera and cockpit share a parked roof field and follow the car through a tunnel', () => {
  const field = rainHeightField(loop);
  const update = rainRoofUpdate(field);
  const texture = new DataTexture(field.heights, coverSize, coverSize);
  const origin = new Vector2();
  const material = { uniforms: { roofOrigin: { value: origin }, roofHeight: { value: texture } } };
  const car = new Group(), camera = new PerspectiveCamera(), rearCamera = new PerspectiveCamera();
  car.add(rearCamera);
  rearCamera.position.set(0, 1, -2);
  car.position.set(-384, 0, -320);
  car.rotation.y = Math.PI / 2;
  function drawFrame() {
    camera.position.copy(car.position);
    car.updateMatrixWorld();
    camera.updateMatrixWorld();
    for (const eye of [rearCamera, camera]) update(null, null, eye, null, material);
  }
  drawFrame();
  assert.equal(texture.version, 1);
  assert.equal(covered(field, -380, 3, -307), true);
  drawFrame();
  assert.equal(texture.version, 1, 'both cameras reuse the same world-space texture while parked');
  car.position.set(-540, 0, 77);
  drawFrame();
  assert.equal(texture.version, 2, 'moving to the tunnel refreshes the installed texture once');
  assert.deepEqual(origin.toArray(), [field.left, field.top]);
  assert.equal(covered(field, -540, 2, 77), true);
  assert.equal(covered(field, -540, 2, 84), false);
  texture.dispose();
});

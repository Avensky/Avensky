import test from 'node:test';
import assert from 'node:assert/strict';
import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';
import { tennisContactNormals } from '../src/game/characters/fittedWardrobe/tennisContactNormals.mjs';

test('tennis sleeve lighting follows a lifted seam and restores its authored shading', () => {
  const geom = new BufferGeometry().setIndex([0, 1, 2, 3, 4, 5]);
  geom.setAttribute('position', new Float32BufferAttribute([
    .15, 1.24, 0, .17, 1.24, 0, .15, 1.26, 0,
    .17, 1.24, 0, .17, 1.26, 0, .15, 1.26, 0,
  ], 3));
  geom.setAttribute('normal', new Float32BufferAttribute(Array.from({length: 6}, () => [0, 0, 1]).flat(), 3));
  const fitted = geom.clone();
  const handle = tennisContactNormals(geom, fitted);
  fitted.attributes.position.setZ(0, .012);
  handle.apply([0]);
  const at = i => new Vector3().fromBufferAttribute(fitted.attributes.normal, i);
  assert.ok(at(0).x > .3 && at(0).y > .3);
  assert.ok(at(1).x > .12 && at(1).x < at(0).x);
  assert.deepEqual(at(1), at(3));
  assert.deepEqual(at(2), at(5));
  assert.deepEqual(at(4), new Vector3(0, 0, 1));
  handle.reset();
  assert.deepEqual(fitted.attributes.normal.array, geom.attributes.normal.array);
});

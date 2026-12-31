import test from 'node:test';
import assert from 'node:assert/strict';
import { BoxGeometry, InstancedMesh, Matrix4, MeshStandardMaterial, Vector3 } from 'three';
import { createDebrisUpdater, debrisCount, showDebris } from '../src/world/tornadoDebris.ts';
import { tornadoAt } from '../src/world/tornadoTrack.ts';
import { roadWetness, weatherAt, weatherSchedule } from '../src/world/weather.ts';

// bin-barrio-approach-0 on the committed regional layout. These sample the
// existing weather field, independent of any future mission admission.
test('Barrio Logan gets opposing eyewalls separated by a wet road in a calm eye', () => {
  const x = 87.8852, z = 134.74215;
  for (const offset of [0, weatherSchedule]) {
    const [first, eye, second] = [641, 656, 671].map(t => weatherAt(offset + t, x, z));
    assert.ok(first.rain > .99 && first.windZ > 19);
    assert.ok(eye.rain < .01 && eye.windMps < 1);
    assert.ok(roadWetness(offset + 656, x, z) > .5);
    assert.ok(second.rain > .99 && second.windZ < -19);
  }
});

test('tumbling scenery respects contact, reduced motion and the existing distance cutoff', () => {
  assert.equal(showDebris(1, 179.9, false), true);
  assert.equal(showDebris(1, 180, false), false);
  assert.equal(showDebris(1, 50, true), false);
  for (const t of [990, 1037]) assert.equal(showDebris(tornadoAt(true, t).contact, 50, false), false);
});

test('one 36-box batch stays inside the strip and reconstructs the same poses after a seek', () => {
  assert.equal(debrisCount, 36);
  const mesh = new InstancedMesh(new BoxGeometry(), new MeshStandardMaterial(), debrisCount);
  const draw = createDebrisUpdater();
  const pose = new Matrix4(), corner = new Vector3();
  try {
    draw(mesh, 32, 1);
    const first = mesh.instanceMatrix.array.slice();
    const palette = mesh.instanceColor;
    assert.equal(palette.count, debrisCount);
    assert.ok(new Set(palette.array).size > 10);
    const revision = palette.version;
    // Check actual box corners, including the tips of the longest rails.
    for (let t = 994.125; t < 1034; t += .25) {
      const event = tornadoAt(true, t);
      draw(mesh, event.age, event.contact);
      for (let i = 0; i < debrisCount; i++) {
        mesh.getMatrixAt(i, pose);
        for (let flags = 0; flags < 8; flags++) {
          corner.set(flags & 1 ? .5 : -.5, flags & 2 ? .5 : -.5, flags & 4 ? .5 : -.5).applyMatrix4(pose);
          assert.ok(corner.y >= 0 && corner.y < 16);
          assert.ok(Math.hypot(corner.x, corner.z) < 10);
        }
      }
    }
    assert.notDeepEqual(mesh.instanceMatrix.array, first);
    assert.equal(mesh.instanceColor, palette);
    assert.equal(palette.version, revision);
    const repeat = tornadoAt(true, 1014 + weatherSchedule);
    createDebrisUpdater()(mesh, repeat.age, repeat.contact);
    assert.deepEqual(mesh.instanceMatrix.array, first);
  } finally {
    mesh.dispose();
    mesh.geometry.dispose();
    mesh.material.dispose();
  }
});

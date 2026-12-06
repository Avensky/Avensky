import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import RAPIER from '@dimforge/rapier3d-compat';
import { terrainIndices } from '../src/worldBuilder/document/terrainGrid.ts';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const map = read('../../avenlab-server/src/assets/blocks/american_three_cities_colliders.json');
const catalog = read('../../avenlab-server/src/assets/models/tricity-buildings.json');
const survey = read('./fixtures/three-cities-drive.json');

// Model the same supported shape families as authored_layout.rs for this installed map.
// Keeping each authored object on its body identifies the actual surface under each wheel.
function makeWorld() {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  const assets = new Map(catalog.assets.map(asset => [asset.id, asset]));
  const mesh = (vertices, indices) => RAPIER.ColliderDesc.trimesh(
    Float32Array.from(vertices.flat()), Uint32Array.from(indices.flat()),
  );
  for (const object of map.authored_layout.objects.filter(o => o.solid)) {
    const halfYaw = object.yaw * Math.PI / 360;
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed()
      .setTranslation(...object.position)
      .setRotation({ x: 0, y: Math.sin(halfYaw), z: 0, w: Math.cos(halfYaw) }));
    body.userData = object;
    const scalePoint = point => point.map((value, i) => value * object.size[i]);
    if (object.model) {
      const asset = assets.get(object.model.asset);
      assert.ok(asset, object.model.asset);
      for (const part of asset.colliders) {
        if (!object.model.visible[part.role] || !object.model.collision[part.role]) continue;
        const vertices = part.vertices.map(p => scalePoint(p).map((v, i) => v / asset.size[i]));
        world.createCollider(mesh(vertices, part.indices), body);
      }
      continue;
    }
    if (object.terrain) {
      world.createCollider(mesh(object.terrain.points.map(scalePoint), terrainIndices(object.terrain)), body);
    }
    for (const part of object.parts.filter(p => p.solid !== false)) {
      assert.equal(part.shape, 'box', 'extend the probe for the new authored shape');
      const [hx, hy, hz] = scalePoint(part.size).map(v => v / 2);
      let shape;
      if (part.rise != null) {
        const dy = part.rise * object.size[1] / 2;
        const vertices = [];
        for (const side of [-1, 1]) for (const y of [-hy, hy]) for (const z of [-hz, hz]) {
          vertices.push(side * hx, y + side * dy, z);
        }
        shape = RAPIER.ColliderDesc.convexHull(Float32Array.from(vertices));
      } else {
        shape = RAPIER.ColliderDesc.cuboid(hx, hy, hz);
      }
      world.createCollider(shape.setTranslation(...scalePoint(part.position)), body);
    }
  }
  world.step();
  return world;
}

test('both wheel tracks reach all three districts, the viaduct, lower crossing, tunnel and civic P1', async t => {
  await RAPIER.init();
  const world = makeWorld();
  t.after(() => world.free());
  let samples = 0;
  function support(label, x, y, z, from = y + 0.8, expectedId) {
    const hit = world.castRayAndGetNormal(new RAPIER.Ray({ x, y: from, z }, { x: 0, y: -1, z: 0 }), 9, true);
    assert.ok(hit, `${label} lacks driving support at ${x}, ${z}`);
    const height = from - hit.toi;
    const object = hit.collider.parent().userData;
    assert.ok(hit.normal.y > 0.8 && Math.abs(height - y) < 0.12,
      `${label} hits ${object.id} at ${height.toFixed(3)} m, expected ${y.toFixed(3)} m at ${x}, ${z}`);
    if (expectedId) assert.equal(object.id, expectedId);
    samples++;
  }
  for (const marker of [...map.team_spawns.red, ...map.team_spawns.blue]) {
    for (const dx of [-1.15, 1.15]) for (const dz of [-0.8, 0.8]) {
      support('spawn', marker.local[0] + dx, marker.surface_y, marker.local[1] + dz);
    }
  }
  for (const [x, y, z] of survey.destinations) support('destination', x, y, z);
  for (const { id, points } of survey.roads) {
    for (let i = 1; i < points.length; i++) {
      const [a, b] = [points[i - 1], points[i]];
      const dx = b[0] - a[0], dz = b[2] - a[2];
      const length = Math.hypot(dx, dz), steps = Math.ceil(length / 6);
      for (let j = 0; j <= steps; j++) {
        const [x, y, z] = a.map((value, k) => value + (b[k] - value) * j / steps);
        for (const offset of [-1.1, 1.1]) {
          support(id, x - dz * offset / length, y, z + dx * offset / length);
        }
      }
    }
  }
  // A ray from above street level must reach the ramp even at the bottom of the cut.
  for (const [x, y] of survey.garageRamp.slice(1, -1)) {
    for (const z of [-26.5, -24.5, -22.5]) support('garage entrance', x, y, z, 1.2);
  }
  for (const x of [1625.5, 1634, 1642]) support('P1', x, -5.94, -24.5, -2.3, 'p1-floor');
  assert.equal(survey.roads.length, 25);
  assert.equal(survey.destinations.length, 16);
  t.diagnostic(`${samples} samples on ${world.colliders.len()} colliders`);
});

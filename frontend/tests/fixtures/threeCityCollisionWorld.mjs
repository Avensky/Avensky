import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import RAPIER from '@dimforge/rapier3d-compat';
import { terrainIndices } from '../../src/worldBuilder/document/terrainGrid.ts';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const catalog = read('../../../avenlab-server/src/assets/models/tricity-buildings.json');
const garages = read('../../../avenlab-server/src/assets/models/placement-colliders.json');

// Model the same supported shape families as authored_layout.rs for this installed map.
// Keeping each authored object on its body identifies the actual surface under each wheel.
export function makeWorld(layout) {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  const assets = new Map([...catalog.assets, ...garages.assets].map(asset => [asset.id, asset]));
  const mesh = (vertices, indices) => RAPIER.ColliderDesc.trimesh(
    Float32Array.from(vertices.flat()), Uint32Array.from(indices.flat()),
  );
  for (const object of layout.objects.filter(o => o.solid)) {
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

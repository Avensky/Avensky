// Compare body materials touched per corner with the installed stock tire.
// Static samples only. This does not evaluate dynamics or penetration depth.
import { readFile } from 'node:fs/promises';
import { Group, Box3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { roadModels } from './garage-parts.mjs';
import { loadVehicleGeometry } from './load-vehicle-geometry.mjs';
import { applyGarageRims } from '../src/vehicles/cosmetics/garageRims.ts';
import { editWheels, initialWheels, tireSlots, tireWidthLimit } from '../src/game/heroes/wheelStudio.ts';
import { extractWheelAssembly, applyBackendWheelPose } from '../src/vehicles/tools/vehicleVisualRig.ts';
for (const [model, url] of roadModels) {
  if (!['cx30', 'fortuner', 'landcruiser', 'sierra'].includes(model)) continue;
  const { scene } = await loadVehicleGeometry(await readFile(url));
  const root = new Group().add(scene);
  const rigs = ['fl', 'fr', 'rl', 'rr'].map((corner) => {
    const live = extractWheelAssembly(scene, {
      corner,
      model,
      rootNames: ['WHEEL_' + corner.toUpperCase()],
      isFixedPart: (m) => m.name === 'CALIPER_' + corner.toUpperCase(),
    });
    root.add(live.carrier);
    return { live, corner, rest: live.carrier.position.clone() };
  });
  root.updateMatrixWorld(true);
  const parts = [];
  scene.traverseVisible((m) => {
    if (m.isMesh) parts.push({ m, box: new Box3().setFromObject(m, true) });
  });
  const bvhs = new Map();
  function bvh(m) {
    if (!bvhs.has(m)) bvhs.set(m, new MeshBVH(m.geometry, { indirect: true }));
    return bvhs.get(m);
  }
  const lock = model === 'sierra' ? 0.66 : 0.6;
  const stock = new Set();
  for (const width of [0, 75, 100, 125]) {
    const setup = editWheels(initialWheels(model), 'both', {
      rim: 'mesh',
      tireWidth: width,
      rimWidth: width,
    });
    setup.rear.tireWidth = Math.min(setup.rear.tireWidth, tireWidthLimit(model, 'rear'));
    const release = width && applyGarageRims(root, model, 'factory', 'factory', scene, setup);
    const rows = {};
    for (const { live, corner, rest } of rigs) {
      const tire = width
        ? live.spinner.getObjectByName('Garage rim')
        : live.spinner.getObjectsByProperty('isMesh', true).find((m) => m.material.name === tireSlots[model]);
      for (const height of [0, 0.05, -0.05])
        for (const steer of corner.startsWith('f') ? [0, lock, -lock] : [0]) {
          applyBackendWheelPose(live, [rest.x, rest.y + height, rest.z], [0, 0, 0, 1], steer, 0);
          root.updateMatrixWorld(true);
          const box = new Box3().setFromObject(tire, true);
          // Ignore collapsed triangles at the cap axis. They have no physical surface.
          for (const { m, box: other } of parts)
            if (
              other.intersectsBox(box) &&
              bvh(m).bvhcast(bvh(tire), m.matrixWorld.clone().invert().multiply(tire.matrixWorld), {
                intersectsTriangles: (a, b) =>
                  a.getArea() > 1e-10 && b.getArea() > 1e-10 && a.intersectsTriangle(b),
              })
            ) {
              (rows[height + ':' + (steer === 0 ? 'straight' : 'lock')] ??= new Set()).add(
                corner + '/' + m.material.name,
              );
            }
        }
      applyBackendWheelPose(live, rest.toArray(), [0, 0, 0, 1], 0, 0);
    }
    const contacts = new Set(Object.values(rows).flatMap((set) => [...set]));
    if (!width) for (const key of contacts) stock.add(key);
    const added = [...contacts].filter((key) => !stock.has(key));
    console.log(model, width ? [width, setup.rear.tireWidth] : 'stock', { contacts: [...contacts], added });
    if (added.length) process.exitCode = 1;
    if (release) release();
  }
}

// Compare body materials touched per corner with the installed stock spinning assembly.
// Static samples only. This does not evaluate dynamics or penetration depth.
import { fitWheelWells } from "../src/vehicles/tools/wheelWell.ts";
import { readFile } from 'node:fs/promises';
import { fittedSupraWheels } from '../src/vehicles/tools/supraVisualRig.ts';
import { Group, Box3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { roadModels } from './garage-parts.mjs';
import { loadVehicleGeometry } from './load-vehicle-geometry.mjs';
import { applyGarageRims } from '../src/vehicles/cosmetics/garageRims.ts';
import { editWheels, initialWheels, tireWidthLimit, wheelWidthRange } from '../src/game/heroes/wheelStudio.ts';
import { extractWheelAssembly, applyBackendWheelPose } from '../src/vehicles/tools/vehicleVisualRig.ts';
for (const [model, url] of roadModels) {
  if (!['cx30', 'fortuner', 'landcruiser', 'sierra','skyline34','supra','timecar','enforcer','interceptor'].includes(model)) continue;
  const { scene } = await loadVehicleGeometry(await readFile(url));
  const guarded=['cx30','landcruiser','sierra'].includes(model);
  const restore=fitWheelWells(scene,model);
  if(guarded && !restore) throw Error('Missing liner on '+model);
  const root = new Group().add(scene);
  const supra = model==='supra' ? fittedSupraWheels(scene) : null;
  const rigs = ['fl', 'fr', 'rl', 'rr'].map((corner,i) => {
    const live = supra ? supra[i] : extractWheelAssembly(scene, {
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
  const [min,max] = wheelWidthRange(model);
  const pairs=[[0,0]];
  for(let w=min;w<=max;w+=5) pairs.push([w,w]);
  if(guarded || supra) pairs.push([min,max],[max,min]);
  for (const [width,rimWidth] of pairs) {
    const setup = editWheels(initialWheels(model), 'both', {
      rim: 'mesh',
      tireWidth: width,
      rimWidth,
    });
    setup.rear.tireWidth = Math.min(setup.rear.tireWidth, tireWidthLimit(model, 'rear'));
    const release = width && applyGarageRims(root, model, 'factory', 'factory', scene, setup);
    const rows = {};
    for (const { live, corner, rest } of rigs) {
      const tires = width
        ? [live.spinner.getObjectByName('Garage rim')]
        : live.spinner.getObjectsByProperty('isMesh', true);
      if (!tires.length || !tires[0]) throw Error(model+" missing wheel at "+corner);
      const front = corner.startsWith('f');
      const steering = !front ? [0] : guarded ? [0,lock/2,-lock/2,lock,-lock] : [0,lock,-lock];
      const poses = [0, .05, -.05, .09, -.09].map(height => ({height, angles: steering, strict: guarded}));
      if (supra && front) {
        // Require absolute clearance in the fitted range, including partial
        // lock and the straight bump bound in road_handling_audit.rs.
        const angles = [0, ...[15, 30, 32, 42].flatMap(deg => [deg, -deg].map(a => a * Math.PI / 180))];
        for (const height of [.015, .020]) poses.push({height, angles, strict: true});
        poses.push({height: .045, angles: [0], strict: true});
      }
      for (const {height, angles, strict} of poses)
        for (const steer of angles) {
          applyBackendWheelPose(live, [rest.x, rest.y + height, rest.z], [0, 0, 0, 1], steer, 0);
          root.updateMatrixWorld(true);
          for (const tire of tires) {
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
                if (strict && supra)
                  throw Error(`Supra contact at ${corner} height=${height} steer=${steer} widths=${width}/${rimWidth} ${m.material.name}`);
                (rows[height + ':' + steer] ??= new Set()).add(
                  corner + '/' + m.material.name,
                );
              }
          }
        }
      applyBackendWheelPose(live, rest.toArray(), [0, 0, 0, 1], 0, 0);
    }
    const contacts = new Set(Object.entries(rows).flatMap(([pose,set]) => [...set].map(key=>pose+'/'+key)));
    if (!width && !guarded) for (const key of contacts) stock.add(key);
    const added = [...contacts].filter((key) => !stock.has(key));
    console.log(model,width,rimWidth,contacts.size,JSON.stringify(added));
    if (added.length) process.exitCode = 1;
    if (release) release();
  }
  restore?.();
}

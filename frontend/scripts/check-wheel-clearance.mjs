// Static GLB check. Test tire rubber and replacement rims against the fixed
// body at the simulation mounts, including intermediate steering positions.
import assert from 'node:assert/strict';
import { Box3, Matrix4, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { editWheels, initialWheels, tireSlots, wheelWidthRange } from '../src/game/heroes/wheelStudio.ts';
import { applyGarageRims } from '../src/vehicles/cosmetics/garageRims.ts';
import { factoryAxles, fitFactoryWheels, fitInterceptorSnapshot } from '../src/vehicles/tools/factoryWheelFit.ts';
import { measureVisualReference } from '../src/vehicles/tools/visualAlignment.ts';
import { fitWheelWells, socketBodyRise } from '../src/vehicles/tools/wheelWell.ts';
import { prepareWorkshopHubs, workshopWheelFit } from '../src/vehicles/tools/workshopHubs.ts';

// Front and rear Z, tracks and nominal center Y in millimetres. Coupes
// register to the fitted wheel plane instead of the original socket height.
const mounts = {
  brz: [1380, -1220, 1680, 1780, null],
  camaro: [1485, -1325, 1600, 1600, null],
  cx30: [1244.9, -1374, 1624.9, 1624.9, -504.4],
  fortuner: [1400.3, -1349.7, 1543.4, 1542.7, -605.7],
  landcruiser: [1525.8, -1327.2, 1686, 1686, -556.5],
  interceptor: [1300.6, -1380.4, 1514.9, 1647.6, -265.6],
  skyline34: [1336.5, -1301.1, 1458.3, 1468.2, -338.1],
};
function steering(input, side, wheelbase, track) {
  if (!input) return 0;
  const sign = Math.sign(input), rack = Math.abs(input) * .6;
  const radius = wheelbase / Math.tan(rack) - sign * side * track / 2;
  return sign * (.2 * rack + .8 * Math.atan(wheelbase / radius));
}
function visibleMeshes(node) {
  const result = [];
  node.traverseVisible(m => {
    if (m.isMesh && m.material.visible !== false) result.push(m);
  });
  return result;
}

// Project the rubber along the true spin axis so factory camber and the
// replacement rim lip cannot inflate the reported width.
function rubberWidth(hub, mesh) {
  const axis = workshopWheelFit(hub).axle;
  const g = mesh.geometry, p = new Vector3();
  const start = mesh.name === 'Garage rim' ? g.groups.find(group => group.materialIndex === 3).start : 0;
  let min = Infinity, max = -Infinity;
  for (let i = start; i < (g.index ?? g.attributes.position).count; i++) {
    p.fromBufferAttribute(g.attributes.position, g.index ? g.index.getX(i) : i).applyMatrix4(mesh.matrixWorld);
    const d = p.dot(axis);
    min = Math.min(min, d);
    max = Math.max(max, d);
  }
  return (max - min) * 1000;
}

export function checkWheelClearance(scene, model) {
  if (!Object.hasOwn(mounts, model)) return;
  const root = scene.clone(true);
  fitFactoryWheels(root, model);
  prepareWorkshopHubs(root, model);
  const restore = fitWheelWells(root, model);
  root.updateMatrixWorld(true);
  const hubs = ['FL', 'FR', 'RL', 'RR'].map(tag =>
    root.getObjectByName('WHEEL_' + tag) ?? root.getObjectByName(tag + '_WHEEL'));
  assert(hubs.every(Boolean), model + ' missing wheel hub');
  const ref = measureVisualReference(root, root, hubs).source;
  const [front, rear, track, backTrack, y] = mounts[model];
  const coupe = y == null;
  const short = model === 'brz' || model === 'cx30';
  const limited = model === 'skyline34' || model === 'interceptor';
  const travel = limited ? 140 : short ? 120 : 165, sag = limited ? 85 : short ? 65 : 110;
  const drop = model === 'skyline34' ? 20 : model === 'brz' || model === 'interceptor' ? 15 : 55;
  // Rest, stock stop, manual compression, full air compression and hydraulic lean.
  const stops = [0, travel - sag, travel - sag / 1.2 + (drop <= 20 ? 0 : 20),
    travel - sag / .9 + drop, travel - sag / 1.1 + (limited ? 15 : 30)];
  const body = visibleMeshes(root).filter(m =>
    !hubs.some(hub => hub.getObjectById(m.id)) && !/^caliper_/i.test(m.name)
  ).map(m => ({ m, bounds: new Box3().setFromObject(m, true), inverse: m.matrixWorld.clone().invert() }));
  const trees = new Map();
  function tree(mesh) {
    const g = mesh.geometry;
    if (!trees.has(g)) trees.set(g, new MeshBVH(g, { indirect: true }));
    return trees.get(g);
  }
  let checks = 0;
  const [min, max] = wheelWidthRange(model);
  const treads = new Map();
  const sample = max === 100 ? min : 100;
  for (const [width, rimWidth] of [[0, 0], [sample, sample],
    [max, max], [max, min], [min, max]]) {
    const setup = width && editWheels(initialWheels(model), 'both', {
      rim: 'mesh', tire: 'brz', wall: limited && width === 100 && rimWidth === 100 ? 'black' : 'white',
      tireWidth: width, rimWidth,
    });
    const release = setup && applyGarageRims(root, model, 'factory', 'factory', root, setup);
    root.updateMatrixWorld(true);
    for (const [i, hub] of hubs.entries()) {
      const origin = hub.getWorldPosition(new Vector3());
      const side = Math.sign(origin.x), steerable = i < 2;
      const center = coupe ? origin.clone().setY(ref[1]) : new Vector3(
        side * (steerable ? track : backTrack) / 2000 + ref[0],
        y / 1000 + ref[1] - socketBodyRise(model), (steerable ? front : rear) / 1000 + ref[2]);
      if (model === 'interceptor') fitInterceptorSnapshot(steerable ? 'fl' : 'rl', root, { position: center });
      if (limited) assert(center.distanceTo(origin) < .0015, model + ' garage and live center ' + hub.name);
      const tires = visibleMeshes(hub).filter(m => width ? m.name === 'Garage rim'
        : m.material.name === tireSlots[model] || (model === 'skyline34' && /^TireRubber/.test(m.material.name))
          || /^(fortuner_tire_side|landcruiser_side_tire)$/.test(m.material.name));
      assert(tires.length, model + ' missing tire at ' + hub.name);
      if (limited && !width) {
        const tread = tires.find(m => m.material.name === tireSlots[model]);
        assert(tread && (model !== 'skyline34' || tires.length === (steerable ? 3 : 2)), model + ' stock tire surfaces');
        treads.set(hub, rubberWidth(hub, tread));
      }
      if (limited && width === 100 && rimWidth === 100)
        assert(Math.abs(rubberWidth(hub, tires[0]) - treads.get(hub)) < 1, model + ' tread width ' + hub.name);
      if (coupe && (!width || width === 100)) {
        const nominal = factoryAxles.get(model)[steerable ? 'front' : 'rear'].width;
        assert(Math.abs(rubberWidth(hub, tires[0]) - nominal) < 1, model + ' stock width ' + hub.name);
      }
      for (const tire of tires) {
        const local = new Matrix4().makeTranslation(-origin.x, -origin.y, -origin.z).multiply(tire.matrixWorld);
        tire.geometry.computeBoundingBox();
        for (const height of stops) {
          const lean = model === 'brz' && height === stops.at(-1);
          for (const input of steerable ? [-1, -.95, -.5, -.2, 0, .2, .5, .95, 1] : [0]) {
            const yaw = steering(input, side, lean ? 2612 : front - rear, lean ? 1600 : track);
            for (const tilt of coupe ? [0, 2] : [0]) {
              const pose = new Matrix4().makeTranslation(center.x, center.y + height / 1000, center.z)
                .multiply(new Matrix4().makeRotationY(yaw))
                .multiply(new Matrix4().makeRotationZ(side * tilt * Math.PI / 180)).multiply(local);
              const box = tire.geometry.boundingBox.clone().applyMatrix4(pose);
              checks++;
              for (const { m, bounds, inverse } of body) {
                if (!bounds.intersectsBox(box)) continue;
                const hit = tree(m).bvhcast(tree(tire), inverse.clone().multiply(pose), {
                  intersectsTriangles: (a, b) =>
                    a.getArea() > 1e-10 && b.getArea() > 1e-10 && a.intersectsTriangle(b),
                });
                assert(!hit, `${model} ${hub.name} ${width}/${rimWidth} at ${height} mm, rack ${input}, camber ${tilt} touches ${m.name}`);
              }
            }
          }
        }
      }
    }
    if (release) release();
  }
  restore?.();
  console.log(model, checks, 'steering and compression checks passed');
}

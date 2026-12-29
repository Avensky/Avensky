// Static GLB check. Test tire rubber and replacement rims against the fixed
// body at the simulation mounts, including intermediate steering positions.
import assert from 'node:assert/strict';
import { Box3, Matrix4, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { editWheels, initialWheels, tireSlots, tireWidthLimit, wheelWidthRange } from '../src/game/heroes/wheelStudio.ts';
import { applyGarageRims } from '../src/vehicles/cosmetics/garageRims.ts';
import { factoryAxles, fitFactoryWheels, fitEnforcerSnapshot, fitInterceptorSnapshot, fitMovingHub } from '../src/vehicles/tools/factoryWheelFit.ts';
import { measureVisualReference } from '../src/vehicles/tools/visualAlignment.ts';
import { fitWheelWells, socketBodyRise } from '../src/vehicles/tools/wheelWell.ts';
import { prepareWorkshopHubs, workshopWheelFit } from '../src/vehicles/tools/workshopHubs.ts';

// Front and rear Z, tracks and nominal center Y in millimetres. Coupes
// register to the fitted wheel plane instead of the original socket height.
const mounts = {
  brz: [1380, -1220, 1680, 1780, null],
  camaro: [1485, -1325, 1600, 1600, null],
  sierra: [2005.8, -1703, 1723.5, 1723.5, -662.8],
  enforcer: [1242.6, -1437.9, 1701.1, 1725.7, -278.1],
  mini: [1168.2, -1319.7, 1477.6, 1477.6, -461.4],
  supra: [1239, -1227, 1698, 1778, null],
  charger70: [1631.9, -1292.1, 1540.9, 1535.1, -364.6],
  cx30: [1244.9, -1374, 1624.9, 1624.9, -504.4],
  fortuner: [1400.3, -1349.7, 1543.4, 1542.7, -605.7],
  landcruiser: [1525.8, -1327.2, 1686, 1686, -556.5],
  interceptor: [1300.6, -1380.4, 1514.9, 1647.6, -265.6],
  skyline34: [1336.5, -1301.1, 1458.3, 1468.2, -338.1],
};
// Available travel, factory sag, air drop and low-side lean in mm.
// The compact kit keeps the stock compression stop at Level.
const suspension = {
  brz: [120, 65, 15, 30], camaro: [165, 110, 55, 30],
  cx30: [120, 65, 55, 30], fortuner: [165, 110, 55, 30], landcruiser: [165, 110, 55, 30],
  interceptor: [140, 85, 15, 15], skyline34: [140, 85, 20, 15], supra: [140, 70, 20, 15],
  mini: [120, 65, 30, 30], sierra: [205, 110, 30, 30],
  charger70: [165, 110, 15, 5], enforcer: [140, 85, 14, 5],
};
function steering(input, side, wheelbase, track, model) {
  if (!input) return 0;
  const lock = model === 'sierra' ? .66 : model === 'supra' ? .55 : .6;
  const ackermann = model === 'sierra' ? .92 : model === 'supra' ? .85 : .8;
  const sign = Math.sign(input), rack = Math.abs(input) * lock;
  const radius = wheelbase / Math.tan(rack) - sign * side * track / 2;
  return sign * ((1 - ackermann) * rack + ackermann * Math.atan(wheelbase / radius));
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
function rubberWidth(hub, meshes) {
  const axis = workshopWheelFit(hub).axle;
  let min = Infinity, max = -Infinity;
  // The GR Supra has eight tire segments on each wheel.
  for (const mesh of meshes) {
    const g = mesh.geometry, p = new Vector3();
    const start = mesh.name === 'Garage rim' ? g.groups.find(group => group.materialIndex === 3).start : 0;
    for (let i = start; i < (g.index ?? g.attributes.position).count; i++) {
      p.fromBufferAttribute(g.attributes.position, g.index ? g.index.getX(i) : i).applyMatrix4(mesh.matrixWorld);
      const d = p.dot(axis);
      min = Math.min(min, d);
      max = Math.max(max, d);
    }
  }
  return (max - min) * 1000;
}

export function checkWheelClearance(scene, model, outfit) {
  if (!Object.hasOwn(mounts, model)) return;
  const root = scene.clone(true);
  fitFactoryWheels(root, model);
  prepareWorkshopHubs(root, model);
  const restore = fitWheelWells(root, model);
  const releaseOutfit = outfit?.(root);
  root.updateMatrixWorld(true);
  const hubs = ['FL', 'FR', 'RL', 'RR'].map(tag =>
    root.getObjectByName('WHEEL_' + tag) ?? root.getObjectByName(tag + '_WHEEL'));
  assert(hubs.every(Boolean), model + ' missing wheel hub');
  const ref = measureVisualReference(root, root, hubs).source;
  const [front, rear, track, backTrack, y] = mounts[model];
  const coupe = model === 'brz' || model === 'camaro';
  const checkFit = !coupe && !['cx30', 'fortuner', 'landcruiser'].includes(model);
  const [travel, sag, drop, leanDrop] = suspension[model];
  const compact = model === 'charger70' || model === 'enforcer';
  // Rest, stock stop, manual compression, full air compression and hydraulic lean.
  const stops = [0, travel - sag, travel - sag / 1.2 + (drop <= 20 ? 0 : 20),
    travel - sag / .9 + drop, travel - sag / (compact ? 1 : 1.1) + leanDrop];
  // Probe the trailing sill and axle links on rebound, including full
  // droop from stock height and from the 46 mm air lift at 90% spring rate.
  if (compact || ['supra', 'sierra', 'mini'].includes(model)) stops.push(-90, -sag, -sag / .9 - 46);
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
  const hits = new Map();
  const [min, max] = wheelWidthRange(model);
  const treads = new Map();
  const rack = [-1, -.95, -.5, -.2, 0, .2, .5, .95, 1];
  if (model === 'enforcer') rack.push(-.8, -.65, .65, .8);
  if (model === 'sierra') rack.push(-.65, -.6, .6, .65);
  const sample = max === 100 ? min : 100;
  for (const [width, rimWidth] of [[0, 0], [sample, sample],
    [max, max], [max, min], [min, max]]) {
    const setup = width && editWheels(initialWheels(model), 'both', {
      rim: 'mesh', tire: 'brz', wall: checkFit && width === 100 && rimWidth === 100 ? 'black' : 'white',
      tireWidth: width, rimWidth,
    });
    if (setup) setup.rear.tireWidth = Math.min(width, tireWidthLimit(model, 'rear'));
    const release = setup && applyGarageRims(root, model, 'factory', 'factory', root, setup);
    root.updateMatrixWorld(true);
    for (const [i, hub] of hubs.entries()) {
      const origin = hub.getWorldPosition(new Vector3());
      const side = Math.sign(origin.x), steerable = i < 2;
      const center = coupe ? origin.clone().setY(ref[1]) : new Vector3(
        side * (steerable ? track : backTrack) / 2000 + ref[0],
        (y ?? 0) / 1000 + ref[1] - socketBodyRise(model), (steerable ? front : rear) / 1000 + ref[2]);
      if (model === 'supra' || (model === 'charger70' && steerable))
        fitMovingHub(model, steerable ? 'fl' : 'rl', root, center);
      if (model === 'enforcer') fitEnforcerSnapshot(steerable ? 'fl' : 'rl', root, { position: center });
      if (model === 'interceptor') fitInterceptorSnapshot(steerable ? 'fl' : 'rl', root, { position: center });
      if (checkFit) assert(center.distanceTo(origin) < .0015, model + ' garage and live center ' + hub.name);
      const tires = visibleMeshes(hub).filter(m => width ? m.name === 'Garage rim'
        : m.material.name === tireSlots[model] || (model === 'skyline34' && /^TireRubber/.test(m.material.name))
          || /^(fortuner_tire_side|landcruiser_side_tire)$/.test(m.material.name));
      assert(tires.length, model + ' missing tire at ' + hub.name);
      if (checkFit && !width) {
        const tread = tires.filter(m => m.material.name === tireSlots[model]);
        assert.equal(tread.length, model === 'supra' ? 8 : 1, model + ' factory tread');
        if (model === 'skyline34') assert.equal(tires.length, steerable ? 3 : 2, 'Skyline sidewalls');
        treads.set(hub, rubberWidth(hub, tread));
      }
      if (checkFit && width === 100 && rimWidth === 100)
        assert(Math.abs(rubberWidth(hub, tires) - treads.get(hub)) < 1, model + ' tread width ' + hub.name);
      if ((coupe || model === 'supra') && (!width || width === 100)) {
        const nominal = factoryAxles.get(model)[steerable ? 'front' : 'rear'].width;
        assert(Math.abs(rubberWidth(hub, tires) - nominal) < 1, model + ' stock width ' + hub.name);
      }
      // Fixed links can enter the Charger's brakes or barrels on rebound
      // while still clearing the rubber.
      const surfaces = model === 'charger70' && !width ? visibleMeshes(hub) : tires;
      for (const tire of surfaces) {
        const local = new Matrix4().makeTranslation(-origin.x, -origin.y, -origin.z).multiply(tire.matrixWorld);
        tire.geometry.computeBoundingBox();
        for (const height of stops) {
          const lean = model === 'brz' && height === stops.at(-1);
          for (const input of steerable ? rack : [0]) {
            const yaw = steering(input, side, lean ? 2612 : front - rear, lean ? 1600 : track, model);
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
                if (hit) {
                  const key = hub.name + "/" + m.name;
                  if (!hits.has(key)) hits.set(key, `${model} ${hub.name} ${width}/${rimWidth} at ${height} mm, rack ${input}, camber ${tilt} touches ${m.name}`);
                }
              }
            }
          }
        }
      }
    }
    if (release) release();
  }
  releaseOutfit?.();
  restore?.();
  assert(!hits.size, [...hits.values()].join("\n"));
  console.log(model, checks, 'steering and compression checks passed');
}

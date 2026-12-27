// Compare body materials touched per corner with the installed stock spinning assembly.
// Static samples only. This does not evaluate dynamics or penetration depth.
import { checkWheelClearance } from './check-wheel-clearance.mjs';
import { fitWheelWells, socketBodyRise } from "../src/vehicles/tools/wheelWell.ts";
import { readFile } from 'node:fs/promises';
import { fittedSupraWheels } from '../src/vehicles/tools/supraVisualRig.ts';
import { Group, Box3, BufferGeometry, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { roadModels } from './garage-parts.mjs';
import { loadVehicleGeometry } from './load-vehicle-geometry.mjs';
import { applyGarageRims } from '../src/vehicles/cosmetics/garageRims.ts';
import { editWheels, initialWheels, tireWidthLimit, wheelWidthRange } from '../src/game/heroes/wheelStudio.ts';
import { measureVisualReference } from '../src/vehicles/tools/visualAlignment.ts';
import { fitMovingHub, fitTimecarSnapshot } from '../src/vehicles/tools/factoryWheelFit.ts';
import { extractWheelAssembly, applyBackendWheelPose, measuredAe86Hub } from '../src/vehicles/tools/vehicleVisualRig.ts';
for (const [model, url] of roadModels) {
  if (!['brz','camaro','mini','cx30', 'fortuner', 'landcruiser', 'sierra','skyline34','supra','timecar','enforcer','interceptor','charger70','ae86'].includes(model)) continue;
  const { scene } = await loadVehicleGeometry(await readFile(url));
  checkWheelClearance(scene, model);
  if (model === 'camaro' || model === 'brz' || model === 'mini') continue;
  const classic = model === 'ae86';
  const timecar = model === 'timecar';
  const compact = model === 'charger70' || model === 'enforcer';
  const guarded=['cx30','landcruiser','sierra'].includes(model);
  const restore=fitWheelWells(scene,model);
  if((classic || timecar || guarded) && !restore) throw Error('Missing liner on '+model);
  const root = new Group().add(scene);
  const supra = model==='supra' ? fittedSupraWheels(scene) : null;
  const rigs = ['fl', 'fr', 'rl', 'rr'].map((corner,i) => {
    if (classic) {
      const tag = corner.toUpperCase();
      const wheel = scene.getObjectByName('Wheel_'+tag), caliper = scene.getObjectByName('Caliper_'+tag);
      if (!wheel || !caliper) throw Error('Missing AE86 assembly '+tag);
      const { carrier, spin, previewMatrix } = measuredAe86Hub(corner, wheel, caliper);
      root.add(carrier);
      const live = { carrier, spinner:spin, restRotation:carrier.quaternion.clone() };
      return { live, corner, rest:new Vector3().setFromMatrixPosition(previewMatrix) };
    }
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
  const ae86Plane = classic && measureVisualReference(root, scene, rigs.map(r => r.live.carrier));
  if (classic && ae86Plane.method !== 'wheel-plane') throw Error('Unexpected AE86 wheel reference');
  const parts = [];
  scene.traverseVisible((m) => {
    if (m.isMesh) parts.push({ m, box: new Box3().setFromObject(m, true) });
  });
  const bvhs = new Map();
  function bvh(m) {
    if (!bvhs.has(m)) bvhs.set(m, new MeshBVH(m.geometry, { indirect: true }));
    return bvhs.get(m);
  }
  // The Enforcer's inboard rim hardware touches existing badges. Compare
  // complete assemblies with factory at every pose, but require an absolute
  // pass for the tire tread and both sidewalls, including replacement tires.
  const rubber = new WeakMap();
  function tireSurface(mesh, replacement) {
    if (!replacement) return /tire|tyre|Wheel1A/i.test(mesh.material.name) ? bvh(mesh) : null;
    if (!rubber.has(mesh)) {
      const g = mesh.geometry;
      const first = g.groups.find(group => group.materialIndex === 3);
      if (!first || !g.index || g.groups.length < 5) throw Error('Missing fitted tire surface');
      const surface = new BufferGeometry().setAttribute('position', g.attributes.position);
      surface.setIndex(Array.from(g.index.array.slice(first.start)));
      rubber.set(mesh, new MeshBVH(surface, { indirect:true }));
    }
    return rubber.get(mesh);
  }
  const lock = model === 'sierra' ? 0.66 : 0.6;
  const stock = new Set();
  const [min,max] = wheelWidthRange(model);
  const pairs=[[0,0]];
  for(let w=min;w<=max;w+=5) pairs.push([w,w]);
  if(guarded || supra || compact || classic || timecar) pairs.push([min,max],[max,min]);
  if(timecar) for(let tire=min;tire<=max;tire+=5) for(let rim=min;rim<=max;rim+=5)
    if(!pairs.some(p=>p[0]===tire && p[1]===rim)) pairs.push([tire,rim]);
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
      if(timecar) {
        const brake = live.carrier.getObjectByName('CALIPER_'+corner.toUpperCase());
        if(!brake) throw Error('Missing Timecar brake');
        brake.traverse(m=>{if(m.isMesh) tires.push(m);});
      }
      const front = corner.startsWith('f');
      const steering = !front ? [0] : guarded ? [0,lock/2,-lock/2,lock,-lock] : [0,lock,-lock];
      const poses = classic || timecar ? [] : [0, .05, -.05, .09, -.09].map(height => ({height, angles: steering, strict: false}));
      if (classic) {
        // The garage uses scaled export pivots. On the road, use the actual
        // registration plane and correct the original server mount exactly once.
        const center = new Vector3(corner.endsWith('l') ? .675 : -.675, ae86Plane.source[1], front ? 1.27 : -1.11);
        fitMovingHub(model, corner, root, center);
        if (Math.hypot(center.x-rest.x, center.z-rest.z) > .0001) throw Error('AE86 pivot mismatch '+corner);
        const angles = front ? [0, ...[10, 15, 25, 31, 35, 40, 42].flatMap(d => [d,-d].map(a => a*Math.PI/180))] : [0];
        for (const height of [-.046, -.035, 0, .015, .020])
          poses.push({height, angles, strict:true});
        // Full droop on Lift and full bump on Air out, plus the compact kit.
        for (const delta of [-.119, -.095, -.046, -.035, 0, .015, .035, .045, .055, .060, .063])
          poses.push({height:center.y-rest.y+delta, angles, strict:true});
      }
      if (timecar) {
        // Same registered chassis frame as SocketCar. Garage hub height is
        // measured at the original ground contact; the road uses the server
        // nominal wheel center and each fitted visual radius.
        const center = rest.clone();
        center.y = -.3274;
        const holder = new Group();
        holder.position.copy(center);
        fitTimecarSnapshot(corner, root, holder);
        const angles = front ? [0, ...[10, 15, 25, 32, 39, 42].flatMap(d => [d,-d].map(a => a*Math.PI/180))] : [0];
        for (const height of [-.046, -.035, 0, .015, .020]) poses.push({height, angles, strict:true});
        for (const delta of [-.140, -.100, -.046, -.015, 0, .015, .035, .045, .055, .065, .075])
          poses.push({height:holder.position.y-rest.y+delta, angles, strict:true});
      }
      if (compact) {
        if (!tires.some(m => tireSurface(m, width))) throw Error(model+' missing rubber at '+corner);
        const angles = front ? [0, ...[15, 30, 35, 39, 40, 42].flatMap(deg => [deg, -deg].map(a => a*Math.PI/180))] : [0];
        // Preview starts at the exported pivots. In practice both Enforcer
        // axles start at -278.1 mm, between unequal front and rear tire centers.
        for (const height of [-.046, -.035, 0, .015, .025])
          poses.push({height, angles, strict:true});
        const origin = (model === 'enforcer' ? -.2781 + (front ? -.0071 : .0071) : -.3646) - socketBodyRise(model) - rest.y;
        for (const lift of [-.046, -.035, 0, .015, .025, .035])
          poses.push({height:origin + lift, angles, strict:true});
        const chargerFront = model === 'charger70' && front;
        // At peak compression use the physical steering stops. The 42°
        // samples above include an extra margin beyond the rack stops.
        const lockDegrees = model === 'enforcer' ? 40 : 39;
        const turned = angles.filter(a => Math.abs(a) <= lockDegrees*Math.PI/180);
        poses.push({height:origin + .045, angles:turned, strict:true});
        // The loaded outside wheel sees less yaw than the inner one.
        const loaded = chargerFront ? [0, ...[12,20,30,31].flatMap(d => [d,-d].map(a => a*Math.PI/180))] : turned;
        poses.push({height:origin + .060, angles:loaded, strict:true});
      }
      if (supra) {
        // Require absolute clearance in the fitted range, including partial
        // lock and the straight bump bound in road_handling_audit.rs.
        const angles = front ? [0, ...[15, 30, 32, 42].flatMap(deg => [deg, -deg].map(a => a * Math.PI / 180))] : [0];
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
                if (strict) {
                  const surface = compact ? tireSurface(tire, width) : null;
                  if (!compact || (surface && bvh(m).bvhcast(surface, m.matrixWorld.clone().invert().multiply(tire.matrixWorld), {
                    intersectsTriangles: (a, b) =>
                      a.getArea() > 1e-10 && b.getArea() > 1e-10 && a.intersectsTriangle(b),
                  })))
                    throw Error(`${model} contact at ${corner} height=${height} steer=${steer} widths=${width}/${rimWidth} ${m.material.name}`);
                }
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

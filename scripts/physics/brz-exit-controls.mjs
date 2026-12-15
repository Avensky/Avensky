// Paired input fixture for the stock BRZ at junction 1163. The CLI exercises
// the controller with the road candidate's planar preview, without a server.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {verifyExitSource, exitSurface, nominalWheelSupport} from './brz-shared-exit.mjs';

const dt = 1 / 30;
const pilotLock = .68;
const brzLock = .60;
const clamp = (n, lo, hi) => Math.max(lo, Math.min(n, hi));

function planarDistanceToCourse(pose, spans) {
  let nearest = Infinity;
  for (const {a, b} of spans) {
    const dx = b.x - a.x, dz = b.z - a.z;
    const lengthSquared = dx * dx + dz * dz;
    const t = lengthSquared ? clamp(((pose.x-a.x)*dx + (pose.z-a.z)*dz) / lengthSquared, 0, 1) : 0;
    nearest = Math.min(nearest, Math.hypot(pose.x - a.x - t*dx, pose.z - a.z - t*dz));
  }
  return nearest;
}

// Same sign, lock conversion, stopping distance and speed cap as the native
// South Bay driver fixture. Supply a fresh vehicle observation at each send.
export function exitInput(control, speed, remaining, seq) {
  const target = remaining < 4 ? 0 : Math.min(10, Math.sqrt((remaining - 2) * 5));
  return {type:'input', seq, dt, steer:clamp(-control.steering * pilotLock / brzLock, -1, 1),
    throttle:speed < target ? control.throttle : 0,
    brake:target === 0 ? 1 : Math.max(control.brake, clamp((speed - target) * .4, 0, 1)),
    handbrake:0, vehicleMask:1, playerMask:0};
}

export async function prepareExitControls(receipt, worktree) {
  const cwd = verifyExitSource(receipt, worktree);
  const load = name => import(pathToFileURL(join(cwd, 'frontend/src/navigation/lanes', name)));
  const {buildDrivingMap} = await load('drivingLanes.ts');
  const {locateLane, routePoints} = await load('laneRoute.ts');
  const {pilotCourse, driveLane, previewStep} = await load('lanePilot.ts');
  const bytes = readFileSync(join(cwd, 'avenlab-server/src/assets/blocks/binational_practice_colliders.json'));
  assert.equal(createHash('sha256').update(bytes).digest('hex'), receipt.collisionSha256);
  const map = buildDrivingMap(JSON.parse(bytes).authored_layout.objects);
  const cases = [3608, 3606].map(target => {
    const row = receipt.locatorCases.find(c => c.target === target && c.fraction === .5);
    const start = locateLane(map, row.pose, row.headingRad);
    const goal = locateLane(map, row.destination);
    assert.deepEqual(row.path, [start.lane, goal.lane]);
    const course = pilotCourse({points:routePoints(map, row.path, start.point, goal.point, row.pose)});
    return {
      target, length:course.length, start:{x:row.pose.x, z:row.pose.z, yaw:row.headingRad},
      step(car, previous, seq) {
        const control = driveLane(course, car, previous);
        const remaining = course.length - control.metres;
        const guide = course.sample(control.metres);
        return {metres:control.metres, guide, remaining,
          input:exitInput(control, car.speed, remaining, seq)};
      },
      locate(pose, yaw) { return locateLane(map, pose, yaw)?.lane; },
      planarDistance(pose) { return planarDistanceToCourse(pose, course.spans); }
    };
  });
  assert.deepEqual(cases[0].start, cases[1].start);
  return {cases, previewStep};
}

export async function previewExitControls(receipt, worktree) {
  const {cases, previewStep} = await prepareExitControls(receipt, worktree);
  // Synthetic matched entry. Both cases use identical bicycle dynamics and
  // feedback cadence. No road heights, suspension or tire forces are simulated.
  const {surfaceAt} = await exitSurface(receipt, worktree);
  const entrySpeedMps = 5;
  const results = cases.map(route => {
    const car = {...route.start, speed:entrySpeedMps};
    let progress = 0, peakError = null, peakAbsSteer = 0, saturatedSends = 0, maxPlanarDistanceM = 0;
    for (let seq = 1; seq <= 1800; seq++) {
      const {metres, guide, remaining, input} = route.step(car, progress, seq);
      progress = metres;
      const errorM = Math.hypot(car.x - guide.x, car.z - guide.z);
      maxPlanarDistanceM = Math.max(maxPlanarDistanceM, route.planarDistance(car));
      if (!peakError || errorM > peakError.errorM)
        peakError = {errorM, elapsedS:(seq - 1) * dt, stationM:metres,
          pose:{...car}, guide};
      if (remaining < 4 && car.speed < .6) {
        // Supply guide height only for the planar preview's lane lookup.
        const receiver = route.locate({...car, y:guide.y}, car.yaw);
        const pose = peakError.pose;
        const centerHit = surfaceAt(pose.x, pose.z);
        const nominalWheels = nominalWheelSupport(pose, pose.yaw, centerHit, surfaceAt);
        return {peakSupport:{centerHit, nominalWheels}, target:route.target, receiver, progress, remaining, sends:seq - 1,
          peakError, maxPlanarDistanceM, peakAbsSteer, saturatedSends};
      }
      peakAbsSteer = Math.max(peakAbsSteer, Math.abs(input.steer));
      if (Math.abs(input.steer) === 1) saturatedSends++;
      previewStep(car, {steering:-input.steer * brzLock / pilotLock,
        throttle:input.throttle, brake:input.brake, paced:false}, dt);
    }
    throw new Error('Preview failed to stop on exit ' + route.target + ' in 60 simulated seconds');
  });
  return {evidence:'planar bicycle preview with synthetic inputs', revision:receipt.revision,
    world:receipt.worldId, entrySpeedMps, results};
}

if (import.meta.main) console.log(JSON.stringify(await previewExitControls(
  JSON.parse(readFileSync(process.argv[2], 'utf8')), process.argv[3]), null, 2));

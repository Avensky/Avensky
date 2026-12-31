// Offline pavement heights at the four stock BRZ wheel offsets for the fixed winding trial.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {covers} from './i5-return-corner-support.mjs';

export function pavementHeight(faces, x, z) {
  const hits = [];
  for (const [a,b,c] of faces) {
    if (!covers([[a[0],a[2]],[b[0],b[2]],[c[0],c[2]]], [x,z])) continue;
    const dx = x-a[0], dz = z-a[2];
    const bx = b[0]-a[0], bz = b[2]-a[2], cx = c[0]-a[0], cz = c[2]-a[2];
    const area = bx*cz-bz*cx;
    hits.push(a[1] + ((dx*cz-dz*cx)*(b[1]-a[1]) + (bx*dz-bz*dx)*(c[1]-a[1]))/area);
  }
  if (!hits.length) return null;
  // Shared edges can hit twice. The isolated strip must identify a single level.
  assert.ok(Math.max(...hits)-Math.min(...hits) < 1e-6, 'multiple pavement levels at wheel point');
  return hits[0];
}

// config_for_vehicle("brz") and register_vehicle in the pinned vehicle_setup.rs.
const frontTrack = 1.68, rearTrack = 1.78;
const frontZ = 1.38, rearZ = -1.22;
const wheels = [
  ['FL', -frontTrack/2, frontZ], ['FR', frontTrack/2, frontZ],
  ['RL', -rearTrack/2, rearZ], ['RR', rearTrack/2, rearZ],
];

export function axleProfile(faces, {position, yaw, rowIndex}) {
  const c = Math.cos(Math.fround(yaw)), s = Math.sin(Math.fround(yaw));
  const heights = Object.fromEntries(wheels.map(([id,x,z]) => {
    const wx = position[0]+c*x+s*z, wz = position[2]-s*x+c*z;
    const y = pavementHeight(faces,wx,wz);
    assert.ok(y !== null, 'missing pavement at row ' + rowIndex + ' wheel ' + id);
    return [id,y];
  }));
  const {FL,FR,RL,RR} = heights;
  return {rowIndex, heights, frontCrossfallPct:100*(FR-FL)/frontTrack,
    rearCrossfallPct:100*(RR-RL)/rearTrack, axleGradePct:100*((FL+FR)-(RL+RR))/(2*(frontZ-rearZ))};
}

if (import.meta.main) {
  const git = (...args) => execFileSync('git',args,{encoding:'utf8'}).trim();
  const revision = git('rev-parse','HEAD');
  assert.equal(revision,'3e68bbffec9cdba4929cd3d06fa80411c8e744e4');
  assert.equal(git('diff','HEAD','--name-only'),'');
  assert.equal(git('rev-parse','HEAD:avenlab-server/src/vehicle_setup.rs'),'2f5dd30f382c3fd632f22eb3d8f191a484161bfa');
  const {nativeReturnTrial} = await import(pathToFileURL(resolve('frontend/scripts/i5-sr905-return-native.mjs')));
  const trial = await nativeReturnTrial();
  assert.equal(trial.inputSha256,'528e80806c799141bdc82c8d2d559dca1d78863e36a1b70e1e462f9983ec409a');
  const point = i => trial.verticesF32.slice(i*3,i*3+3);
  const profiles = trial.variants.map(({name,indices}) => {
    const faces = indices.map(face => face.map(point));
    return {name, rows:trial.poses.map(pose => axleProfile(faces,pose))};
  });
  const [control,reversed] = profiles;
  for (const [i,row] of control.rows.entries()) {
    for (const [id] of wheels) assert.ok(Math.abs(row.heights[id]-reversed.rows[i].heights[id]) < 1e-6);
  }
  console.log(JSON.stringify({evidence:'offline isolated pavement elevation at wheel offsets',revision,
    worldRevision:trial.sourceRevision,inputSha256:trial.inputSha256,colliderId:trial.colliderId,
    pairedReleaseSha256:trial.pairedReleaseSha256,profiles},null,2));
}

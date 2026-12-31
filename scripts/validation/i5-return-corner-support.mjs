// Run from the pinned Road Integration checkout. The trial generator reads Git from cwd.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const cross = (a, b, p) => (b[0]-a[0])*(p[1]-a[1]) - (b[1]-a[1])*(p[0]-a[0]);
export function covers(face, point) {
  if (cross(...face) === 0) return false;
  const sides = face.map((a,i) => cross(a,face[(i+1)%3],point));
  return sides.every(v => v >= 0) || sides.every(v => v <= 0);
}

// Interior diagonals are shared by two faces. Only perimeter edges measure
// how close a covered chassis corner is to leaving the isolated pavement.
export function perimeterEdges(indices) {
  const edges = new Map();
  for (const face of indices) {
    for (const [i, a] of face.entries()) {
      const b = face[(i + 1) % 3];
      const key = [Math.min(a, b), Math.max(a, b)].join(",");
      const edge = edges.get(key) ?? { endpoints: [a, b], count: 0 };
      edge.count++;
      assert.ok(edge.count <= 2, "non-manifold pavement edge");
      edges.set(key, edge);
    }
  }
  return [...edges.values()].filter(edge => edge.count === 1).map(edge => edge.endpoints);
}

export function segmentDistance([x,z], [ax,az], [bx,bz]) {
  const dx = bx-ax, dz = bz-az, lengthSquared = dx*dx + dz*dz;
  const t = lengthSquared ? Math.max(0, Math.min(1, ((x-ax)*dx + (z-az)*dz)/lengthSquared)) : 0;
  return Math.hypot(x-ax-t*dx, z-az-t*dz);
}

if (import.meta.main) {
  const git = (...args) => execFileSync('git', args, {encoding:'utf8'}).trim();
  const revision = git('rev-parse','HEAD');
  const pinnedInputs = {
    "0d4da24a4ed85b34cadedff1ae4961c754b619f0": "5d768b1bf2a3cb0775c86c31a1756191862196998eb27337ac7d54dbb9ddd0b1",
    "0359a5797604b9dd9df39beaba8ee3077795fc55": "528e80806c799141bdc82c8d2d559dca1d78863e36a1b70e1e462f9983ec409a",
  };
  assert.ok(Object.hasOwn(pinnedInputs, revision), "unreviewed road fixture");
  assert.equal(git('diff','HEAD','--name-only'),'');
  const {nativeReturnTrial} = await import(pathToFileURL(resolve('frontend/scripts/i5-sr905-return-native.mjs')));
  const trial = await nativeReturnTrial();
  assert.equal(trial.inputSha256,pinnedInputs[revision]);
  const config = git('show','HEAD:avenlab-server/src/vehicle_setup.rs').split('pub const BRZ: VehicleConfig =')[1];
  const [halfWidth,,halfLength] = JSON.parse(config.match(/chassis_half_extents:\s*(\[[^\]]+\])/)[1]);
  const variants = trial.variants.map(({name, indices}) => {
    const point = i => [trial.verticesF32[3*i], trial.verticesF32[3*i+2]];
    const faces = indices.map(face => face.map(point));
    const perimeter = perimeterEdges(indices).map(edge => edge.map(point));
    assert.ok(perimeter.length);
    let closestCoveredCorner = null;
    const misses = [];
    for (const {rowIndex,position,yaw} of trial.poses) {
      const c = Math.cos(yaw), s = Math.sin(yaw);
      for (const x of [-halfWidth, halfWidth]) for (const z of [-halfLength, halfLength]) {
        const corner = [position[0]+c*x+s*z, position[2]-s*x+c*z];
        if (!faces.some(face => covers(face,corner))) {
          misses.push({rowIndex,x,z,corner});
          continue;
        }
        const distanceM = Math.min(...perimeter.map(([a,b]) => segmentDistance(corner,a,b)));
        if (!closestCoveredCorner || distanceM < closestCoveredCorner.distanceM)
          closestCoveredCorner = {rowIndex,x,z,distanceM};
      }
    }
    return {name, rays:4*trial.poses.length, closestCoveredCorner, misses};
  });
  console.log(JSON.stringify({revision,world:trial.sourceRevision,input:trial.inputSha256,variants},null,2));
  if (variants.some(v => v.misses.length)) process.exitCode = 1;
}

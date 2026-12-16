// Offline signed surface separation on the inactive return, in world metres.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {terrainFaces} from '../src/worldBuilder/generation/landSurvey.ts';
import {area, intersection} from './i5-sr905-support-footprint.mjs';
import {height} from './i5-sr905-receiver-fit.mjs';
import {returnSurface} from './i5-sr905-return-surface.mjs';

const pin = '8936913b77ce71f693213561c2d261402719a2d1';
function projected(corners) {
  return {corners, plan: corners.map(([x,,z]) => [x,z])};
}

export function terrainOffsets(surfaceTriangles, objects) {
  const faces = surfaceTriangles.map(projected);
  const points = faces.flatMap(face => face.plan);
  const xs = points.map(p => p[0]), zs = points.map(p => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minZ = Math.min(...zs), maxZ = Math.max(...zs);
  const results = [];
  for (const [sourceIndex, object] of objects.entries()) {
    let lowest, highest, facePairs = 0, overlapAreaM2 = 0;
    const surfaceFaces = new Set();
    for (const corners of terrainFaces([object])) {
      if (corners.every(p => p[0] < minX) || corners.every(p => p[0] > maxX)
          || corners.every(p => p[2] < minZ) || corners.every(p => p[2] > maxZ)) continue;
      const terrain = projected(corners);
      if (area(terrain.plan) <= 1e-9) continue;
      for (const [surfaceFace, surface] of faces.entries()) {
        const overlap = intersection(terrain.plan, surface.plan);
        const overlapM2 = area(overlap);
        if (overlapM2 <= 1e-10) continue;
        facePairs++;
        overlapAreaM2 += overlapM2;
        surfaceFaces.add(surfaceFace);
        // A difference between two planes reaches its extrema at clipped vertices.
        for (const plan of overlap) {
          const deltaM = height(terrain, plan) - height(surface, plan);
          if (!lowest || deltaM < lowest.deltaM) lowest = {deltaM, plan, surfaceFace};
          if (!highest || deltaM > highest.deltaM) highest = {deltaM, plan, surfaceFace};
        }
      }
    }
    if (facePairs) results.push({id: object.id, sourceIndex, facePairs, surfaceFaceCount: surfaceFaces.size, overlapAreaM2, lowest, highest});
  }
  return results;
}

export function returnTerrain() {
  const surface = returnSurface(pin);
  assert.equal(surface.geometrySha256, '8a56bd242a752c4e47b23edeba8fa4028e5e348f7a463d9081d1d6f75a8a0556');
  const path = 'avenlab-server/src/assets/blocks/binational_practice_colliders.json';
  const world = JSON.parse(execFileSync('git', ['show', pin + ':' + path], {maxBuffer: 64 * 1024 * 1024}));
  const offsets = terrainOffsets(surface.triangles, world.authored_layout.objects);
  return {revision: pin, world: world.map_id, lanes: surface.sourceAdjacency,
    collisionSha256: surface.collisionSha256, surfaceSha256: surface.geometrySha256,
    activation: 'inactive', namedSupport: surface.supportOwners, offsets};
}

if (import.meta.main) console.log(JSON.stringify(returnTerrain(), null, 2));

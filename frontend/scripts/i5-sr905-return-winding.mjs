import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {returnSurface} from './i5-sr905-return-surface.mjs';
import {triangleGeometrySha256} from './i5-sr905-return-handoff.mjs';

const require = createRequire(import.meta.url);
const R = require('@dimforge/rapier3d-compat');
const source = '8936913b77ce71f693213561c2d261402719a2d1';

// Both shapes use identical f32 vertices, probe centers and triangle IDs.
// Only the last two indices in each candidate face change places.
export async function windingPair({includeMesh = false} = {}) {
  assert.equal(require('@dimforge/rapier3d-compat/package.json').version, '0.12.0');
  await R.init();
  const surface = returnSurface(source);
  assert.equal(surface.geometrySha256, '8a56bd242a752c4e47b23edeba8fa4028e5e348f7a463d9081d1d6f75a8a0556');
  const vertices = [], byPoint = new Map();
  function index(point) {
    const key = JSON.stringify(point);
    if (!byPoint.has(key)) {
      byPoint.set(key, vertices.length / 3);
      vertices.push(...point);
    }
    return byPoint.get(key);
  }
  const faces = surface.triangles.map(face => face.map(index));
  const positions = Float32Array.from(vertices);
  const probes = surface.triangles.map(face => [0,1,2].map(axis =>
    face.reduce((sum, point) => sum + point[axis], 0) / 3));
  const seenEdges = new Set();
  const interiorEdges = [];
  for (const face of faces) {
    for (let i = 0; i < 3; i++) {
      const a = face[i], b = face[(i+1)%3];
      const key = [Math.min(a,b), Math.max(a,b)].join(',');
      if (seenEdges.has(key)) {
        interiorEdges.push([a,b]);
        probes.push([0,1,2].map(axis => (positions[3*a+axis] + positions[3*b+axis])/2));
      }
      seenEdges.add(key);
    }
  }
  const flipped = ([a,b,c]) => [a,c,b];
  function measure(indices) {
    const world = new R.World({x:0, y:0, z:0});
    try {
      const mesh = world.createCollider(R.ColliderDesc.trimesh(positions, Uint32Array.from(indices.flat())));
      const ball = new R.Ball(0.1);
      return probes.map(([x,y,z]) => {
        const hit = mesh.castRayAndGetNormal(new R.Ray({x,y:y+1,z}, {x:0,y:-1,z:0}), 2, true);
        const contact = mesh.contactShape(ball, {x,y:y+0.095,z}, {x:0,y:0,z:0,w:1}, 0);
        return {rayDistance:hit?.toi ?? null, rayNormalY:hit?.normal.y ?? null,
          ballDistance:contact?.distance ?? null, ballNormalY:contact?.normal1.y ?? null};
      });
    } finally {
      world.free();
    }
  }
  return {world:surface.worldId, source, fixture:surface.fixtureId, rapier:R.version(),
    geometry:surface.geometrySha256, reversedGeometry:triangleGeometrySha256(surface.triangles.map(flipped)),
    uniqueVertices:byPoint.size, faceCenters:faces.length, sharedEdgeMidpoints:interiorEdges.length,
    control:measure(faces), reversed:measure(faces.map(flipped)),
    ...(includeMesh ? {mesh:{verticesF32:Array.from(positions), controlIndices:faces,
      reversedIndices:faces.map(flipped), interiorEdges, probeCenters:probes}} : {})};
}

if (import.meta.main) console.log(JSON.stringify(await windingPair({includeMesh:process.argv.includes('--mesh')})));

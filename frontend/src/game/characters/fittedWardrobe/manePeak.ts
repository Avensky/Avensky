import { BufferGeometry, DoubleSide, Float32BufferAttribute, MathUtils, Ray, Uint16BufferAttribute } from "three";
import { MeshBVH } from "three-mesh-bvh";
import { curlyEdgeUniform } from "./curlyScalp.ts";

const cached = new WeakMap<BufferGeometry, Map<number, BufferGeometry>>();
const line = curlyEdgeUniform("Curly_01").value;

function leadingEdge(bearing: number) {
  const step = MathUtils.euclideanModulo(bearing / MathUtils.degToRad(10), line.length);
  const i = Math.floor(step);
  const baseline = MathUtils.lerp(line[i], line[(i + 1) % line.length], step - i);
  const distance = Math.abs(bearing);
  // Keep the roots nearly level across the forehead, then follow the traced temples.
  const forehead = MathUtils.lerp(line[0] - .003, baseline, MathUtils.smoothstep(distance, .34, .64));
  const peakDepth = .004 * (1 - MathUtils.smoothstep(distance, 0, .30));
  return forehead - peakDepth;
}

// Lay overlapping strips of the cut's own strand atlas on the frontal scalp in bind space.
// The lowest vertex is at the hairline. The strands spread towards the sides as they rise.
export function manePeakGeometry(face: BufferGeometry, headIndex: number) {
  if (headIndex < 0 || !face.index || !face.hasAttribute("position")) return;
  const existing = cached.get(face)?.get(headIndex);
  if (existing) return existing;
  // Indirect indexing preserves the shared face's triangle order for animation and other fits.
  const options = { indirect: true, setBoundingBox: false };
  const surface = new MeshBVH(face, options);
  const ray = new Ray();
  const points: number[] = [], uv: number[] = [], indices: number[] = [];
  const weights: number[] = [], joints: number[] = [];
  const columns = 4, rows = 9;
  for (let strip = -17; strip <= 17; strip++) {
    const center = strip * .069;
    const first = points.length / 3;
    for (let row = 0; row <= rows; row++) {
      const t = row / rows;
      // Start at the fine ends of the first atlas lock, just above the next texture island.
      const textureV = .649 - .33 * t - .16 * (1 - (1 - t) ** 5);
      for (let col = 0; col <= columns; col++) {
        const u = col / columns;
        const bearing = center + (u - .5) * .146;
        const sweep = .33 * Math.tanh(2.7 * bearing) * t;
        const angle = bearing + sweep + .019 * Math.sin(strip * 1.7) * Math.sin(Math.PI * t);
        const edge = leadingEdge(bearing) + .0013 * Math.sin(strip * 1.91);
        const y = MathUtils.lerp(edge, 1.651, t);
        ray.direction.set(-Math.sin(angle), 0, -Math.cos(angle));
        ray.origin.set(0, y, .009).addScaledVector(ray.direction, -.20);
        const hit = surface.raycastFirst(ray, DoubleSide);
        if (!hit || hit.distance >= .20) return;
        const clearance = .0009 + .0015 * t + .00045 * Math.sin(Math.PI * u) + .00018 * Math.cos(strip * 1.77);
        const p = hit.point.addScaledVector(ray.direction, -clearance);
        points.push(p.x, p.y, p.z);
        uv.push(.083 + .102 * u, textureV);
        joints.push(headIndex, 0, 0, 0);
        weights.push(1, 0, 0, 0);
        if (row && col) {
          const upperRight = first + row * (columns + 1) + col;
          const lowerRight = upperRight - columns - 1;
          indices.push(lowerRight - 1, lowerRight, upperRight - 1, lowerRight, upperRight, upperRight - 1);
        }
      }
    }
  }
  const geometry = new BufferGeometry();
  const strandUV = new Float32BufferAttribute(uv, 2);
  geometry.setAttribute("position", new Float32BufferAttribute(points, 3));
  geometry.setAttribute("uv", strandUV);
  geometry.setAttribute("uv3", strandUV);
  geometry.setAttribute("skinIndex", new Uint16BufferAttribute(joints, 4));
  geometry.setAttribute("skinWeight", new Float32BufferAttribute(weights, 4));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const variants = cached.get(face) ?? new Map<number, BufferGeometry>();
  variants.set(headIndex, geometry);
  cached.set(face, variants);
  function release() {
    face.removeEventListener("dispose", release);
    variants.delete(headIndex);
    geometry.dispose();
  }
  face.addEventListener("dispose", release);
  return geometry;
}

import { BufferGeometry, DoubleSide, MathUtils, Ray, Vector3 } from "three";
import { MeshBVH } from "three-mesh-bvh";
import { curlyHairlineHeight, curlyEdgeUniform } from "./curlyScalp.ts";

// Front lock islands in the verified Curly_01 export. First vertex, vertex count,
// attachment angle, signed half-width (degrees) and first turn drop (mm).
const frontLocks = [
  [7994,174,-52,-8,8], [22340,174,-43,-9,12], [27660,174,-36,9,6], [6950,174,-29,9,8],
  [7124,174,-21,-8,4], [7298,174,-14,9,6], [30474,156,-8,8,2], [11030,156,-2,8,4],
  [30799,156,4,8,3], [10562,156,10,9,6], [6254,174,17,8,4], [6428,174,24,-9,7],
  [6602,174,31,8,8], [10718,156,38,9,11], [11687,189,45,8,8], [11498,189,53,8,12],
];
const surfaceOptions = { indirect: true, setBoundingBox: false };
const cached = new WeakMap<BufferGeometry, WeakMap<BufferGeometry, BufferGeometry>>();

// UV3 runs from the attachment to the tip on each island. Seat the original
// root and the first turn of the lock, then ease back into its authored drape.
export function seatManeRoots(locks: BufferGeometry, face: BufferGeometry) {
  const previous = cached.get(face)?.get(locks);
  if (previous) return previous;
  const uv = locks.getAttribute("uv3");
  if (!uv || locks.getAttribute("position").count !== 37107 || !face.index) return locks;
  const line = curlyEdgeUniform("Curly_01").value;
  const surface = new MeshBVH(face, surfaceOptions);
  const ray = new Ray(), original = new Vector3(), fitted = new Vector3();
  const geometry = locks.clone();
  const points = geometry.getAttribute("position"), normals = geometry.getAttribute("normal");
  const normal = new Vector3();
  const contact = line.map(() => 0);
  for (const [first, count, degrees, halfWidth, dropMm] of frontLocks) {
    let u0 = Infinity, v0 = Infinity, u1 = -Infinity, v1 = -Infinity;
    for (let i = first; i < first + count; i++) {
      u0 = Math.min(u0, uv.getX(i)); u1 = Math.max(u1, uv.getX(i));
      v0 = Math.min(v0, uv.getY(i)); v1 = Math.max(v1, uv.getY(i));
    }
    if (u1 === u0 || v1 === v0) { geometry.dispose(); return locks; }
    const root = new Vector3();
    let samples = 0;
    for (let i = first; i < first + count; i++) {
      if ((uv.getY(i) - v0) / (v1 - v0) > .026) continue;
      root.add(original.fromBufferAttribute(points, i));
      samples++;
    }
    root.divideScalar(samples);
    for (let i = first; i < first + count; i++) {
      const along = (uv.getY(i) - v0) / (v1 - v0);
      if (along >= .205) continue;
      const across = 2 * (uv.getX(i) - u0) / (u1 - u0) - 1;
      original.fromBufferAttribute(points, i);
      const bend = MathUtils.smoothstep(along, .012, .085);
      const sweep = MathUtils.clamp((original.x - root.x) * 450, -20, 20);
      const width = MathUtils.lerp(.55, 1, bend);
      const angle = MathUtils.degToRad(degrees + halfWidth * width * across + sweep * bend);
      const curlHeight = MathUtils.clamp((original.y - root.y) * .80, -.001 * dropMm, .022);
      // The visible first turn sweeps a few millimetres over the forehead
      // before feeding back into the hanging ringlet.
      const roll = Math.sin(Math.PI * MathUtils.clamp((along - .012) / .16, 0, 1));
      const height = curlyHairlineHeight(line, angle) + curlHeight * bend - (.008 + .0015 * across) * roll;
      ray.direction.set(-Math.sin(angle), 0, -Math.cos(angle));
      ray.origin.set(0, height, .009).addScaledVector(ray.direction, -.18);
      const hit = surface.raycastFirst(ray, DoubleSide);
      if (!hit) { geometry.dispose(); return locks; }
      const clearance = .00080 + (.003 + .005 * (1 - across * across)) * MathUtils.smoothstep(along, .012, .12);
      fitted.copy(hit.point).addScaledVector(ray.direction, -clearance);
      fitted.lerp(original, MathUtils.smoothstep(along, .055, .205));
      // Interpolation across two points on a rounded head can cut through the skin.
      // Constrain the blended position at its own angle, including the temples.
      if (along > .055) {
        const radius = Math.hypot(fitted.x, fitted.z - .009);
        ray.direction.set(-fitted.x / radius, 0, (.009 - fitted.z) / radius);
        ray.origin.set(0, fitted.y, .009).addScaledVector(ray.direction, -.18);
        const under = surface.raycastFirst(ray, DoubleSide);
        if (under) {
          const base = .18 - under.distance;
          const gap = radius - base;
          const hugging = 1 - MathUtils.smoothstep(along, .09, .205);
          const clearance = MathUtils.lerp(Math.max(.0043, gap), MathUtils.clamp(gap, .0043, .006), hugging);
          fitted.addScaledVector(ray.direction, gap - clearance);
        }
      }
      points.setXYZ(i, fitted.x, fitted.y, fitted.z);
      if (along <= .105) {
        const bearing = Math.atan2(fitted.x, fitted.z - .009);
        const sector = Math.round(MathUtils.radToDeg(bearing) / 10 + 36) % 36;
        contact[sector] = Math.max(contact[sector], curlyHairlineHeight(line, bearing) - fitted.y);
      }
      if (normals && hit.normal) {
        const free = MathUtils.smoothstep(along, .055, .205);
        normal.fromBufferAttribute(normals, i).lerp(hit.normal.normalize(), 1 - free).normalize();
        normals.setXYZ(i, normal.x, normal.y, normal.z);
      }
    }
  }
  // Continue the dyed scalp under the seated first turn. Only that contact band
  // contributes, so hanging lengths cannot paint the forehead or the ears.
  geometry.userData.maneHairline = line.map((height, i) => height - Math.max(0,
    .60 * contact[i] + .20 * (contact[(i + 35) % 36] + contact[(i + 1) % 36]) - .001));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  const byLocks = cached.get(face) ?? new WeakMap<BufferGeometry, BufferGeometry>();
  cached.set(face, byLocks);
  byLocks.set(locks, geometry);
  function release() {
    face.removeEventListener("dispose", release);
    locks.removeEventListener("dispose", release);
    byLocks.delete(locks);
    geometry.dispose();
  }
  locks.addEventListener("dispose", release);
  face.addEventListener("dispose", release);
  return geometry;
}

import { BufferGeometry, DoubleSide, MathUtils, Ray, Vector3 } from "three";
import { MeshBVH } from "three-mesh-bvh";
import { curlyHairlineHeight, curlyEdgeUniform } from "./curlyScalp.ts";

// Root islands in the verified mane export, ordered from temple to temple.
// Each island has its own atlas rectangle and its own authored curl.
const frontLocks = [
  [7994,174,-52], [22340,174,-43], [27660,174,-36], [6950,174,-29],
  [7124,174,-21], [7298,174,-14], [30474,156,-8], [11030,156,-2],
  [30799,156,4], [10562,156,10], [6254,174,17], [6428,174,24],
  [6602,174,31], [10718,156,38], [11687,189,45], [11498,189,53],
];
const surfaceOptions = { indirect: true, setBoundingBox: false };
const cached = new WeakMap<BufferGeometry, WeakMap<BufferGeometry, BufferGeometry>>();

// Only the root centre is fitted. The entire first turn moves with it, keeping
// the artist's lift, width, normals and gaps between adjacent coils.
export function seatManeRoots(locks: BufferGeometry, face: BufferGeometry) {
  const previous = cached.get(face)?.get(locks);
  if (previous) return previous;
  const uv = locks.getAttribute("uv3");
  const authored = locks.getAttribute("position");
  if (!uv || authored.count !== 37107 || !face.index) return locks;
  const line = curlyEdgeUniform("Curly_01").value;
  const surface = new MeshBVH(face, surfaceOptions);
  const ray = new Ray(), root = new Vector3(), point = new Vector3(), shift = new Vector3();
  const geometry = locks.clone();
  const fitted = geometry.getAttribute("position");
  for (const [first, count, sector] of frontLocks) {
    let v0 = Infinity, v1 = -Infinity;
    for (let i = first; i < first + count; i++) {
      v0 = Math.min(v0, uv.getY(i));
      v1 = Math.max(v1, uv.getY(i));
    }
    if (!(v1 > v0)) continue;
    root.set(0, 0, 0);
    let samples = 0;
    for (let i = first; i < first + count; i++) {
      if (uv.getY(i) > v0 + .026 * (v1 - v0)) continue;
      root.add(point.fromBufferAttribute(authored, i));
      samples++;
    }
    if (!samples) continue;
    root.divideScalar(samples);
    const bearing = Math.atan2(root.x, root.z - .009);
    if (Math.abs(bearing) > Math.PI / 2) continue;
    // Keep neighbouring curls on their own side of the forehead. Aim just
    // inside the traced hairline, where the root edge can bury into the dye.
    const angle = bearing + MathUtils.clamp(MathUtils.degToRad(sector) - bearing, -.15, .15);
    ray.direction.set(-Math.sin(angle), 0, -Math.cos(angle));
    ray.origin.set(0, curlyHairlineHeight(line, angle) + .003, .009).addScaledVector(ray.direction, -.18);
    const hit = surface.raycastFirst(ray, DoubleSide);
    if (!hit) continue;
    shift.copy(hit.point).addScaledVector(ray.direction, -.001).sub(root).clampLength(0, .025);
    for (let i = first; i < first + count; i++) {
      const along = (uv.getY(i) - v0) / (v1 - v0);
      const weight = 1 - MathUtils.smoothstep(along, .30, .70);
      if (weight === 0) continue;
      point.fromBufferAttribute(authored, i).addScaledVector(shift, weight);
      fitted.setXYZ(i, point.x, point.y, point.z);
    }
  }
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

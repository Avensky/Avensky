import { Box3, MathUtils, SkinnedMesh, Vector3, type BufferGeometry, type Object3D, type Triangle } from "three";
import type { MeshBVH } from "three-mesh-bvh";
import { wardrobeCoverageSurface } from "../wardrobeCoverage";

type Positions = ReturnType<BufferGeometry["getAttribute"]>;
const wrapPositions = new WeakMap<BufferGeometry, WeakMap<BufferGeometry, Positions>>();

/** Keep the wrap outside whichever briefs are worn. Only nearby skirt vertices move. */
export function fitSwimWrap(skirt: Object3D, briefs: Object3D): BufferGeometry[] {
  const surfaces: MeshBVH[] = [];
  const bounds = new Box3();
  let briefGeometry: BufferGeometry | undefined;
  briefs.traverse(part => {
    if (!(part instanceof SkinnedMesh)) return;
    const surface = wardrobeCoverageSurface(part.geometry);
    if (!surface) return;
    surfaces.push(surface);
    briefGeometry = part.geometry;
    bounds.union(surface.getBoundingBox(new Box3()));
  });
  // One skinned primitive per fitted brief in this collection. Several actors and
  // preview rebuilds can share the same source, but each garment owns its drawn geometry.
  let cache: WeakMap<BufferGeometry, Positions> | undefined;
  if (surfaces.length === 1 && briefGeometry) {
    cache = wrapPositions.get(briefGeometry) ?? new WeakMap();
    wrapPositions.set(briefGeometry, cache);
  }
  // Fade across the nearest 40 mm of cloth so adjacent wrap folds keep their shape.
  const reach = .040, clearance = .014, fullWeight = .018;
  bounds.expandByScalar(reach);
  const fitted: BufferGeometry[] = [];
  const point = new Vector3(), radial = new Vector3(), offset = new Vector3();
  const hit = new Vector3();
  let move = 0;
  // Several layers of a bow or strap can fill the same neighborhood. The closest
  // triangle can be its underside; test each nearby face for the outside envelope.
  const nearby = {
    intersectsBounds(box: Box3) {
      // The most outward corner bounds the correction of every face in this node.
      const x = radial.x < 0 ? box.min.x : box.max.x;
      const z = radial.z < 0 ? box.min.z : box.max.z;
      const maximum = clearance + (x - point.x) * radial.x + (z - point.z) * radial.z;
      if (maximum <= move) return false;
      return maximum * (1 - MathUtils.smoothstep(box.distanceToPoint(point), fullWeight, reach)) > move;
    },
    intersectsTriangle(triangle: Triangle) {
      triangle.closestPointToPoint(point, hit);
      const distance = point.distanceTo(hit);
      if (distance < reach) {
        const gap = offset.subVectors(point, hit).dot(radial);
        const blend = 1 - MathUtils.smoothstep(distance, fullWeight, reach);
        move = Math.max(move, (clearance - gap) * blend);
      }
      return false;
    },
  };
  skirt.traverse(part => {
    if (!(part instanceof SkinnedMesh)) return;
    const source: BufferGeometry = part.geometry;
    const original = source.getAttribute("position");
    const saved = cache?.get(source);
    let geometry: BufferGeometry | undefined = saved && source.clone().setAttribute("position", saved.clone());
    for (let i = 0; !saved && i < original.count; i++) {
      point.fromBufferAttribute(original, i);
      if (!bounds.containsPoint(point)) continue;
      radial.set(point.x, 0, point.z).normalize();
      move = 0;
      for (const surface of surfaces) surface.shapecast(nearby);
      if (move <= 0) continue;
      geometry ??= source.clone();
      point.addScaledVector(radial, move);
      geometry.getAttribute("position").setXYZ(i, point.x, point.y, point.z);
    }
    if (geometry) {
      if (!saved) cache?.set(source, geometry.getAttribute("position").clone());
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
      part.geometry = geometry;
      fitted.push(geometry);
    }
  });
  for (const surface of surfaces) surface.geometry.dispose();
  return fitted;
}

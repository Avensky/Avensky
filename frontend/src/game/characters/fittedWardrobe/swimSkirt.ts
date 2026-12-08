import { Box3, MathUtils, SkinnedMesh, Vector3, type BufferGeometry, type Object3D, type Triangle } from "three";
import type { MeshBVH } from "three-mesh-bvh";
import { wardrobeCoverageSurface } from "../wardrobeCoverage";

type Positions = ReturnType<BufferGeometry["getAttribute"]>;
type WrapFit = { panels: BufferGeometry[]; positions: WeakMap<BufferGeometry, Positions | null> };
const wrapPositions = new WeakMap<BufferGeometry, WrapFit>();

/** Keep the wrap outside whichever briefs are worn. Only nearby skirt vertices move. */
export function fitSwimWrap(skirt: Object3D, briefs: Object3D): BufferGeometry[] {
  const panels: BufferGeometry[] = [];
  briefs.traverse(part => { if (part instanceof SkinnedMesh) panels.push(part.geometry); });
  if (!panels.length) return [];
  // Lace and its opaque binding can be separate primitives. A fit is reusable
  // only if every source panel belongs to the same geometry set.
  let entry = wrapPositions.get(panels[0]);
  if (!entry || entry.panels.length !== panels.length || entry.panels.some((panel, i) => panel !== panels[i])) {
    entry = { panels, positions: new WeakMap() };
    wrapPositions.set(panels[0], entry);
  }
  const cache = entry.positions;
  const surfaces: MeshBVH[] = [];
  const bounds = new Box3();
  let prepared = false;
  // Fade across the nearest 40 mm of cloth so adjacent wrap folds keep their shape.
  const reach = .040, clearance = .014, fullWeight = .018;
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
    const saved = cache.get(source);
    if (saved === null) return;
    if (!saved && !prepared) {
      prepared = true;
      for (const panel of panels) {
        const surface = wardrobeCoverageSurface(panel);
        if (!surface) continue;
        surfaces.push(surface);
        bounds.union(surface.getBoundingBox(new Box3()));
      }
      bounds.expandByScalar(reach);
    }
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
      if (!saved) cache.set(source, geometry.getAttribute("position").clone());
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
      part.geometry = geometry;
      fitted.push(geometry);
    } else {
      cache.set(source, null);
    }
  });
  for (const surface of surfaces) surface.geometry.dispose();
  return fitted;
}

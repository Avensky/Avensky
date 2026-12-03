import { partTransform } from "../worldBuilder/document/layoutDocument.ts";
import type { MapSnapshot } from "../store/world/worldStore.ts";

/** Cache overhead slabs once per map. The visual test uses the camera position
 * while server road exposure uses actual fixed colliders above the vehicle. */
export function rainCover(map: MapSnapshot | null) {
  const layout = map?.authored_layout;
  if (!map || !layout) return () => false;
  const [sx, sz] = map.cell;
  const [ox, oz] = map.layout.kind === "fixed_grid" ? map.layout.origin : [0, 0];
  const slabs = layout.objects.flatMap(item => {
    if (!item.solid) return [];
    return item.parts.flatMap(part => {
      if (part.solid === false || part.shape === "wedge") return [];
      const { position: [x, y, z], size: [w, h, d], yaw } = partTransform(item, part);
      if (w < 2 || d < 2 || h > Math.min(w, d)) return [];
      return [{ x, y: y - h / 2, z, w, d, c: Math.cos(yaw), s: Math.sin(yaw),
        rise: (part.rise ?? 0) * item.size[1] }];
    });
  });
  return (x: number, y: number, z: number) => {
    const px = x - (layout.repeat ? Math.round(x / sx) : ox) * sx;
    const pz = z - (layout.repeat ? Math.round(z / sz) : oz) * sz;
    for (const slab of slabs) {
      const dx = px - slab.x, dz = pz - slab.z;
      const localX = slab.c * dx - slab.s * dz;
      if (Math.abs(localX) > slab.w / 2 || Math.abs(slab.s * dx + slab.c * dz) > slab.d / 2) continue;
      const above = slab.y + slab.rise * localX / slab.w - y;
      if (above > 0 && above <= 120) return true;
    }
    return false;
  };
}

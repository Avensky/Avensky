import type { MapSnapshot } from "../../store/world/worldStore.ts";
import { swellHeight } from "../../world/coastalWaves.ts";
import { partTransform, type LayoutObject, type LayoutPart } from "../document/layoutDocument.ts";

export const isWaterRegion = (o: LayoutObject) => ['coastal-water-visual', 'excavated-water'].includes(o.piece);
export function inlandWaterSurface(item: LayoutObject, part: LayoutPart) {
  return item.piece === "excavated-water" && !item.solid && part.shape === "box" && part === item.parts[0];
}

/** Same yaw and footprint test used by the server's Coast water lookup. */
function waterRegionAt(objects: LayoutObject[], x: number, z: number) {
  for (const o of objects) {
    if (!isWaterRegion(o)) continue;
    const a = o.yaw * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), dx = x - o.position[0], dz = z - o.position[2];
    if (Math.abs(c * dx - s * dz) <= o.size[0] / 2 && Math.abs(s * dx + c * dz) <= o.size[2] / 2)
      return o;
  }
  return null;
}

function surface(tile: LayoutObject, x: number, z: number, seconds?: number) {
  return tile.position[1] + tile.size[1] +
    (tile.piece === "coastal-water-visual" && seconds !== undefined ? swellHeight(x, z, seconds) : 0);
}

export function waterSurfaceAt(objects: LayoutObject[], x: number, z: number, seconds?: number) {
  const tile = waterRegionAt(objects, x, z);
  return tile && surface(tile, x, z, seconds);
}

type SlabHeight = (x: number, z: number) => number;
type CameraWater = {
  submergedAt: (x: number, y: number, z: number, seconds?: number) => boolean;
  roadFloorAt: (x: number, y: number, z: number) => number | null;
};
const dry: CameraWater = { submergedAt: () => false, roadFloorAt: () => null };
const cameraCache = new WeakMap<MapSnapshot, CameraWater>();

/** Keep the water surface above a tunnel intact for ships and waves. Only
 * the space between the road and submerged ceiling is dry, as in Coast. */
export function cameraWater(map: MapSnapshot | null): CameraWater {
  if (!map) return dry;
  const cached = cameraCache.get(map);
  if (cached) return cached;
  const layout = map?.authored_layout;
  const waters = layout?.objects.filter(isWaterRegion) ?? [];
  if (!layout || !waters.length) {
    cameraCache.set(map, dry);
    return dry;
  }
  const [ox, oz] = !layout.repeat && map.layout.kind === "fixed_grid" ? map.layout.origin : [0, 0];
  const [sx, sz] = map.cell;
  const roads: SlabHeight[] = [], roofs: { height: SlabHeight; sealed: boolean }[] = [];
  for (const item of layout.objects) {
    const roof = item.piece === "excavated-tunnel-roof";
    if (!roof && item.piece !== "excavated-road") continue;
    const part = item.parts[0];
    if (!item.solid || item.destruction?.enabled || part?.shape !== "box" || part.solid === false) continue;
    const { position: [cx, cy, cz], size: [w, h, d], yaw } = partTransform(item, part);
    const c = Math.cos(yaw), s = Math.sin(yaw), grade = (part.rise ?? 0) * item.size[1] / w;
    const level = cy + (roof ? -h : h) / 2;
    const height: SlabHeight = (x, z) => {
      const dx = x - cx, dz = z - cz, localX = c * dx - s * dz;
      if (Math.abs(localX) > w / 2 || Math.abs(s * dx + c * dz) > d / 2) return -Infinity;
      return level + localX * grade;
    };
    if (roof) roofs.push({ height, sealed: /^(south-bay-tube|south-bay-glass-run)-roof-/.test(item.id) });
    else roads.push(height);
  }

  const localX = (x: number) => x - (layout.repeat ? Math.round(x / sx) : ox) * sx;
  const localZ = (z: number) => z - (layout.repeat ? Math.round(z / sz) : oz) * sz;
  function roadFloor(px: number, y: number, pz: number, tile: LayoutObject | null) {
    // The cut on either bank can be open to the sky. Beneath water the
    // road must also have a solid roof below the mean water surface.
    if (tile && !roofs.some(({height, sealed}) => {
      const ceiling = height(px, pz);
      return y < ceiling && (sealed || ceiling < tile.position[1] + tile.size[1]);
    })) return null;
    let floor = -Infinity;
    for (const height of roads) {
      const top = height(px, pz), gap = y - top;
      if (gap >= -.35 && gap <= 24) floor = Math.max(floor, top);
    }
    return floor === -Infinity ? null : floor;
  }
  const query: CameraWater = {
    submergedAt(x, y, z, seconds) {
      const px = localX(x), pz = localZ(z), tile = waterRegionAt(waters, px, pz);
      return tile !== null && y < surface(tile, x, z, seconds) - .25 && roadFloor(px, y, pz, tile) === null;
    },
    roadFloorAt(x, y, z) {
      const px = localX(x), pz = localZ(z);
      return roadFloor(px, y, pz, waterRegionAt(waters, px, pz));
    },
  };
  cameraCache.set(map, query);
  return query;
}

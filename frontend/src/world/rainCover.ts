import type { LineSegments, ShaderMaterial } from "three";
import { partTransform } from "../worldBuilder/document/layoutDocument.ts";
import type { MapSnapshot } from "../store/world/worldStore.ts";

const tunnels = new Set(["mountain-harbor-loop", "excavated-tunnel-roof", "urban-tunnel-shell"]);

function collectSlabs(map: MapSnapshot) {
  const layout = map.authored_layout;
  if (!layout) return [];
  const [ox, oz] = !layout.repeat && map.layout.kind === "fixed_grid" ? map.layout.origin : [0, 0];
  return layout.objects.flatMap(item => {
    if (!item.solid) return [];
    return item.parts.flatMap(part => {
      if (part.solid === false || part.shape === "wedge") return [];
      const { position: [x, y, z], size: [w, h, d], yaw } = partTransform(item, part);
      if (w < 2 || d < 2 || h > Math.min(w, d)) return [];
      const c = Math.cos(yaw), s = Math.sin(yaw);
      return [{
        x: x + ox * map.cell[0], y: y - h / 2, z: z + oz * map.cell[1], c, s,
        halfW: w / 2, halfD: d / 2, slope: (part.rise ?? 0) * item.size[1] / w,
        halfX: (Math.abs(c) * w + Math.abs(s) * d) / 2,
        halfZ: (Math.abs(s) * w + Math.abs(c) * d) / 2,
        tunnel: tunnels.has(item.piece),
      }];
    });
  });
}

type Slab = ReturnType<typeof collectSlabs>[number];
const cache = new WeakMap<MapSnapshot, Slab[]>();

function slabsFor(map: MapSnapshot | null) {
  if (!map) return [];
  let slabs = cache.get(map);
  if (!slabs) {
    slabs = collectSlabs(map);
    cache.set(map, slabs);
  }
  return slabs;
}

function underside(slab: Slab, dx: number, dz: number) {
  const localX = slab.c * dx - slab.s * dz;
  if (Math.abs(localX) > slab.halfW || Math.abs(slab.s * dx + slab.c * dz) > slab.halfD) return -Infinity;
  return slab.y + slab.slope * localX;
}

/** Point sensors and audio share exact slab footprints. The server checks its own colliders. */
export function rainShelter(map: MapSnapshot | null) {
  const slabs = slabsFor(map);
  const repeat = map?.authored_layout?.repeat;
  const [sx, sz] = map?.cell ?? [1, 1];
  return (x: number, y: number, z: number): "street" | "roof" | "tunnel" => {
    const px = repeat ? x - Math.round(x / sx) * sx : x;
    const pz = repeat ? z - Math.round(z / sz) * sz : z;
    let nearest = Infinity, tunnel = false;
    for (const slab of slabs) {
      const above = underside(slab, px - slab.x, pz - slab.z) - y;
      if (above > 0 && above <= 120 && above < nearest) {
        nearest = above;
        tunnel = slab.tunnel;
      }
    }
    return nearest === Infinity ? "street" : tunnel ? "tunnel" : "roof";
  };
}

export function rainCover(map: MapSnapshot | null) {
  const shelter = rainShelter(map);
  return (x: number, y: number, z: number) => shelter(x, y, z) !== "street";
}

// 21 m of visible rain plus a 10 m margin for camera movement in either direction.
// Texels stay locked to the world across updates, including at repeating map seams.
export const coverSpan = 64, coverSize = 256;
const step = coverSpan / coverSize;

export function rainHeightField(map: MapSnapshot | null) {
  const slabs = slabsFor(map);
  const heights = new Float32Array(coverSize * coverSize);
  const repeat = map?.authored_layout?.repeat;
  const [sx, sz] = map?.cell ?? [1, 1];
  let left = Infinity, top = Infinity;

  function raster(slab: Slab, x: number, z: number) {
    if (x + slab.halfX < left || x - slab.halfX > left + coverSpan ||
        z + slab.halfZ < top || z - slab.halfZ > top + coverSpan) return;
    const x0 = Math.max(0, Math.floor((x - slab.halfX - left) / step));
    const x1 = Math.min(coverSize, Math.ceil((x + slab.halfX - left) / step));
    const z0 = Math.max(0, Math.floor((z - slab.halfZ - top) / step));
    const z1 = Math.min(coverSize, Math.ceil((z + slab.halfZ - top) / step));
    for (let j = z0; j < z1; j++) {
      const dz = top + (j + .5) * step - z;
      for (let i = x0; i < x1; i++) {
        const index = j * coverSize + i;
        const height = underside(slab, left + (i + .5) * step - x, dz);
        if (height > heights[index]) heights[index] = height;
      }
    }
  }

  return {
    heights,
    get left() { return left; },
    get top() { return top; },
    update(x: number, z: number) {
      // Two metres of hysteresis prevent uploads when the eye sways at a cell edge.
      if (Math.abs(x - left - coverSpan / 2) <= 10 && Math.abs(z - top - coverSpan / 2) <= 10) return false;
      left = Math.round(x / 16) * 16 - coverSpan / 2;
      top = Math.round(z / 16) * 16 - coverSpan / 2;
      heights.fill(-Infinity);
      if (repeat && sx > 0 && sz > 0) {
        // Each authored cell is centered on a whole multiple of its dimensions.
        for (let i = Math.round(left / sx); i <= Math.round((left + coverSpan) / sx); i++) {
          for (let j = Math.round(top / sz); j <= Math.round((top + coverSpan) / sz); j++) {
            for (const slab of slabs) raster(slab, slab.x + i * sx, slab.z + j * sz);
          }
        }
      } else {
        for (const slab of slabs) raster(slab, slab.x, slab.z);
      }
      return true;
    },
  };
}

/** Use the live draw camera and material. The BRZ rear sensor is mounted on the
 * trunk, so its local position cannot locate its weather field in the world. */
export function rainRoofUpdate(field: ReturnType<typeof rainHeightField>): LineSegments["onBeforeRender"] {
  return (_renderer, _scene, camera, _geometry, material) => {
    const world = camera.matrixWorld.elements;
    if (!field.update(world[12], world[14])) return;
    const { roofOrigin, roofHeight } = (material as ShaderMaterial).uniforms;
    roofOrigin.value.set(field.left, field.top);
    roofHeight.value.needsUpdate = true;
  };
}

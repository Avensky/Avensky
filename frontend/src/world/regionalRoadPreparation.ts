import { BufferAttribute, BufferGeometry } from "three";
import { decodeSector } from "./regionalSurface.ts";
import { finishPavement } from "./regionalPavement.ts";

export type SurfaceJob = { id: number; surface: ArrayBuffer; paint?: ArrayBuffer; coastal?: boolean };
export type PreparedRoad = { layer: number; geometry: BufferGeometry };

// The input is a worker's copy or a private copy used by the fallback.
// The decoded ground attribute aliases its bytes. Never edit the raw cache.
export function prepareRoad({ surface, paint, coastal }: SurfaceJob): PreparedRoad[] {
  const layers = decodeSector(surface);
  if (paint) {
    try {
      for (const { layer, geometry } of decodeSector(paint, true)) {
        layers.push({ layer: layer + 1, geometry });
      }
    } catch {
      // A malformed optional overlay must not take down verified pavement.
    }
  }
  return finishPavement(layers, coastal);
}

export function packRoad(layers: PreparedRoad[]) {
  return layers.map(({ layer, geometry }) => ({
    layer,
    positions: geometry.getAttribute("position").array as Float32Array,
    normals: geometry.getAttribute("normal").array as Float32Array,
    indices: geometry.getIndex()?.array as Uint32Array | undefined,
  }));
}

export type RoadReply = { id: number; parts?: ReturnType<typeof packRoad> };

export function unpackRoad(parts: ReturnType<typeof packRoad>): PreparedRoad[] {
  return parts.map(({ layer, positions, normals, indices }) => {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(positions, 3));
    geometry.setAttribute("normal", new BufferAttribute(normals, 3));
    if (indices) geometry.setIndex(new BufferAttribute(indices, 1));
    return { layer, geometry };
  });
}

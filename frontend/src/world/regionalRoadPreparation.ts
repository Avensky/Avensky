import { BufferAttribute, BufferGeometry } from "three";
import { decodeSector } from "./regionalSurface.ts";
import { crossingY } from "./palmCrossing.ts";
import { clearPalmFaces, palmEarth } from "./palmSurface.ts";
import { palmX } from "./palmFreeDrive.ts";
import { finishPavement } from "./regionalPavement.ts";

export type SurfaceJob = { id: number; surface: ArrayBuffer; paint?: ArrayBuffer; coastal?: boolean; exit5a?: boolean; crossing?: boolean };
export type PreparedRoad = { layer: number; geometry: BufferGeometry };

// The input is a worker's copy or a private copy used by the fallback.
// The decoded ground attribute aliases its bytes. Never edit the raw cache.
export function prepareRoad({ surface, paint, coastal, exit5a, crossing }: SurfaceJob): PreparedRoad[] {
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
  let affected = false;
  if (coastal && exit5a) for (const { geometry, layer } of layers) {
    const sphere = geometry.boundingSphere!;
    if (sphere.center.x + sphere.radius < 6450 || sphere.center.x - sphere.radius > 7240 ||
        sphere.center.z + sphere.radius < 14080 || sphere.center.z - sphere.radius > 14900) continue;
    affected = true;
    if (crossing && layer!==1) clearPalmFaces(geometry);
    const p = geometry.getAttribute("position");
    for (let i=0; i<p.count; i++) {
      const x=p.getX(i), z=p.getZ(i);
      p.setX(i, palmX(x,z));
      if (crossing) {
        const grade = crossingY(x,p.getY(i),z,layer!==1);
        p.setY(i,layer===1 ? palmEarth(x,grade,z) : grade);
      }
    }
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
  }
  return finishPavement(layers, coastal, affected, !!crossing && affected);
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

import { BufferAttribute, BufferGeometry } from "three";
import { decodeSector } from "./regionalSurface.ts";
import { crossingY } from "./palmCrossing.ts";
import { clearPalmFaces, palmEarth } from "./palmSurface.ts";
import { palmWestEarth, walkEarth } from "./palmWestSurface.ts";
import { exit4Earth, nearExit4 } from "./palmExit4Surface.ts";
import { stationEarth } from "./palmStationSurface.ts";
import { palmX } from "./palmFreeDrive.ts";
import { trimCaysBayLayers } from "./caysBaySurface.ts";
import { finishPavement } from "./regionalPavement.ts";

export type SurfaceJob = { id: number; surface: ArrayBuffer; paint?: ArrayBuffer; coastal?: boolean; exit5a?: boolean; crossing?: boolean; west?: boolean; rainbow?: boolean; station?: boolean; exit4?: boolean; caysBay?: boolean; caysExtended?: boolean };
export type PreparedRoad = { layer: number; geometry: BufferGeometry };

// The input is a worker's copy or a private copy used by the fallback.
// The decoded ground attribute aliases its bytes. Never edit the raw cache.
export function prepareRoad({ surface, paint, coastal, exit5a, crossing, west, rainbow, station, exit4, caysBay, caysExtended }: SurfaceJob): PreparedRoad[] {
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
    const ramp=exit4 && west && crossing && layer===1 && nearExit4(sphere.center.x,sphere.center.z,sphere.radius);
    if (!ramp && (sphere.center.x + sphere.radius < (west && crossing ? 4180 : 6450) || sphere.center.x - sphere.radius > (station && crossing ? 7610 : west && crossing ? 7371 : 7240) ||
        sphere.center.z + sphere.radius < (crossing ? 13200 : 14080) || sphere.center.z - sphere.radius > (west ? 15530 : 15120))) continue;
    if (sphere.center.x + sphere.radius < 6450 &&
        (sphere.center.z + sphere.radius < 14200 || sphere.center.z - sphere.radius > 15530)) continue;
    affected = true;
    if (crossing && layer!==1) clearPalmFaces(geometry, west, station);
    const p = geometry.getAttribute("position");
    for (let i=0; i<p.count; i++) {
      const x=p.getX(i), z=p.getZ(i);
      p.setX(i, palmX(x,z));
      if (crossing) {
        const grade = crossingY(x,p.getY(i),z,layer!==1);
        const surfaceY=layer===1 ? palmEarth(x,grade,z) : grade;
        const base=west && layer===1 ? palmWestEarth(x,surfaceY,z) : surfaceY;
        const walked=rainbow && layer===1 ? walkEarth(x,base,z) : base;
        const yard=station && layer===1 ? stationEarth(x,walked,z) : walked;
        p.setY(i,ramp ? exit4Earth(x,yard,z) : yard);
      }
    }
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
  }
  const finished = finishPavement(layers, coastal, affected, !!crossing && affected, rainbow);
  if (caysBay) trimCaysBayLayers(finished, caysExtended);
  return finished;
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

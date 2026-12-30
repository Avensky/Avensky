import { bayFrame, trialDisplayScale } from "./workshopFraming.ts";
import { Box3, Mesh, Raycaster, Vector3, type Object3D } from "three";
import { vehicleSystems } from "../../vehicles/vehicleSystems.ts";

// Measured from the authored Plane_PISTE mesh at garage display scale.
const padDiameter = 132.165 * .06 * .98;
export const DEFAULT_PREVIEW_PLATFORM: [number, number] = [padDiameter, padDiameter];
// Current Tank's Hull mesh, excluding the cannon, in its authored orientation.
// Keep one shared scale without downloading the Tank just to size another car.
// Re-measure this reference when replacing the tank asset.
export const PREVIEW_LINEUP_REFERENCE = { model: "tank", width: 2.76154, length: 5.590224 } as const;

function tankChassisPart(object: Object3D) {
  let chassis = false;
  for (let part: Object3D | null = object; part; part = part.parent) {
    const name = String(part.userData.name ?? part.name).toLowerCase().replace(/[^a-z0-9]/g, "");
    if (/^(?:cannon|barrel|turret)\d*$/.test(name)) return false;
    if (/^(?:hull|chassis)\d*$/.test(name)) chassis = true;
  }
  return chassis;
}

function supportPart(object: Object3D) {
  for (let part: Object3D | null = object; part; part = part.parent) {
    const name = String(part.userData.name ?? part.name).toLowerCase().replace(/[^a-z0-9]/g, "");
    if (name === "tracks" || /^(?:wheel(?:fl|fr|rl|rr)|(?:fl|fr|rl|rr)(?:wheel|tire))\d*$/.test(name)
      || /^(?:calliper|caliper)(?:front|rear)[lr]\d*$/.test(name)) return true;
  }
  if (object instanceof Mesh) {
    const slots = Array.isArray(object.material) ? object.material : [object.material];
    return slots.some(material => /(?:tire|tyre)/i.test(material.name));
  }
  return false;
}

// Precise vertex bounds avoid the oversized transformed accessor boxes of
// rotated wheels. Ground the tires/tracks, not hidden helpers or body trim.
// Measure once before attaching the clone to a scaled/rotated display group.
export function measurePreviewBounds(root: Object3D, model?: string) {
  root.updateWorldMatrix(true, true);
  const bounds = new Box3(), contact = new Box3(), chassis = new Box3();
  const vertex = new Vector3();
  const marine = model !== undefined && vehicleSystems(model) === "marine";
  root.traverseVisible(object => {
    if (!(object instanceof Mesh)) return;
    const slots = Array.isArray(object.material) ? object.material : [object.material];
    if (!slots.some(material => material.visible && material.opacity > 0)) return;
    // Measure this mesh only. setFromObject also includes descendants, which
    // would put a child cannon back into an otherwise chassis-only box.
    const box = new Box3(), positions = object.geometry.getAttribute("position");
    if (!positions) return;
    if (marine) {
      // Ship art is already upright. Bounds per primitive avoid walking the
      // detailed hull and deck vertices on the UI thread.
      if (!object.geometry.boundingBox) object.geometry.computeBoundingBox();
      box.copy(object.geometry.boundingBox!).applyMatrix4(object.matrixWorld);
    } else {
      for (let i = 0; i < positions.count; i++) {
        box.expandByPoint(object.getVertexPosition(i, vertex).applyMatrix4(object.matrixWorld));
      }
    }
    bounds.union(box);
    if (supportPart(object)) contact.union(box);
    if (model === "tank" && tankChassisPart(object)) chassis.union(box);
  });
  const support = contact.isEmpty() ? bounds : contact;
  // Tracks are the fallback if a future Tank export lacks a named hull.
  const centering = model === "tank" ? (chassis.isEmpty() ? support : chassis) : bounds;
  return { bounds, support, centering, marine };
}

export function measurePreviewGrounding(root: Object3D): { position: [number, number, number]; footprint: [number, number] } {
  const { bounds, support } = measurePreviewBounds(root);
  if (bounds.isEmpty()) return { position: [0, 0, 0], footprint: [2, 4] };
  const center = support.getCenter(new Vector3()), size = support.getSize(new Vector3());
  return { position: [-center.x, -support.min.y, -center.z], footprint: [Math.max(0.5, size.x), Math.max(0.5, size.z)] };
}

export function previewPlacement(root: Object3D): [number, number, number] { return measurePreviewGrounding(root).position; }

// Probe the closed side panel in model meters so the result survives turntable scale and rotation.
export function measureDriverLean(root: Object3D, across: number, floor: number, along: number, side: number) {
  const panels: Mesh[] = [];
  root.traverseVisible(object => {
    if (object instanceof Mesh && !/mirror|window|glass|tire|tyre|wheel|decal/i.test(object.name)) panels.push(object);
  });
  const ray = new Raycaster();
  const gapAt = (height: number, alongOffset = 0) => {
    const z = along + alongOffset;
    const from = root.localToWorld(new Vector3(across, floor + height, z));
    const direction = root.localToWorld(new Vector3(across - side * .72, floor + height, z)).sub(from);
    ray.far = direction.length();
    ray.set(from, direction.normalize());
    const hit = ray.intersectObjects(panels, false).find(({ object, face }) => {
      if (!(object instanceof Mesh)) return false;
      const material = Array.isArray(object.material) ? object.material[face?.materialIndex ?? 0] : object.material;
      return material?.visible && !material.transparent && !/glass|window|mirror/i.test(material.name);
    });
    return hit ? side * (across - root.worldToLocal(hit.point).x) : Infinity;
  };
  // Fit the width of the coat against the panel, including front-door bulges.
  const hip = Math.min(gapAt(.78), gapAt(.93), gapAt(.93, -.16), gapAt(.93, .16));
  const lower = Math.min(gapAt(.3), gapAt(.56));
  const upper = gapAt(1.16);
  if (!Number.isFinite(hip) || !Number.isFinite(lower)) return undefined;
  // The lineup's outer bounds can come from mirrors. Stage inside that
  // envelope only as far as the boots and upper body have room.
  const offset = Math.min(.21, hip - .29, lower - .21, upper - .29);
  const distance = Math.min(hip, upper) - offset - .18;
  if (offset < 0 || distance < .02 || distance > .13) return undefined;
  return { offset, distance };
}

// Fit the whole lineup using the Tank's chassis as the reference,
// accounting for the preview's 90-degree vehicle heading. All models use the
// same factor so their original relative sizes are retained.
// Keep the floor contact and its shadow separate from this visual scale.
export function previewShowroomBounds(measurements: ReturnType<typeof measurePreviewBounds>,
  display: ReturnType<typeof fitPreviewToPlatform>) {
  if (measurements.bounds.isEmpty()) return;
  const { min, max } = measurements.bounds;
  const { scale, position } = display;
  // Some cars are centered on their wheels. Include mirrors and other off-center bodywork.
  const x = Math.max(Math.abs(min.x * scale + position[0]), Math.abs(max.x * scale + position[0]));
  const z = Math.max(Math.abs(min.z * scale + position[2]), Math.abs(max.z * scale + position[2]));
  return { radius: Math.hypot(x, z), halfHeight: (max.y - min.y) * scale / 2,
    centerY: (max.y + min.y) * scale / 2 + position[1] };
}

export type PreviewPlatform = readonly [number, number] | "garage";
export function fitPreviewToPlatform({ bounds, support, centering, marine }: ReturnType<typeof measurePreviewBounds>, platform: PreviewPlatform) {
  if (bounds.isEmpty()) return { scale: 1, position: [0, 0, 0] as [number, number, number], footprint: [2, 4] as [number, number], shadowOffset: [0, 0] as [number, number] };
  const center = centering.getCenter(new Vector3());
  const contactSize = support.getSize(new Vector3()), contactCenter = support.getCenter(new Vector3());
  // Leave the 14cm safety band and a little clear space around the body.
  const pad = platform === "garage" ? DEFAULT_PREVIEW_PLATFORM : platform;
  const length = Math.max(0.1, pad[0] - 0.4), width = Math.max(0.1, pad[1] - 0.4);
  const reference = marine
    ? Math.min(1, width / Math.max(.1, contactSize.x), length / Math.max(.1, contactSize.z), 2.8 / Math.max(.1, contactSize.y))
    : Math.min(2, width / PREVIEW_LINEUP_REFERENCE.width, length / PREVIEW_LINEUP_REFERENCE.length);
  // Fit the actual rotating footprint, including Sierra mirrors and long tails.
  const radius = Math.hypot(Math.max(center.x-bounds.min.x,bounds.max.x-center.x),
    Math.max(center.z-bounds.min.z,bounds.max.z-center.z));
  const scale = platform === "garage" ? trialDisplayScale(2 * radius, bounds.max.y - support.min.y)
    : Math.min(reference, bayFrame.radius / Math.max(.01,radius),
    2*bayFrame.halfHeight / Math.max(.01,bounds.max.y-support.min.y));
  return {
    scale,
    position: [-center.x * scale, -support.min.y * scale, -center.z * scale] as [number, number, number],
    footprint: [Math.max(0.5, contactSize.x) * scale, Math.max(0.5, contactSize.z) * scale] as [number, number],
    shadowOffset: [(contactCenter.x - center.x) * scale, (contactCenter.z - center.z) * scale] as [number, number],
  };
}

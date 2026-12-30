import { GARAGE_PARKING } from "./garageServiceLayout.ts";
import type { PerspectiveCamera } from "three";

/** Carry the displayed lens through the two camera controllers, including a manually zoomed exit. */
export function copyGarageView(source: PerspectiveCamera, destination: PerspectiveCamera) {
  destination.position.copy(source.position);
  destination.quaternion.copy(source.quaternion);
  destination.fov = source.getEffectiveFOV();
  destination.zoom = 1;
  destination.aspect = source.aspect;
  destination.view = source.view ? { ...source.view } : null;
  destination.updateProjectionMatrix();
  destination.updateMatrixWorld();
}

export type ShowroomBounds = { radius: number; halfHeight: number; centerY: number };

// The camera belongs to the bay. Use the same fit during loading, in the
// reduced preview and after the selected vehicle has finished decoding.
export const bayFrame: ShowroomBounds = {radius:3.45, halfHeight:1.38, centerY:1.38};
// The exterior camera can orbit beyond the doors or a rack. Cut away the
// foreground outside the pad without clipping the rotating vehicle.
export function inspectionNear(near: number, eyeDistance: number) {
  return Math.max(near, eyeDistance - 4.6);
}

export function trialDisplayScale(diameter:number,height:number){
  // Keep real-world scale for road vehicles that fit. Oversized holograms
  // must clear the same furnished disk through a complete rotation.
  return Math.min(1, 2*GARAGE_PARKING.radius/diameter, 2*bayFrame.halfHeight/height);
}

// One low three-quarter shot independent of model, name, loading state and LOD.
export const vehicleEye = [5.3, 2.02, 6.8] as const;
export const vehicleAimHeight = 1.22;
// Keep the normal exterior orbit below the roof lights, even on a long drag.
export const vehicleEyeCeiling = 4.25;

type Opening = { left: number; top: number; width: number; height: number };
type VehicleView = "customizer" | "catalog" | "inspect" | "studio" | "hidden";

/** Match the 28vw side catalog, the portrait rail or the actual editor opening.
 * The editor's zoom rail and bottom camera controls overlap its measured box. */
export function vehicleOpening(width: number, height: number, view: VehicleView,
  catalogLeft: boolean, editor: Opening | null) {
  if (view === "hidden") return { left: 0, top: 0, width, height };
  // A panel can still be measuring or sliding offscreen during a tab switch.
  // Never fit the entire platform into a collapsed or stale rectangle.
  if (view === "studio" && editor && editor.left >= -1 && editor.top >= -1 &&
      editor.left + editor.width <= width + 1 && editor.top + editor.height <= height + 1 &&
      editor.width - 44 >= width * .18 && editor.height - 50 >= height * .18) {
    return { left: editor.left, top: editor.top, width: editor.width - 44, height: editor.height - 50 };
  }
  const portrait = width <= height;
  const compact = height < 460;
  if (view === "inspect") {
    const w = width * (portrait ? .98 : .94);
    const h = height * (compact ? .76 : .87);
    return { left: (width - w) / 2, top: height * (portrait ? .49 : .46) - h / 2, width: w, height: h };
  }
  // Keep the car above the bottom controls and the 42% / 46% portrait tray.
  if (portrait) {
    return { left: width * .01, top: height * .105, width: width * .98, height: height * .38 };
  }
  const h = height * (compact ? .71 : .80);
  const top = height * .44 - h / 2;
  if (view === "customizer") {
    const rail = Math.min(440, Math.max(228, width * .28));
    const inset = Math.min(18, Math.max(6, height * .015));
    return { left: inset, top, width: Math.max(1, width - rail - 3 * inset), height: h };
  }
  const narrow = width / height < 1.52;
  const w = width * (narrow ? .71 : .667);
  const shift = narrow ? .15 : .16;
  const x = width * (.5 + (catalogLeft ? shift : -shift));
  return { left: x - w / 2, top, width: w, height: h };
}

/** Fit the bay's turning cylinder at the chosen viewing angle.
 * The horizontal extreme is the tangent to a circular end. Vertical extremes
 * are at the four corners of the cylinder's section through the eye. */
export function showroomZoom(bounds: ShowroomBounds, distance: number, elevation: number, fov: number,
  frameHeight: number, availableWidth: number, availableHeight: number, aimOffset = 0) {
  const rise = Math.sin(elevation), run = Math.cos(elevation);
  const radius = bounds.radius;
  const low = -bounds.halfHeight - aimOffset;
  const high = bounds.halfHeight - aimOffset;
  const depth = distance - Math.max(low * rise, high * rise);
  const horizontal = Math.sqrt(Math.max(.01, depth ** 2 - (radius * run) ** 2)) / radius;
  const project = (y: number, z: number) =>
    Math.abs(y * run - z * rise) / Math.max(.1, distance - y * rise - z * run);
  const vertical = Math.max(project(low, radius), project(low, -radius), project(high, radius), project(high, -radius));
  return .97 * Math.tan(fov * Math.PI / 360) / frameHeight *
    Math.min(availableWidth * horizontal, availableHeight / vertical);
}

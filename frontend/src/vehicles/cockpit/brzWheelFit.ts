import type { Vector3 } from "three";
import { GARAGE_STATIONS } from "../../game/preview/garageStations.ts";

// The authored 301 mm wheel cannot frame the cluster at any height. At 361 mm
// diameter, 30 mm closer to the driver, the hub and rim clear opposite edges
// of the complete gauge face. Zero lift always restores the exterior model.
export function brzWheelScale(lift: number) { return lift > 0 ? 1.2 : 1; }
export function applyBrzWheelCenter(center: Vector3, lift: number) {
  const station = GARAGE_STATIONS.brz;
  if (station.kind === "wheel") {
    center.fromArray(station.rim);
    if (lift > 0) { center.y += lift; center.z -= .03; }
  }
  return center;
}

/** Interpolate the clear interval from the measured Vesper and Rook eyes.
 * Height trim is a relative adjustment in millimeters, per saved driver view. */
export function brzWheelLift(eyeY = 1.029, trim = 0) {
  const eye = Number.isFinite(eyeY) ? eyeY : 1.029;
  const base = Math.max(.045, Math.min(.08, .051 + (eye - .988) * .33));
  return base + (Number.isFinite(trim) ? Math.max(-25, Math.min(25, trim)) : 0) / 1000;
}

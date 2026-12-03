import { GARAGE_STATIONS } from "../game/preview/garageStations.ts";

export type CameraPoint = [number, number, number];
const brzNames = new Set(["brz", "subaru-brz", "frs", "fr-s", "scion-frs", "scion-fr-s", "gt86", "toyota-gt86"]);
export function starterDriverModel(vehicle: string | null | undefined): "brz" | "ae86" | undefined {
  const name = vehicle?.trim().toLowerCase().replaceAll("_", "-") ?? "";
  if (name === "ae86" || name === "toyota-ae86") return "ae86";
  return brzNames.has(name) ? "brz" : undefined;
}

/** Defaults are authored in the same full-GLB frame as the seated hero. Saved
 * camera profiles already use rigid-body coordinates and must bypass this. */
export function starterDriverCameraPreset(mode: string, vehicle: string | null | undefined, hasSavedProfile = false,
  viewport?: { aspect: number; fov: number }) {
  const model = starterDriverModel(vehicle);
  if (mode !== "FIRST_PERSON" || hasSavedProfile || !model) return;
  const station = GARAGE_STATIONS[model];
  if (station.kind !== "wheel") return;
  if (model === "brz") {
    // Frame the real wheel on the left and the upper console in the middle.
    // Moving forward clears the roof crossbar; the raised sightline crops the
    // lower climate stack. Narrow screens return toward the driver's seat so
    // the steering rim remains reachable rather than falling off the left.
    const aspect = viewport && Number.isFinite(viewport.aspect) && viewport.aspect > 0 ? viewport.aspect : 16 / 9;
    const fov = viewport && Number.isFinite(viewport.fov) ? Math.max(55, Math.min(110, viewport.fov)) : 75;
    const framing = Math.min(1, aspect / (16 / 9) * Math.tan(fov * Math.PI / 360) / Math.tan(75 * Math.PI / 360));
    const eyeX = station.seat[0] - .33 * framing;
    const eyeY = station.roof - .21, eyeZ = station.seat[2] + .07;
    return { offset: [eyeX, eyeY, eyeZ] as CameraPoint,
      targetOffset: [eyeX, eyeY - Math.tan(8 * Math.PI / 180) * (20 - eyeZ), 20] as CameraPoint };
  }
  return {
    offset: [station.seat[0], station.roof - .16, station.seat[2] + .15] as CameraPoint,
    targetOffset: [station.seat[0], station.roof - .20, 20] as CameraPoint,
  };
}

/** Convert both points before the shared follower applies the displayed body
 * rotation/translation. Callers own the tuples; driving allocates nothing. */
export function translateSourceCamera(position: CameraPoint, target: CameraPoint,
  translation: { x: number; y: number; z: number }, outPosition: CameraPoint, outTarget: CameraPoint) {
  outPosition[0] = position[0] + translation.x;
  outPosition[1] = position[1] + translation.y;
  outPosition[2] = position[2] + translation.z;
  outTarget[0] = target[0] + translation.x;
  outTarget[1] = target[1] + translation.y;
  outTarget[2] = target[2] + translation.z;
}

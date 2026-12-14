import type { LayoutObject, V3 } from "../document/layoutDocument.ts";
import { authoredSurfaceHeight } from "./authoredSurfaceHeight.ts";
import { geographicFrame, type GeographicFrame } from "./geographicFrame.ts";

export type CameraStation = { eye: V3; target: V3 };
export type CompassPosition = { lon: number; lat: number; bearing: number; height: number; pitch: number };
export const compassKeys = ["lon", "lat", "bearing", "height", "pitch"] as const;

export function compassStation(frame: GeographicFrame, objects: LayoutObject[], position: CompassPosition): CameraStation {
  const { lon, lat, height, bearing, pitch } = position;
  if (![lon, lat, height, bearing, pitch].every(Number.isFinite)) throw Error("Enter a number in each camera field.");
  const [west, south, east, north] = frame.bounds;
  if (lon < west || lon > east || lat < south || lat > north)
    throw Error("Choose a position inside the surveyed footprint.");
  if (height < .2 || height > 2000) throw Error("Choose an eye height between 0.2 and 2,000 game metres.");
  if (Math.abs(pitch) > 89) throw Error("Choose a tilt between −89° and 89°.");
  const { x, z } = geographicFrame(frame).project(lon, lat);
  const floor = authoredSurfaceHeight(objects, x, z);
  if (floor === undefined) throw Error("No terrain, pavement or water surface was found at this position.");
  const angle = (bearing % 360) * Math.PI / 180;
  const y = floor + height;
  return { eye: [x, y, z], target: [x + Math.sin(angle) * 100, y + Math.tan(pitch * Math.PI / 180) * 100, z - Math.cos(angle) * 100] };
}

export function describeStation(frame: GeographicFrame, objects: LayoutObject[], { eye, target }: CameraStation): CompassPosition {
  const [x, y, z] = eye;
  const { longitude: lon, latitude: lat } = geographicFrame(frame).unproject(x, z);
  const dx = target[0] - x, dz = target[2] - z;
  const floor = authoredSurfaceHeight(objects, x, z);
  return { lon, lat, height: floor === undefined ? NaN : y - floor,
    bearing: (Math.atan2(dx, -dz) * 180 / Math.PI + 360) % 360,
    pitch: Math.atan2(target[1] - y, Math.hypot(dx, dz)) * 180 / Math.PI };
}

export function readCompass(params: URLSearchParams): CompassPosition | undefined {
  if (!compassKeys.some(key => params.has(key))) return;
  function value(key: string) {
    const text = params.get(key)?.trim();
    if (key === "pitch" && text === undefined) return 0;
    if (!text || !Number.isFinite(Number(text))) throw Error("A camera link needs longitude, latitude, bearing and eye height.");
    return Number(text);
  }
  return { lon: value("lon"), lat: value("lat"), bearing: value("bearing"), height: value("height"), pitch: value("pitch") };
}

import { create } from "zustand";
export const MAP_UPDATE_HZ = 10;
type MapPose = { y: number | null; x: number | null; z: number | null; yaw: number | null };
export const useMapTelemetryStore = create<MapPose>(() => ({
  y: null,
  x: null,
  z: null,
  yaw: null,
}));
let lastSample = -Infinity;
/** Shares the existing HUD sampler: no second timer and no raw network subscriber. */
export function sampleMapTelemetry(
  data: {
    positionX: number | null;
    positionZ: number | null;
    yawDeg: number | null;
  },
  now: number,
  height?: number,
) {
  if (now >= lastSample && now - lastSample < 1000 / MAP_UPDATE_HZ) return;
  lastSample = now;
  const previous = useMapTelemetryStore.getState();
  const y = data.positionX !== null && height !== undefined && Number.isFinite(height) ? Math.round(height * 4) / 4 : null;
  if (
    previous.y !== y ||
    previous.x !== data.positionX ||
    previous.z !== data.positionZ ||
    previous.yaw !== data.yawDeg
  )
    useMapTelemetryStore.setState({
      y, x: data.positionX,
      z: data.positionZ,
      yaw: data.yawDeg,
    });
}

export const VEHICLE_AUDIO_INTERVAL_MS = 50;
export const VEHICLE_AUDIO_STALE_MS = 400;
export const freshVehicleAudioReceipt = (connected: boolean, received: number | undefined, now: number) =>
  connected && typeof received === "number" && Number.isFinite(received) && Number.isFinite(now) &&
  now >= received && now - received <= VEHICLE_AUDIO_STALE_MS;

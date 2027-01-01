// Match the server's inclusive drift window while driving. At walking
// speed, reserve a short release/drag window before winding up the cable.
export const MOVING_TAP_MS = 200;
export const PARKING_TAP_MS = 180;
export const PARKING_PULL_MS = 600;
export function parkingPressureAfterHold(start: number, elapsedMs: number) {
  const initial = Number.isFinite(start) ? Math.max(0, Math.min(1, start)) : 0;
  const elapsed = Number.isFinite(elapsedMs) ? Math.max(0, elapsedMs) : 0;
  return Math.min(1, initial + elapsed / PARKING_PULL_MS);
}

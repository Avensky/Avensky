/** Active physical mounts in server order. The front pair comes first. */
export type TireCondition = readonly (readonly [temperatureC: number, treadLeftPct: number])[];

export function isTireCondition(value: unknown): value is TireCondition {
  if (!Array.isArray(value) || value.length < 4 || value.length > 10 || value.length % 2) return false;
  for (const pair of value) {
    if (!Array.isArray(pair) || pair.length !== 2) return false;
    const [temp, tread] = pair;
    if (!Number.isInteger(temp) || temp < -30 || temp > 155 ||
        !Number.isInteger(tread) || tread < 0 || tread > 100) return false;
  }
  return true;
}

// Parked trailer wheels stay in the render snapshot. Only the four tractor
// mounts are in service while the deck is disconnected.
export function mountedTireCount(wheels: unknown, parkedSemi: unknown) {
  if (!Array.isArray(wheels)) return 0;
  return parkedSemi != null && wheels.length >= 4 ? 4 : wheels.length;
}

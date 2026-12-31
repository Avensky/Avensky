// Each pair is [end of travel, travel per second]. Both profiles reach
// full travel at 240 ms. The road profile spends its first 80 ms on fine
// adjustments, then catches up for a sustained turn and eases into lock.
const STANDARD = [[0.30, 3], [1, 5]] as const;
export const FINE_TRAVEL = 0.08;
const ROAD = [[FINE_TRAVEL, 1], [0.72, 8], [1, 3.5]] as const;
const UNWIND_RATE = 12;

export function advanceSteering(
  current: number, target: number, seconds: number, profile: "standard" | "road" = "standard",
) {
  // Never prolong a released or cancelled input. The road rack self-centers.
  if (!target || !Number.isFinite(target)) return 0;
  const sign = Math.sign(target);
  const limit = Math.min(1, Math.abs(target));
  // Ignore time lost to suspension or a blocked socket.
  let dt = Number.isFinite(seconds) ? Math.min(1 / 30, Math.max(0, seconds)) : 0;
  let travel = current * sign;
  if (travel < 0) {
    const unwind = -travel / UNWIND_RATE;
    if (dt < unwind) return sign * (travel + UNWIND_RATE * dt);
    dt -= unwind;
    travel = 0;
  }
  // Split the interval at every boundary so frame rate cannot skip a stage.
  for (const [end, rate] of profile === "road" ? ROAD : STANDARD) {
    if (travel >= end) continue;
    const elapsed = Math.min(dt, (end - travel) / rate);
    travel += elapsed * rate;
    dt -= elapsed;
    if (dt <= 0 || travel >= limit) break;
  }
  return sign * Math.min(limit, travel);
}

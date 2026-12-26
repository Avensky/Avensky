// Limit the requested steering travel, upstream of the physical steering rack.
// A short full press requests 15% after 50 ms. Holding reaches full lock at
// 240 ms. Split the time at each boundary so a slower frame cannot skip it.
const FINE_RANGE = 0.30;
const FINE_RATE = 3;
const TURN_RATE = 5;
const UNWIND_RATE = 12;

export function advanceSteering(current: number, target: number, seconds: number) {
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
  // Follow small analog adjustments and reductions without overshooting the
  // driver's requested angle. Only large increases need a sustained hold.
  const fineTime = Math.min(dt, Math.max(0, FINE_RANGE - travel) / FINE_RATE);
  return sign * Math.min(limit, travel + fineTime * FINE_RATE + (dt - fineTime) * TURN_RATE);
}

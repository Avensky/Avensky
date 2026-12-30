import trace from "../worldBuilder/generation/regionalTransit.json" with { type: "json" };
import type { PhysicsSnapshot } from "../store/session/networkStore";

// Inverse of regionalRelief's coastal frame in native metres. Only the
// straight section of shape 510_0_352 is over contiguous surveyed sectors.
// These two short-turn platforms and the viaduct are game designs.
function coastalPoint([lon, lat]: number[]) {
  const s = (32.716 - lat) * 110855;
  const e = (lon + 117.163) * (93714 + .0094 * s) - .00154 * s;
  return { x: e + .25, z: s + .00154 * e - 5e-8 * e * e + .25 };
}
const a = coastalPoint(trace.points[0]), b = coastalPoint(trace.points[3]);
export const railYaw = Math.atan2(b.x - a.x, b.z - a.z);
const dx = Math.sin(railYaw), dz = Math.cos(railYaw);
export const lineLength = 500;
export const platformNames = ["Barrio Logan", "Harbor North"];
export function railPoint(distance: number, side = 0) {
  return { x: a.x + dx * (215 + distance) + dz * side, z: a.z + dz * (215 + distance) - dx * side };
}

// Match server/logan_trolley.rs. Integrate a trapezoidal speed profile so
// the shared car reaches both platforms at zero speed, including on rejoin.
export function trolleyAt(trip: PhysicsSnapshot["logan_trolley"], seconds: number) {
  const t = trip ? Math.max(0, seconds - trip.start) : 0;
  const elapsed = Math.min(50, t), left = 50 - elapsed;
  const speed = 1.25 * Math.min(10, elapsed, left);
  const along = elapsed < 10 ? .625 * elapsed ** 2 :
    elapsed <= 40 ? 12.5 * (elapsed - 5) : lineLength - .625 * left ** 2;
  const outbound = trip?.outbound ?? true;
  const distance = outbound ? along : lineLength - along;
  const moving = !!trip && t < 50;
  const wait = trip ? Math.ceil(Math.max(0, 58 - t)) : 0;
  const target = !trip || !outbound ? 0 : 1;
  return { distance, speed, moving, wait, outbound, target, eta: moving ? Math.ceil(left) : 0 };
}

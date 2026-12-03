import { weatherAt } from "./weather.ts";

// The simulation clock chooses the same world-space storm cells for every
// observer. Only the nearest eligible flash is presented in each time window.
export const strikeWindow = 15;
const cell = 1000;
const range = 1720;
function unit(seed: number) {
  let n = Math.imul(seed ^ (seed >>> 16), 0x7feb352d);
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

export function strikeSecond(slot: number) {
  return slot * strikeWindow + 1 + 5 * unit(slot + 719);
}

export type Strike = { x: number; z: number; time: number; distance: number; seed: number };

export function nearestStrike(slot: number, x: number, z: number): Strike | null {
  const time = strikeSecond(slot);
  let best: Strike | null = null;
  for (let ix = Math.floor(x / cell) - 2; ix <= Math.floor(x / cell) + 2; ix++) {
    for (let iz = Math.floor(z / cell) - 2; iz <= Math.floor(z / cell) + 2; iz++) {
      const key = Math.imul(ix, 73856093) ^ Math.imul(iz, 19349663) ^ Math.imul(slot, 83492791);
      const sx = (ix + .12 + .76 * unit(key)) * cell;
      const sz = (iz + .12 + .76 * unit(key + 1)) * cell;
      const distance = Math.hypot(sx - x, sz - z);
      if (distance < 320 || distance >= (best?.distance ?? range)) continue;
      if (weatherAt(time, sx, sz).storm < .6) continue;
      best = { x: sx, z: sz, time, distance, seed: unit(key + 2) };
    }
  }
  return best;
}

export function flashLevel(age: number) {
  if (age <= 0 || age >= .7) return 0;
  // One soft attack and a long decay. No repeated return strokes.
  return age < .09 ? age / .09 : ((.7 - age) / .61) ** 2;
}

export function thunderArrival(strike: Strike) {
  return strike.time + strike.distance / 343;
}

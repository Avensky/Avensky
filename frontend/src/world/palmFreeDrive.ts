// Public game fit for County of San Diego ROADS_ALL 131524 → 28987R.
// z, original x, dx/dz, nominal grade height, west and east widening (m).
// Keep the geometry transform in sync with regional_mixed_room/palm.rs.
import profile from "../../../avenlab-server/src/world/palm.json" with { type: "json" };

type Point = [number, number, number];
export type PalmLane = "inside" | "outside";

function section(z: number) {
  const i = profile.findIndex(row => row[0] >= z);
  const a = profile[Math.max(0, i - 1)], b = profile[Math.max(1, i)];
  const length = b[0] - a[0], t = (z - a[0]) / length;
  const mix = (j: number) => a[j] + (b[j] - a[j]) * t;
  const x = a[1] + (b[1] - a[1]) * t*t*(3-2*t)
    + length*t*(1-t)*((1-t)*a[2] - t*b[2]);
  return { x, y: mix(3), west: mix(4), east: mix(5) };
}

// Widen the same indexed surface, including the adjoining bank. At the
// split all extra width comes from the west so the I-5 edge stays put.
export function palmX(x: number, z: number) {
  if (x < 6909 || x > 7039 || z < 14120 || z > 14660) return x;
  const s = section(z), d = x - s.x;
  if (Math.abs(d) >= 18) return x;
  const gain = Math.max(-1, Math.min(1, d / 2.5));
  const dx = .5 * (s.east - s.west + (s.east + s.west)*gain) * Math.min(1, (18 - Math.abs(d))/13);
  return Math.fround(z >= 14640 && dx > 0 ? x + dx * Math.min(1, Math.max(0, (6935.5-x)/3)) : x + dx);
}

function axis(z: number) {
  const s = section(z);
  return s.x + (s.east - s.west)/2;
}

export function rampStripe(z: number, offset: number): Point {
  const dz = .25;
  const slope = (axis(z + dz) - axis(Math.max(14090, z - dz))) / (z === 14090 ? dz : 2*dz);
  return [axis(z) + offset * Math.hypot(1, slope), section(z).y, z];
}

export const palmTurn = { x: 6919.3, z: 14646.5, radius: 9.9 };
export function palmHeight(x: number) {
  return 11 - Math.max(0, 6890-x)*.016 - Math.max(0, 6850-x)*.014;
}

function palmPath(offset: number) {
  const path: Point[] = [];
  for (let z = 14090; z < 14646.5; z += .5) path.push(rampStripe(z, offset));
  // Both concentric turns share the same centre. The inside lane stays
  // on the north side of Palm, the outside lane lands alongside it.
  const r = palmTurn.radius + offset, steps = Math.ceil(Math.PI*r);
  for (let i = 0; i <= steps; i++) {
    const theta = Math.PI*.5*i/steps;
    path.push([palmTurn.x + r*Math.cos(theta), 10.8 + .2*Math.sin(theta), palmTurn.z + r*Math.sin(theta)]);
  }
  const count = Math.ceil(2*(palmTurn.x-6760));
  for (let i=1; i<=count; i++) {
    const x = palmTurn.x - (palmTurn.x-6760)*i/count;
    path.push([x, palmHeight(x), palmTurn.z + r]);
  }
  return path;
}

export function palmLane(lane: PalmLane): Point[] {
  return palmPath(lane === "inside" ? -1.825 : 1.825);
}

export type CurbMode = "none" | "parallel" | "diagonal";
export type PlanPoint = [number, number];
export type CurbBay = {
  x: number;
  z: number;
  /** World Builder yaw in degrees. The nose points along local +Z. */
  yaw: number;
  width: number;
  length: number;
  /** Rear right, rear left, front left, front right. */
  corners: PlanPoint[];
};

// Metres. The strip includes clearance on both the travel and sidewalk edges.
const parallel = { width: 2.5, length: 6.5, depth: 2.8, pitch: 6.5 };
const diagonal = { width: 2.8, length: 5.5, depth: 6.2, pitch: 4 };

export function parkingDepth(mode: CurbMode) {
  switch (mode) {
    case "none": return 0;
    case "parallel": return parallel.depth;
    case "diagonal": return diagonal.depth;
    default: throw Error("Unknown curb parking mode");
  }
}

/**
 * Street along Z. Edge is the positive distance to the outside travel stripe.
 * Start and end already exclude the corner approaches. Reserve whole Z intervals
 * for driveways, crossings and fixtures, including their desired clearances.
 */
export function curbParking(mode: CurbMode, side: -1 | 1, edge: number, start: number, end: number,
    exclusions: readonly (readonly [number, number])[] = []): CurbBay[] {
  const depth = parkingDepth(mode);
  // Match the authored layout coordinate range and bound work on invalid input.
  if ((side !== -1 && side !== 1) || !(edge > 0) || edge + depth > 100000 || start > end ||
      ![edge, start, end].every(n => Number.isFinite(n) && Math.abs(n) <= 100000))
    throw Error("Invalid curb parking bounds");
  for (const gap of exclusions) {
    if (!Array.isArray(gap) || gap.length !== 2 || !Number.isFinite(gap[0]) ||
        !Number.isFinite(gap[1]) || gap[0] > gap[1]) throw Error("Invalid curb exclusion");
  }
  if (mode === "none") return [];

  const angled = mode === "diagonal";
  const { width, length, pitch } = angled ? diagonal : parallel;
  // The negative-X curb serves +Z traffic. Rotate the entire stall 180° across
  // the street so a diagonal entry always leads forward toward its own curb.
  const yaw = (side === -1 ? 0 : 180) - (angled ? 45 : 0);
  const x = side * (edge + depth / 2);
  const cos = -side * (angled ? Math.SQRT1_2 : 1);
  const sin = angled ? side * Math.SQRT1_2 : 0;
  const span = Math.abs(cos) * length + Math.abs(sin) * width;
  const bays: CurbBay[] = [];
  function fill(a: number, b: number) {
    // The first bay needs its full projected span. Subsequent diagonal bays
    // interleave along Z while remaining separated across their local width.
    const count = 1 + Math.floor((b - a - span + 1e-10) / pitch);
    for (let i = 0; i < count; i++) {
      const z = (a + b) / 2 + (i - (count - 1) / 2) * pitch;
      const corner = (u: number, v: number): PlanPoint => [x + cos * u + sin * v, z - sin * u + cos * v];
      const w = width / 2, l = length / 2;
      bays.push({ x, z, yaw, width, length,
        corners: [corner(-w, -l), corner(w, -l), corner(w, l), corner(-w, l)] });
    }
  }
  let cursor = start;
  for (const [a, b] of [...exclusions].sort((a, b) => a[0] - b[0])) {
    if (a >= end) break;
    if (a > cursor) fill(cursor, a);
    cursor = Math.max(cursor, b);
  }
  if (cursor < end) fill(cursor, end);
  return bays;
}

import type { V3 } from "../../document/layoutDocument.ts";
import { distance } from "../linkCurves.ts";

export type Control = { design: V3; bankDeg: number };

// Each neighbouring tangent can donate at most half its length.
export function curveReach(halfCurveM: number, incomingM: number, outgoingM: number) {
  return Math.min(halfCurveM, incomingM / 2, outgoingM / 2);
}

// Replace each interior grade break with a symmetric parabola. Use plan
// station, preserving X/Z corners. Adjacent curves may touch but never overlap.
// Bank keys are signed, positive raising the (-dz, dx) side of the path.
export function easeProfile(keys: readonly Control[], halfCurveM: number, maxRollDegPerM: number) {
  if (keys.length < 2 || ![halfCurveM, maxRollDegPerM].every(v => Number.isFinite(v) && v > 0))
    throw Error("Invalid curve controls");
  const runs: number[] = [], slopes: number[] = [], radii = keys.map(() => 0);
  for (const [i, { design, bankDeg }] of keys.entries()) {
    if (design.length !== 3 || !design.every(v => Number.isFinite(v) && Math.abs(v) < 1e6) ||
        !Number.isFinite(bankDeg) || Math.abs(bankDeg) > 6) throw Error("Invalid position or bank");
    if (!i) continue;
    const a = keys[i - 1], d = distance(a.design, design);
    const slope = (design[1] - a.design[1]) / d;
    if (d < .01 || Math.abs(slope) > .16 + 1e-9) throw Error("Collapsed or steep interval");
    if (Math.abs(bankDeg - a.bankDeg) > maxRollDegPerM * d + 1e-9) throw Error("Abrupt bank");
    runs.push(d);
    slopes.push(slope);
    if (i > 1) radii[i - 1] = curveReach(halfCurveM, runs[i - 2], d);
  }

  const path: V3[] = [], banks: number[] = [];
  let lengthM = 0;
  for (const [i, d] of runs.entries()) {
    const a = keys[i], b = keys[i + 1], left = radii[i], right = radii[i + 1];
    // Include tangent points and sample curved parts at <= 0.5 m.
    const stations = new Set([0]);
    for (const [side, r] of [left, right].entries()) {
      const n = Math.ceil(r / .5);
      for (let j = 1; j <= n; j++) {
        stations.add(side === 0 ? r * j / n : d - r * j / n);
      }
    }
    let last = -Infinity;
    for (const s of [...stations].sort((x,y) => x-y)) {
      if (s - last < .001 || d - s < .001) continue;
      last = s;
      const t = s / d, mix = (u: number, v: number) => u + (v-u)*t;
      let y = mix(a.design[1], b.design[1]);
      if (s < left) y += (slopes[i] - slopes[i-1]) * (left-s)**2 / (4*left);
      if (d-s < right) y += (slopes[i+1] - slopes[i]) * (right-d+s)**2 / (4*right);
      path.push([mix(a.design[0], b.design[0]), y, mix(a.design[2], b.design[2])]);
      banks.push(mix(a.bankDeg, b.bankDeg));
    }
    lengthM += d;
  }
  const end = keys.at(-1)!;
  path.push([...end.design]);
  banks.push(end.bankDeg);
  const descent = (path[0][1] - end.design[1]) / lengthM;
  return { path, banks, lengthM, descent, inDescentBand: descent >= .05 && descent <= .10 };
}

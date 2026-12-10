import type { LayoutObject, V3 } from "../../document/layoutDocument.ts";
import { landSurvey } from "../landSurvey.ts";
import { distance } from "../linkCurves.ts";

// All heights in projected game metres. An edited collision grid may itself
// include design work, so it cannot establish a measured elevation.
export type Ground =
  | { kind: "measured"; y: number; source: string; datum: string }
  | { kind: "terrain"; y: number }
  | { kind: "unsurveyed" };
export type Candidate = { design: V3; ground: Ground };

export function terrainReader(objects: LayoutObject[]) {
  const survey = landSurvey(objects);
  return (x: number, z: number): Ground => {
    const y = survey(x, z);
    return y === undefined ? { kind: "unsurveyed" } : { kind: "terrain", y };
  };
}

export function groundHeight(g: Ground) {
  if (g.kind === "unsurveyed") return null;
  if ((g.kind !== "terrain" && g.kind !== "measured") || !Number.isFinite(g.y) ||
      (g.kind === "measured" && (!g.source.trim() || !g.datum.trim())))
    throw Error("Invalid ground evidence");
  return g.y;
}

// One ordered row of alternatives per cross-section. Minimize integrated
// absolute vertical correction, breaking ties by shorter length then input
// order. A missing section breaks the route, even if its design Y is known.
export function contourPath(rows: readonly (readonly Candidate[])[], maxGrade = .16) {
  if (rows.length < 2 || rows[0].length !== 1 || rows.at(-1)!.length !== 1 ||
      !Number.isFinite(maxGrade) || maxGrade <= 0 || maxGrade > .16)
    throw Error("Supply fixed endpoints and a positive grade limit up to 16%");
  type Step = { point: Candidate; error: number; cost: number; run: number; prev?: Step };
  let frontier: Step[] = [];
  for (const [i, row] of rows.entries()) {
    const next: Step[] = [];
    for (const point of row) {
      const { design } = point;
      if (design.length !== 3 || !design.every(v => Number.isFinite(v) && Math.abs(v) < 1e6))
        throw Error("Invalid design point");
      const y = groundHeight(point.ground);
      if (y === null) continue;
      const error = Math.abs(design[1] - y);
      let best: Step | undefined;
      if (!i) best = { point, error, cost: 0, run: 0 };
      for (const prev of frontier) {
        const a = prev.point.design, d = distance(a, design);
        if (d < .001 || Math.abs(design[1] - a[1]) > maxGrade * d + 1e-9) continue;
        const cost = prev.cost + d * (prev.error + error) / 2, run = prev.run + d;
        if (!best || cost < best.cost || (cost === best.cost && run < best.run))
          best = { point, error, cost, run, prev };
      }
      if (best) next.push(best);
    }
    if (!next.length) return { blockedRow: i } as const;
    frontier = next;
  }
  const end = frontier[0], samples: Candidate[] = [];
  for (let step: Step | undefined = end; step; step = step.prev) samples.push(step.point);
  return { samples: samples.reverse(), correctionM2: end.cost, lengthM: end.run } as const;
}

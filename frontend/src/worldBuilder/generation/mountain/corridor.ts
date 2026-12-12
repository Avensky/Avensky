import type { LayoutObject, V3 } from "../../document/layoutDocument.ts";
import { terrainPointReview, type GroundConflict } from "./pavementReview.ts";
import { landSurvey } from "../landSurvey.ts";
import { curveReach } from "./profile.ts";
import { distance } from "../linkCurves.ts";

// All heights in projected game metres. An edited collision grid may itself
// include design work, so it cannot establish a measured elevation.
export type Ground =
  | { kind: "measured"; y: number; source: string; datum: string }
  | { kind: "terrain"; y: number }
  | { kind: "unsurveyed"; conflictAt?: GroundConflict };
export type Candidate = { design: V3; ground: Ground };

export function terrainReader(objects: LayoutObject[]) {
  const survey = landSurvey(objects);
  return (x: number, z: number): Ground => {
    const y = survey(x, z);
    return y === undefined ? { kind: "unsurveyed" } : { kind: "terrain", y };
  };
}

// Contours cannot choose a deck by height alone. Preserve terrainReader
// for previews which separately quantify overlapping area on every tile.
export function contourReader(objects: LayoutObject[]) {
  const survey = terrainPointReview(objects);
  const read = (x: number, z: number): Ground => {
    const { upper, conflictAt } = survey(x, z);
    if (conflictAt) return { kind: "unsurveyed", conflictAt };
    return upper ? { kind: "terrain", y: upper.y } : { kind: "unsurveyed" };
  };
  return Object.assign(read, { reviewSpan: survey.reviewSpan });
}

export function groundHeight(g: Ground) {
  if (g.kind === "unsurveyed") return null;
  if ((g.kind !== "terrain" && g.kind !== "measured") || !Number.isFinite(g.y) ||
      (g.kind === "measured" && (!g.source.trim() || !g.datum.trim())))
    throw Error("Invalid ground evidence");
  return g.y;
}

type SpanSurvey = {
  read: ((x:number,z:number)=>Ground) & { reviewSpan?: ReturnType<typeof contourReader>["reviewSpan"] };
  maxStepM: number;
};

// Split at each collision face boundary as well as the requested spacing.
// Merge coincident stations from the two faces sharing an edge.
function sampleFractions(count:number, lengthM:number, stations?:number[]) {
  const samples=Array.from({length:count-1},(_,i)=>(i+1)/count);
  if (stations) {
    for (const t of stations) if (t>0 && t<1) samples.push(t);
    samples.sort((a,b)=>a-b);
  }
  const result:number[]=[];
  for (const t of samples) {
    if (stations && ((t-(result.at(-1)??0))*lengthM<=1e-9 || (1-t)*lengthM<=1e-9)) continue;
    if (result.length>=99_999) throw Error("Too many samples per span");
    result.push(t);
  }
  result.push(1);
  return result;
}

// Absolute change of fractional grade per horizontal metre on the
// symmetric parabola. This limits both crests and sags before sculpting.
export type CurveLimit = { halfCurveM: number; maxGradeChangePerM: number };
type Step = {
  point: Candidate; delta: number; interior: Candidate[]; cost: number; run: number;
  prev?: Step; spanM: number; grade: number;
};

function cheaper(a: Step, b?: Step) {
  return !b || a.cost < b.cost || (a.cost === b.cost && a.run < b.run);
}

// One ordered row of alternatives per cross-section. Minimize integrated
// absolute vertical correction, breaking ties by shorter length then input
// order. A missing section breaks the route, even if its design Y is known.
export function contourPath(rows: readonly (readonly Candidate[])[], maxGrade = .16,
    survey?: SpanSurvey, curve?: CurveLimit) {
  if (curve && ![curve.halfCurveM, curve.maxGradeChangePerM].every(v => Number.isFinite(v) && v > 0))
    throw Error("Invalid vertical curve limit");
  if (survey && (!Number.isFinite(survey.maxStepM) || survey.maxStepM <= 0))
    throw Error("Invalid survey spacing");
  if (rows.length < 2 || rows[0].length !== 1 || rows.at(-1)!.length !== 1 ||
      !Number.isFinite(maxGrade) || maxGrade <= 0 || maxGrade > .16)
    throw Error("Supply fixed endpoints and a positive grade limit up to 16%");
  // Group by current candidate. With a curve limit, keep one best
  // arrival per incoming chord until the outgoing grade is known.
  let frontier: Step[][] = [];
  for (const [i, row] of rows.entries()) {
    const next: Step[][] = [];
    for (const point of row) {
      const { design } = point;
      if (design.length !== 3 || !design.every(v => Number.isFinite(v) && Math.abs(v) < 1e6))
        throw Error("Invalid design point");
      const y = groundHeight(point.ground);
      if (y === null) continue;
      const delta = design[1] - y;
      const arrivals: Step[] = [];
      if (!i) arrivals.push({ point, delta, interior: [], cost: 0, run: 0, spanM: 0, grade: 0 });
      span: for (const group of frontier) {
        const a = group[0].point.design, d = distance(a, design);
        if (d < (curve ? .01 : .001) || Math.abs(design[1] - a[1]) > maxGrade * d + 1e-9) continue;
        const grade = (design[1] - a[1]) / d;
        if (curve && Math.abs(grade) > maxGrade + 1e-9) continue;
        let prev: Step | undefined;
        for (const arrival of group) {
          if (curve && arrival.prev) {
            const reach = curveReach(curve.halfCurveM, arrival.spanM, d);
            if (Math.abs(grade - arrival.grade) / (2 * reach) > curve.maxGradeChangePerM + 1e-12) continue;
          }
          if (cheaper(arrival, prev)) prev = arrival;
        }
        if (!prev) continue;
        const count = survey ? Math.ceil(d / survey.maxStepM) : 1;
        if (count > 100_000) throw Error("Too many samples per span");
        // Cost quadrature can step over a hole or a second surface.
        // Readers backed by collision triangles can check the entire chord.
        const coverage = survey?.read.reviewSpan?.(a,design);
        if (coverage && (coverage.conflict || coverage.unknownM > 1e-9)) continue;
        const interior: Candidate[] = [];
        let cost = prev.cost, last = prev.delta, lastT = 0;
        for (const t of sampleFractions(count,d,coverage?.stations)) {
          let nextDelta = delta;
          if (survey && t < 1) {
            const sample: V3 = [0, 1, 2].map(k => a[k] + t * (design[k] - a[k])) as V3;
            const ground = survey.read(sample[0], sample[2]);
            const height = groundHeight(ground);
            if (height === null) continue span;
            interior.push({ design: sample, ground });
            nextDelta = sample[1] - height;
          }
          // Integrate absolute correction exactly for a linear interval,
          // splitting opposite signs at the point the road meets ground.
          const sum = Math.abs(last) + Math.abs(nextDelta);
          cost += d * (t-lastT) / 2 * (last * nextDelta < 0
            ? (last ** 2 + nextDelta ** 2) / sum : sum);
          last = nextDelta;
          lastT = t;
        }
        const run = prev.run + d;
        const step = { point, delta, interior, cost, run, prev, spanM: d, grade };
        if (curve && i < rows.length - 1) arrivals.push(step);
        else if (cheaper(step, arrivals[0])) arrivals[0] = step;
      }
      if (arrivals.length) next.push(arrivals);
    }
    if (!next.length) return { blockedRow: i } as const;
    frontier = next;
  }
  const end = frontier[0][0], samples: Candidate[] = [];
  const observations: Candidate[] = [];
  for (let step: Step | undefined = end; step; step = step.prev) {
    samples.push(step.point);
    observations.push(step.point);
    for (let i = step.interior.length - 1; i >= 0; i--) observations.push(step.interior[i]);
  }
  return { samples: samples.reverse(), observations: observations.reverse(), correctionM2: end.cost, lengthM: end.run } as const;
}

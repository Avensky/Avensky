import source from "./coronadoStreetGrades.json" with { type: "json" };

type Profile = {
  lengthCm: number;
  spans: number[][][];
  holds: (number | string)[][];
  cohorts: string[];
};
const edges: Readonly<Record<string, Profile>> = source.edges;

/** Measured parts of the original source centerline, in metres of plan length. */
export function roadGradeSpans(tlid: number): readonly (readonly [number, number])[] {
  return (edges[tlid]?.spans ?? []).map(span => [span[0][0] / 100, span[span.length-1][0] / 100] as const);
}

/** Old and new survey cohorts remain distinguishable in the audit and the preview. */
export function roadGradeSources(tlid: number): {fromM:number; toM:number; source:string}[] {
  const edge = edges[tlid];
  if (!edge) return [];
  return edge.spans.map((span, i) => ({
    fromM: span[0][0]/100,
    toM: span[span.length-1][0]/100,
    source: edge.cohorts[i],
  }));
}

/** Include source height knots and the limits of every unresolved interval when tessellating. */
export function roadGradeBreaks(tlid: number): number[] {
  const edge = edges[tlid];
  if (!edge) return [];
  const cuts = new Set([0, edge.lengthCm]);
  for (const span of edge.spans) for (const [cm] of span) cuts.add(cm);
  for (const [first, last] of edge.holds) {
    cuts.add(Number(first));
    cuts.add(Number(last));
  }
  return [...cuts].sort((a,b) => a-b).map(cm => cm / 100);
}

/** Absolute NAVD88 height in metres on eligible ground. Stations follow source digitization. */
export function roadNavd88At(tlid: number, stationM: number): number | undefined {
  const edge = edges[tlid];
  if (!edge || !Number.isFinite(stationM) || stationM < 0) return undefined;
  // Source lengths and controls are serialized to the nearest centimetre. Tolerate
  // the true unrounded final source station but never extend across a held interval.
  if (stationM * 100 > edge.lengthCm + .5000001) return undefined;
  const s = Math.min(stationM * 100, edge.lengthCm);
  for (const span of edge.spans) {
    const last = span.length-1;
    if (s < span[0][0] - 1e-8 || s > span[last][0] + 1e-8) continue;
    let lo = 0, hi = last;
    while (lo+1 < hi) {
      const mid = (lo+hi) >>> 1;
      if (span[mid][0] <= s) lo = mid;
      else hi = mid;
    }
    const [a, ya] = span[lo], [b, yb] = span[hi];
    if (Math.abs(s-a) < 1e-8) return ya/100;
    if (Math.abs(s-b) < 1e-8) return yb/100;
    const t = Math.max(0, Math.min(1, (s-a)/(b-a)));
    return (ya + t*(yb-ya)) / 100;
  }
  return undefined;
}

/** Native Y requires an explicit local surveyed tie specifying NAVD88 at game Y=0. */
export function roadGradeAt(tlid: number, stationM: number, navd88AtGameZeroM: number): number | undefined {
  if (!Number.isFinite(navd88AtGameZeroM)) return undefined;
  const measured = roadNavd88At(tlid, stationM);
  return measured === undefined ? undefined : measured-navd88AtGameZeroM;
}

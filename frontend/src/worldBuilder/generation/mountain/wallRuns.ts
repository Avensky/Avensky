import type { LayoutObject, V3 } from "../../document/layoutDocument.ts";
import { distance } from "../linkCurves.ts";
import type { Ground } from "./corridor.ts";
import type { surveyStrip } from "./stripSurvey.ts";
import { atStation, stationGap, stripOverlap, terrainEdgeReview } from "./pavementReview.ts";

type WallStation = {
  stationM: number;
  shoulderM: number;
  designBench: V3;
  ground: Exclude<Ground, { kind: "unsurveyed" }>;
};

type WallRun = {
  side: -1 | 1;
  work: "cut" | "fill";
  fromM: number;
  toM: number;
  planLengthM: number;
  maxHeightM: number;
  samples: WallStation[];
};

// Include the whole reserved width even where one side blends or lacks
// observations. Project to the horizontal plane for this check only.
function* footprint(sections: ReturnType<typeof surveyStrip>["sections"]) {
  const edge = (row:number, index:number): V3 => {
    const [x,z] = sections[row].shoulders[index].outerXZ;
    return [x,0,z];
  };
  for (let row=0; row+1<sections.length; row++) {
    const a=edge(row,1), b=edge(row,0), c=edge(row+1,1), d=edge(row+1,0);
    yield {row,points:[a,c,b]};
    yield {row,points:[b,c,d]};
  }
}

/** Review the complete strip before tiling. Reserve only the span between
 * consecutive wall decisions. A lone station has no inferred length. */
export function wallRuns({ sections, missing }: ReturnType<typeof surveyStrip>) {
  const runs: WallRun[] = [];
  for (const side of [-1, 1] as const) {
    let run: WallRun | undefined;
    for (const { stationM, shoulders, pavement } of sections) {
      const shoulder = shoulders.find(s => s.side === side);
      const decision = shoulder?.decision;
      const ground = shoulder?.readings.at(-1)?.ground;
      if (decision?.kind !== "wall-review" || !ground || ground.kind === "unsurveyed" ||
          pavement.some(p => p.ground.kind === "unsurveyed")) {
        run = undefined;
        continue;
      }
      const { offsetM, topY, bottomY } = decision.wall;
      const work = decision.side;
      const [x,z] = shoulder.outerXZ;
      const designBench: V3 = [x, work === "cut" ? bottomY : topY, z];
      if (!run || run.work !== work) {
        run = { side, work, fromM: stationM, toM: stationM, planLengthM: 0, maxHeightM: 0, samples: [] };
        runs.push(run);
      }
      const previous = run.samples.at(-1);
      if (previous) run.planLengthM += distance(previous.designBench, designBench);
      run.toM = stationM;
      run.maxHeightM = Math.max(run.maxHeightM, topY-bottomY);
      run.samples.push({ stationM, shoulderM: offsetM, designBench, ground });
    }
  }
  const overlap = stripOverlap(footprint(sections));
  return { kind: overlap ? "overlap-review" : "review-only", overlap, missing, runs } as const;
}

/** Compare each assumed straight bench span with selected collision faces.
 * Keep terrain evidence separate from the original station observations.
 * An uncovered span cannot establish a maximum required height. */
export function reviewWallSpans(report: ReturnType<typeof wallRuns>, ground: LayoutObject[]) {
  const review = terrainEdgeReview(ground);
  return report.runs.flatMap(({ side, work, samples }) => samples.slice(1).map((b,i) => {
    const a = samples[i];
    const { unknownM, gaps, low, high, conflict, conflictAt } = review(a.designBench,b.designBench);
    // Locate survey requests in plan only. No ground Y is known in a gap.
    const [x,,z] = a.designBench, [endX,,endZ] = b.designBench;
    const xz = (t:number) => [x+t*(endX-x),z+t*(endZ-z)] as const;
    const missing = gaps.map(gap=>({
      ...stationGap(gap,a.stationM,b.stationM),fromXZ:xz(gap.lo),toXZ:xz(gap.hi),
    }));
    const opposite = work === "cut" ? low : high;
    const reversed = opposite !== null && (work === "cut" ? opposite.excessM < -1e-5 : opposite.excessM > 1e-5);
    const peak = work === "cut" ? high : low;
    const maxHeightM = report.overlap || unknownM > 1e-9 || conflict || reversed || !peak ? null : Math.abs(peak.excessM);
    return { side, work, fromM:a.stationM, toM:b.stationM, unknownM, missing, low, high, conflict,
      conflictAt:atStation(conflictAt,a.stationM,b.stationM), reversed, maxHeightM };
  }));
}

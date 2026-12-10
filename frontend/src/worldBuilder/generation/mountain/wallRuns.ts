import type { LayoutObject, V3 } from "../../document/layoutDocument.ts";
import { distance } from "../linkCurves.ts";
import type { Ground } from "./corridor.ts";
import type { surveyStrip } from "./stripSurvey.ts";
import { terrainEdgeReview } from "./pavementReview.ts";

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

/** Review the complete strip before tiling. Reserve only the span between
 * consecutive wall decisions. A lone station has no inferred length. */
export function wallRuns({ sections, missing }: ReturnType<typeof surveyStrip>) {
  const runs: WallRun[] = [];
  for (const side of [-1, 1] as const) {
    let run: WallRun | undefined;
    for (const { stationM, center, shoulders, pavement } of sections) {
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
      // Extend the actual miter as in sculptPreview, preserving the full
      // shoulder. The bank rolls off to the bench, not the ground height.
      const edge = side < 0 ? pavement[0] : pavement.at(-1)!;
      const t = offsetM / Math.abs(edge.offsetM);
      const [x,,z] = edge.design;
      const designBench: V3 = [x+(x-center[0])*t, work === "cut" ? bottomY : topY, z+(z-center[2])*t];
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
  return { kind: "review-only", missing, runs } as const;
}

/** Compare each assumed straight bench span with selected collision faces.
 * Keep terrain evidence separate from the original station observations.
 * An uncovered span cannot establish a maximum required height. */
export function reviewWallSpans(report: ReturnType<typeof wallRuns>, ground: LayoutObject[]) {
  const review = terrainEdgeReview(ground);
  return report.runs.flatMap(({ side, work, samples }) => samples.slice(1).map((b,i) => {
    const a = samples[i];
    const { unknownM, low, high, conflict } = review(a.designBench,b.designBench);
    const opposite = work === "cut" ? low : high;
    const reversed = opposite !== null && (work === "cut" ? opposite.excessM < -1e-5 : opposite.excessM > 1e-5);
    const peak = work === "cut" ? high : low;
    const maxHeightM = unknownM > 1e-9 || conflict || reversed || !peak ? null : Math.abs(peak.excessM);
    return { side, work, fromM:a.stationM, toM:b.stationM, unknownM, low, high, conflict, reversed, maxHeightM };
  }));
}

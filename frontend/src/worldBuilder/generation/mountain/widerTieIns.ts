import type { LayoutObject, V3 } from "../../document/layoutDocument.ts";
import { terrainEdgeReview } from "./pavementReview.ts";
import { groundHeight } from "./corridor.ts";
import { shoulderSection } from "./shoulder.ts";
import { surveyStrip } from "./stripSurvey.ts";
import { wallRuns } from "./wallRuns.ts";

// Horizontal station and signed normal offset from the design center.
// Never infer a ground height for the missing observation.
export type TieInLocation = {stationM: number; signedOffsetM: number};

type Widths = { negativeM: number; positiveM: number };

export function foldedShoulder(sections: ReturnType<typeof surveyStrip>["sections"]) {
  for (const [j,row] of sections.entries()) {
    const {center,shoulders}=row;
    const previous=sections[j-1];
    if (previous) {
      // An expanded inside miter can fold back within one span, which
      // the non-adjacent switchback intersection check cannot detect.
      for (const [i,{outerXZ:[x,z]}] of shoulders.entries()) {
        const {center:p, shoulders:prior} = previous;
        const [u,v] = prior[i].outerXZ;
        const side = shoulders[i].side;
        // Both end cross-sections must keep the outer edge advancing.
        const advances = (dx:number,dz:number) => side*((x-u)*dz-(z-v)*dx) > 0;
        if (!advances(u-p[0],v-p[2]) || !advances(x-center[0],z-center[2]))
          return true;
      }
    }
  }
  return false;
}

/** Compare wall reservations with wider, sampled blends at the same stations.
 * Limits are permitted normal widths from each pavement edge. One observation
 * beyond a candidate constrains the outgoing slope, without extending the work.
 * The comparison is for review only, never an instruction to sculpt.
 */
export function studyTieIns(profile: Parameters<typeof surveyStrip>[0],
    survey: Parameters<typeof surveyStrip>[1], available: Widths) {
  const { negativeM, positiveM } = available;
  const { shoulderM, halfWidthM, maxSlope } = survey;
  if (![negativeM,positiveM].every(w => Number.isFinite(w) && w >= shoulderM))
    throw Error("Explicit shoulder limits must cover the original strip");
  const original = surveyStrip(profile,survey);
  const baseline = wallRuns(original);
  const blocked = (reason: string, location?: TieInLocation) =>
    ({original,baseline,reason,location,alternative:null} as const);
  if (original.missing) {
    for (const {stationM,pavement,shoulders} of original.sections) {
      const gap=pavement.find(p=>p.ground.kind==="unsurveyed");
      if (gap) return blocked("unsurveyed",{stationM,signedOffsetM:gap.offsetM});
      for (const {side,readings,beyond} of shoulders) {
        const missing=[...readings,beyond].find(r=>r.ground.kind==="unsurveyed");
        if (missing) return blocked("unsurveyed",{stationM,signedOffsetM:side*(halfWidthM+missing.offsetM)});
      }
    }
    return blocked("unsurveyed");
  }
  if (baseline.overlap) return blocked("overlap-review");
  if (!baseline.runs.length) return blocked("no-wall");
  let budget = 100_000, widened = 0;
  const sections: typeof original.sections = [];
  let firstWall: TieInLocation | undefined;
  for (const row of original.sections) {
    const { center, bankDeg } = row;
    const shoulders: typeof row.shoulders = [];
    for (const shoulder of row.shoulders) {
      const { side, outerXZ, decision } = shoulder;
      const location=(offsetM:number)=>({stationM:row.stationM,signedOffsetM:side*(halfWidthM+offsetM)});
      if (decision.kind !== "wall-review") {
        if (decision.kind !== "blend") return blocked(decision.kind,location(shoulderM));
        shoulders.push(shoulder);
        continue;
      }
      firstWall ??= location(shoulderM);
      const limit = side < 0 ? negativeM : positiveM;
      const step = shoulder.beyond.offsetM - shoulderM;
      const at = (offset: number) => {
        const t = (halfWidthM+offset)/(halfWidthM+shoulderM);
        return [center[0]+t*(outerXZ[0]-center[0]),center[2]+t*(outerXZ[1]-center[2])] as const;
      };
      const read = (offsetM: number) => {
        const ground = survey.read(...at(offsetM));
        if (ground.kind === "measured" && ground.datum !== survey.datum)
          throw Error("Measured elevation requires the design datum");
        return {offsetM,ground};
      };
      // Promote each outgoing observation to an interior sample. Do not
      // step past a hole or drop a previously surveyed ridge at the cap.
      const readings = [...shoulder.readings];
      let next = shoulder.beyond, chosen = shoulder;
      for (let width = shoulderM; width < limit;) {
        if (--budget < 0) throw Error("Tie-in search exceeds survey budget");
        width = Math.min(limit,next.offsetM);
        readings.push(width === next.offsetM ? next : read(width));
        if (width === next.offsetM) next = read(width+step);
        if (groundHeight(readings.at(-1)!.ground) === null) return blocked("unsurveyed",location(width));
        if (groundHeight(next.ground) === null) return blocked("unsurveyed",location(next.offsetM));
        // The slope bound depends only on the edge and outer conditions.
        const check = shoulderSection(center[1],side*halfWidthM,bankDeg,
          [readings[0],readings.at(-1)!],maxSlope,next);
        if (check.kind === "wall-review") continue;
        if (check.kind !== "blend") return blocked(check.kind,location(width));
        const result = shoulderSection(center[1],side*halfWidthM,bankDeg,readings,maxSlope,next);
        chosen = {side,readings,beyond:next,decision:result,outerXZ:at(width)};
        widened++;
        break;
      }
      shoulders.push(chosen);
    }
    sections.push({...row,shoulders});
  }
  if (foldedShoulder(sections)) return blocked("folded-shoulder");
  if (!widened) return blocked("width-limit",firstWall);
  const strip = {sections,missing:0};
  const reservations = wallRuns(strip);
  if (reservations.overlap) return blocked("overlap-review");
  return {original,baseline,reason:null,alternative:{strip,reservations,widened}} as const;
}

/** Check both full outer edges before tiling. A surviving wall, including
 * a single station between blends, needs its own transition design. */
export function reviewWiderEdges(study: ReturnType<typeof studyTieIns>, ground: LayoutObject[]) {
  if (!study.alternative) return {kind:"blocked",reason:study.reason} as const;
  const {sections} = study.alternative.strip;
  const inspect = terrainEdgeReview(ground);
  const issues = [];
  let checked = 0;
  function endpoint({outerXZ:[x,z],decision}: typeof sections[number]["shoulders"][number]): V3 | null {
    return decision.kind === "blend" ? [x,decision.section.at(-1)!.designY,z] : null;
  }
  for (let i=1; i<sections.length; i++) {
    const a=sections[i-1], b=sections[i];
    for (const [index,shoulder] of a.shoulders.entries()) {
      const span = {side:shoulder.side,fromM:a.stationM,toM:b.stationM};
      const start=endpoint(shoulder), end=endpoint(b.shoulders[index]);
      if (!start || !end) {
        issues.push({...span,kind:"wall-review" as const});
        continue;
      }
      checked++;
      const {unknownM,worst,conflict,gaps} = inspect(start,end);
      if (!worst || unknownM>1e-9 || conflict || Math.abs(worst.excessM)>1e-5) {
        // Station follows the centerline. A tapered edge has its own plan length.
        const station=(t:number)=>a.stationM+t*(b.stationM-a.stationM);
        const missing=gaps.map(({lo,hi,lengthM})=>({fromM:station(lo),toM:station(hi),lengthM}));
        issues.push({...span,kind:"tie-in-review" as const,unknownM,worst,conflict,missing});
      }
    }
  }
  return {kind:issues.length ? "review" : "edges-clear",checked,issues} as const;
}

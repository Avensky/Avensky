import { groundHeight } from "./corridor.ts";
import { shoulderSection } from "./shoulder.ts";
import { wallRuns } from "./wallRuns.ts";
import { foldedShoulder, studyTieIns, type TieInLocation } from "./widerTieIns.ts";

type Inputs = Parameters<typeof studyTieIns>;
type Study = ReturnType<typeof studyTieIns>;

/** Limit shoulder width change per metre of station. Propagate each required
 * width in both directions, never narrowing a sampled blend or exceeding
 * the widest successful station on that side. A zero rate gives a constant
 * width control. No wall, survey or collision approval is implied.
 */
export function taperedTieIns(profile: Inputs[0], survey: Inputs[1], available: Inputs[2],
    maxWidthRate: number): Study {
  if (!Number.isFinite(maxWidthRate) || maxWidthRate < 0) throw Error("Invalid taper rate");
  return applyTaper(studyTieIns(profile,survey,available),survey,maxWidthRate);
}

// Keep a common baseline and release each expanded strip after review.
export function* taperSeries(profile: Inputs[0], survey: Inputs[1], available: Inputs[2],
    rates: readonly number[]) {
  if (!rates.length || !Array.from(rates).every(rate=>Number.isFinite(rate) && rate>=0))
    throw Error("Invalid taper rates");
  const study=studyTieIns(profile,survey,available);
  for (const rate of rates) yield {rate,study:applyTaper(study,survey,rate)};
}

function applyTaper(study: Study, survey: Inputs[1], maxWidthRate: number): Study {
  if (!study.alternative) return study;
  const {original,baseline,alternative}=study;
  const blocked=(reason:string,location?:TieInLocation)=>({original,baseline,reason,location,alternative:null} as const);
  const rows=alternative.strip.sections;
  for (const {stationM,shoulders} of rows) for (const {decision,side} of shoulders) {
    if (decision.kind==="wall-review")
      return blocked("wall-review",{stationM,signedOffsetM:side*(survey.halfWidthM+decision.wall.offsetM)});
    if (decision.kind!=="blend") return blocked(decision.kind);
  }
  const widths=rows.map(row=>row.shoulders.map(s=>s.readings.at(-1)!.offsetM));
  for (const direction of [1,-1]) {
    for (let k=1;k<rows.length;k++) {
      const i=direction===1 ? k : rows.length-1-k, j=i-direction;
      const change=maxWidthRate*Math.abs(rows[i].stationM-rows[j].stationM);
      widths[i]=widths[i].map((w,side)=>Math.max(w,widths[j][side]-change));
    }
  }

  const {halfWidthM,shoulderM,maxSlope}=survey;
  const sections: typeof rows=[];
  let budget=100_000, widened=0;
  for (const [i,row] of rows.entries()) {
    const {center,bankDeg}=row;
    const shoulders: typeof row.shoulders=[];
    for (const [j,shoulder] of row.shoulders.entries()) {
      const width=widths[i][j], {side,outerXZ}=shoulder;
      const location=(offsetM:number)=>({stationM:row.stationM,signedOffsetM:side*(halfWidthM+offsetM)});
      const prior=shoulder.readings.at(-1)!.offsetM;
      if (width>shoulderM) widened++;
      if (width===prior) {
        shoulders.push(shoulder);
        continue;
      }
      const step=original.sections[i].shoulders[j].beyond.offsetM-shoulderM;
      const at=(offset:number)=>{
        const scale=(halfWidthM+offset)/(halfWidthM+prior);
        return [center[0]+scale*(outerXZ[0]-center[0]),center[2]+scale*(outerXZ[1]-center[2])] as const;
      };
      const read=(offsetM:number)=>{
        if (--budget<0) throw Error("Taper exceeds survey budget");
        const ground=survey.read(...at(offsetM));
        if (ground.kind==="measured" && ground.datum!==survey.datum)
          throw Error("Measured elevation requires the design datum");
        return {offsetM,ground};
      };
      // Keep every previous sample, including the outgoing observation
      // if it now lies inside the taper. Recheck the new outer slope.
      const readings=[...shoulder.readings];
      let beyond=shoulder.beyond;
      while (beyond.offsetM<=width) {
        readings.push(beyond);
        beyond=read(beyond.offsetM+step);
        if (groundHeight(beyond.ground)===null) return blocked("unsurveyed",location(beyond.offsetM));
      }
      if (readings.at(-1)!.offsetM<width) readings.push(read(width));
      const decision=shoulderSection(center[1],side*halfWidthM,bankDeg,readings,maxSlope,beyond);
      if (decision.kind!=="blend") return blocked(decision.kind,location(width));
      shoulders.push({side,readings,beyond,decision,outerXZ:at(width)});
    }
    sections.push({...row,shoulders});
  }
  if (foldedShoulder(sections)) return blocked("folded-shoulder");
  const strip={sections,missing:0};
  const reservations=wallRuns(strip);
  if (reservations.overlap) return blocked("overlap-review");
  return {original,baseline,reason:null,alternative:{strip,reservations,widened}};
}

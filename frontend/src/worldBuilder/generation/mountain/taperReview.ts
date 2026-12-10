import type { LayoutObject } from "../../document/layoutDocument.ts";
import { terrainReader } from "./corridor.ts";
import { widerSculptTiles } from "./sculptPreview.ts";
import { taperSeries } from "./taperedTieIns.ts";

type Inputs = Parameters<typeof taperSeries>;
const metrics = ["cutM3","fillM3","grade","crossfall","gradeChange","crossfallChange"] as const;
type Limits = Record<typeof metrics[number], number>;

/** Compare terrain-only previews in input order. Slopes and their changes
 * are absolute rise/run ratios. Return face witnesses, never editable tiles.
 * A blocked rate has no usable quantity and cannot satisfy the limits. */
export function reviewTapers(profile: Inputs[0], ground: LayoutObject[],
    controls: Omit<Inputs[1],"read"|"datum">, available: Inputs[2],
    rates: readonly number[], limits: Limits, maxRows = 2048) {
  if (!Number.isSafeInteger(maxRows) || maxRows<2) throw Error("Invalid tile row limit");
  for (const key of metrics) {
    if (!Number.isFinite(limits?.[key]) || limits[key]<0) throw Error("Invalid taper limit: "+key);
  }
  const survey={...controls,read:terrainReader(ground)};
  return Array.from(taperSeries(profile,survey,available,rates),({rate,study})=>{
    if (!study.alternative) return {rate,kind:"blocked",reason:study.reason,...(study.location && {location:study.location})} as const;
    const result=widerSculptTiles(study,ground,maxRows);
    if (result.kind==="edge-review" && result.edges.kind==="review")
      return {rate,kind:"blocked",reason:result.kind,issues:result.edges.issues} as const;
    if (result.kind!=="tiles") return {rate,kind:"blocked",reason:result.kind} as const;
    if (!result.earthwork) return {rate,kind:"blocked",reason:"ambiguous-earthwork"} as const;
    const {slopes}=result;
    const values={
      ...result.earthwork,
      grade:Math.max(...slopes.map(s=>s.maxGrade)),
      crossfall:Math.max(...slopes.map(s=>s.maxCrossfall)),
      gradeChange:Math.max(...slopes.map(s=>s.gradeChange?.magnitude ?? NaN)),
      crossfallChange:Math.max(...slopes.map(s=>s.crossfallChange?.magnitude ?? NaN)),
    };
    if (metrics.some(key=>!Number.isFinite(values[key])))
      return {rate,kind:"blocked",reason:"incomplete-metrics"} as const;
    const violations=metrics.filter(key=>values[key]>limits[key]);
    return {rate,kind:violations.length ? "over-limit" : "within-limits",values,violations,slopes} as const;
  });
}

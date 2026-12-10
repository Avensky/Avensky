import type { LayoutObject, V3 } from "../../document/layoutDocument.ts";
import { terrainPatch, validateTerrain } from "../../document/terrainGrid.ts";
import { terrainFaces } from "../landSurvey.ts";
import { terrainReader } from "./corridor.ts";
import { reviewPavement } from "./pavementReview.ts";
import { surveyStrip } from "./stripSurvey.ts";

type Profile = Parameters<typeof surveyStrip>[0];
type Controls = Omit<Parameters<typeof surveyStrip>[1], "read" | "datum">;

// Build one disposable cross-section grid. The two middle columns carry
// the physical pavement diagonal. Never install the comparison ribbon too.
export function sculptPreview(profile: Profile, ground: LayoutObject[], controls: Controls) {
  const {sections,missing} = surveyStrip(profile,{...controls,read:terrainReader(ground)});
  if (missing) return {kind:"unsurveyed", missing} as const;
  const columns = sections[0].shoulders[0].readings.length*2;
  if (columns > 64 || columns*sections.length > 4096)
    throw Error("Split the sculpt preview into smaller terrain grids");
  const rows: V3[][] = [], pavement: V3[][] = [];
  for (const {stationM,center,shoulders,pavement:samples} of sections) {
    const row: V3[] = [];
    // Positive normal first keeps the collision faces upward.
    for (const {side,decision} of [shoulders[1],shoulders[0]]) {
      if (decision.kind !== "blend") return {kind:"revise",stationM,side,decision} as const;
      const edge = side > 0 ? samples.at(-1)!.design : samples[0].design;
      const points = decision.section.map(({offsetM,designY}): V3 => {
        const t = offsetM/controls.halfWidthM;
        return [edge[0]+(edge[0]-center[0])*t, designY, edge[2]+(edge[2]-center[2])*t];
      });
      row.push(...(side > 0 ? points.reverse() : points));
    }
    rows.push(row);
    pavement.push([samples.at(-1)!.design,samples[0].design]);
  }
  const proposed = terrainPatch("a5-sculpt","Mountain preview",rows,"#817c64","terrain-grid","firm");
  const design = terrainPatch("a5-design","Pavement comparison",pavement,"#454545","terrain-grid","firm");
  validateTerrain(proposed.terrain);
  validateTerrain(design.terrain);
  for (const [a,b,c] of terrainFaces([proposed])) {
    if ((b[2]-a[2])*(c[0]-a[0]) <= (b[0]-a[0])*(c[2]-a[2]))
      throw Error("Folded sculpt preview");
  }
  // Survey the whole footprint, including unsampled gaps within a shoulder.
  const {unknownM2} = reviewPavement(proposed,ground);
  if (unknownM2 > 0) return {kind:"coverage-gap",unknownM2} as const;
  const after = reviewPavement(design,[proposed]);
  // Reverse the comparison to find a depression under the design. The
  // outside shoulders intentionally extend beyond this comparison ribbon.
  const depressions = reviewPavement(proposed,[design]).cuts;
  if (after.unknownM2 > 0 || after.cuts.length || depressions.length)
    return {kind:"surface-review",after,depressions} as const;
  const before = reviewPavement(design,ground);
  return {kind:"preview", proposed, before, after} as const;
}

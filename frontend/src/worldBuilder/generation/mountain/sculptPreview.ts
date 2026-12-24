import type { LayoutObject, V3 } from "../../document/layoutDocument.ts";
import { terrainPatch, validateTerrain } from "../../document/terrainGrid.ts";
import { terrainFaces } from "../landSurvey.ts";
import { distance } from "../linkCurves.ts";
import { terrainReader } from "./corridor.ts";
import { reviewPavement, reviewTieIns, sculptOverlap } from "./pavementReview.ts";
import { reviewWiderEdges, type studyTieIns } from "./widerTieIns.ts";
import { shoulderSlopes } from "./faceSlopes.ts";
import { surveyStrip } from "./stripSurvey.ts";

type Profile = Parameters<typeof surveyStrip>[0];
type Controls = Omit<Parameters<typeof surveyStrip>[1], "read" | "datum">;

// Build one disposable cross-section grid. The two middle columns carry
// the physical pavement diagonal. Never install the comparison ribbon too.
function prepare(profile: Profile, ground: LayoutObject[], controls: Controls, limit: number) {
  return prepareStrip(surveyStrip(profile,{...controls,read:terrainReader(ground)}),limit);
}

function prepareStrip({sections,missing}: ReturnType<typeof surveyStrip>, limit: number) {
  if (missing) return {kind:"unsurveyed", missing} as const;
  const counts = [0,1].map(i => sections.reduce((max,row) =>
    Math.max(max,row.shoulders[i].readings.length),0));
  const columns = counts[0]+counts[1];
  if (columns > 64 || columns*sections.length > limit)
    throw Error("Split the sculpt preview into smaller terrain grids");
  const rows: V3[][] = [], pavement: V3[][] = [];
  for (const {stationM,center,shoulders,pavement:samples} of sections) {
    const row: V3[] = [];
    // Positive normal first keeps the collision faces upward.
    for (const {side,decision} of [shoulders[1],shoulders[0]]) {
      if (decision.kind !== "blend") return {kind:"revise",stationM,side,decision} as const;
      const edge = side > 0 ? samples.at(-1)!.design : samples[0].design;
      const points = decision.section.map(({offsetM,designY}): V3 => {
        const t = offsetM/samples.at(-1)!.offsetM;
        return [edge[0]+(edge[0]-center[0])*t, designY, edge[2]+(edge[2]-center[2])*t];
      });
      // Variable shoulders need equal column counts along each side.
      // Split the longest segment on the sampled line, retaining every
      // original vertex and leaving the pavement diagonal untouched.
      while (points.length < counts[side > 0 ? 1 : 0]) {
        let split = 1, longest = 0;
        for (let i=1; i<points.length; i++) {
          const span = distance(points[i],points[i-1]);
          if (span > longest) { longest = span; split = i; }
        }
        const a=points[split-1], b=points[split];
        points.splice(split,0,[(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2]);
      }
      row.push(...(side > 0 ? points.reverse() : points));
    }
    rows.push(row);
    pavement.push([samples.at(-1)!.design,samples[0].design]);
  }
  return {kind:"ready", rows, pavement, columns, pavementColumn:counts[1]-1} as const;
}

function preview(rows: V3[][], pavement: V3[][], ground: LayoutObject[], suffix: string, pavementColumn: number) {
  const proposed = terrainPatch("a5-sculpt"+suffix,"Mountain preview",rows,"#817c64","terrain-grid","firm");
  const design = terrainPatch("a5-design"+suffix,"Pavement comparison",pavement,"#454545","terrain-grid","firm");
  // Round the independent pavement edges in the same horizontal frame
  // as the shoulders. A second bounding box otherwise creates slivers of
  // "uncovered" design on bends. Keep design heights independent.
  for (const axis of [0,2]) {
    design.position[axis] = proposed.position[axis];
    design.size[axis] = proposed.size[axis];
    for (const [i,p] of pavement.flat().entries()) {
      design.terrain!.points[i][axis] =
        Number(((p[axis]-design.position[axis])/design.size[axis]).toFixed(7));
    }
  }
  validateTerrain(proposed.terrain);
  validateTerrain(design.terrain);
  for (const [a,b,c] of terrainFaces([proposed])) {
    if ((b[2]-a[2])*(c[0]-a[0]) <= (b[0]-a[0])*(c[2]-a[2]))
      throw Error("Folded sculpt preview");
  }
  // Survey the whole footprint, including unsampled gaps within a shoulder.
  const {unknownM2,earthwork} = reviewPavement(proposed,ground);
  if (unknownM2 > 0) return {kind:"coverage-gap",unknownM2} as const;
  const issues = reviewTieIns(proposed,ground);
  if (issues.length) return {kind:"tie-in-review",issues} as const;
  const after = reviewPavement(design,[proposed]);
  // Reverse the comparison to find a depression under the design. The
  // outside shoulders intentionally extend beyond this comparison ribbon.
  const depressions = reviewPavement(proposed,[design]).cuts;
  if (after.unknownM2 > 0 || after.cuts.length || depressions.length)
    return {kind:"surface-review",after,depressions} as const;
  const before = reviewPavement(design,ground);
  return {kind:"preview", proposed, pavementColumn, before, after, earthwork} as const;
}

export function sculptPreview(profile: Profile, ground: LayoutObject[], controls: Controls) {
  const data = prepare(profile,ground,controls,4096);
  if (data.kind !== "ready") return data;
  const result = preview(data.rows,data.pavement,ground,"",data.pavementColumn);
  if (result.kind !== "preview") return result;
  const overlap = sculptOverlap([result.proposed]);
  if (overlap) return {kind:"overlap-review",overlap} as const;
  return result;
}

// Read back the actual normalized collision vertices. Each pair of faces
// covers one cell, with the outgoing row at indices 1 and 2 of face two.
function endRow(tile: LayoutObject, last: boolean) {
  const cells = tile.terrain!.columns-1;
  const faces = [...terrainFaces([tile])];
  const start = last ? faces.length-2*cells+1 : 0;
  const row = [faces[start][last ? 1 : 0]];
  for (let i=0; i<cells; i++) row.push(faces[start+2*i][2]);
  return row;
}

/** Survey once so a tile boundary at a bend keeps both adjacent tangents.
 * Return no partial proposal when any tile or shared collision row fails.
 */
export function sculptTiles(profile: Profile, ground: LayoutObject[], controls: Controls, maxRows = 2048) {
  if (!Number.isSafeInteger(maxRows) || maxRows < 2) throw Error("Invalid tile row limit");
  return tileStrip(prepare(profile,ground,controls,Infinity),ground,maxRows);
}

/** Disposable collision preview only. Never bridge a surviving wall or
 * produce partial tiles for a failed comparison. */
export function widerSculptTiles(study: ReturnType<typeof studyTieIns>, ground: LayoutObject[], maxRows = 2048) {
  if (!Number.isSafeInteger(maxRows) || maxRows < 2) throw Error("Invalid tile row limit");
  const edges = reviewWiderEdges(study,ground);
  if (!study.alternative || edges.kind !== "edges-clear") return {kind:"edge-review",edges} as const;
  return tileStrip(prepareStrip(study.alternative.strip,Infinity),ground,maxRows);
}

function tileStrip(data: ReturnType<typeof prepareStrip>, ground: LayoutObject[], maxRows: number) {
  if (data.kind !== "ready") return data;
  const stride = Math.min(maxRows,Math.floor(4096/data.columns))-1;
  const tiles = [];
  const seams = [];
  let previous: V3[] | undefined;
  for (let start=0; start<data.rows.length-1; start+=stride) {
    const end = start+stride+1;
    const tile = preview(data.rows.slice(start,end),data.pavement.slice(start,end),ground,"-"+start,data.pavementColumn);
    if (tile.kind !== "preview") return {...tile,start};
    if (previous) {
      const incoming = endRow(tile.proposed,false);
      const gaps = previous.map(([x,y,z],i) =>
        Math.hypot(x-incoming[i][0], y-incoming[i][1], z-incoming[i][2]));
      const gapM = Math.max(...gaps);
      const seam = {row:start,column:gaps.indexOf(gapM),gapM};
      if (gapM > 1e-5) return {kind:"seam-review",seam} as const;
      seams.push(seam);
    }
    previous = endRow(tile.proposed,true);
    tiles.push(tile);
  }
  const overlap = sculptOverlap(tiles.map(tile => tile.proposed));
  if (overlap) return {kind:"overlap-review",overlap} as const;
  const slopes = shoulderSlopes(tiles.map(tile => tile.proposed),data.pavementColumn);
  const earthwork = {cutM3:0,fillM3:0};
  for (const tile of tiles) {
    if (!tile.earthwork) return {kind:"tiles",tiles,seams,slopes,earthwork:null} as const;
    earthwork.cutM3 += tile.earthwork.cutM3;
    earthwork.fillM3 += tile.earthwork.fillM3;
  }
  return {kind:"tiles",tiles,seams,slopes,earthwork} as const;
}

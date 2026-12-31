import type { LayoutObject } from "../worldBuilder/document/layoutDocument.ts";
import { isGrass } from "../worldBuilder/generation/grass.ts";
import { isWaterRegion } from "../worldBuilder/generation/waterRegions.ts";
import { indexCitySectors, sectorAt } from "./threeCityStreaming.ts";

// Give each footprint one owner, including brushes crossing a sector seam.
// A tile keeps its entire grading and obstacle context even when the district
// renderer has streamed its surrounding buildings and terrain out of view.
export function regionalGrassTiles(objects: LayoutObject[]) {
  const footprints = objects.filter(isGrass);
  if (!footprints.length) return [];
  const context = indexCitySectors(objects.filter(o => o.solid || isWaterRegion(o)));
  const groups = new Map<string, LayoutObject[]>();
  for (const patch of footprints) {
    const key = sectorAt(patch.position[0]) + "," + sectorAt(patch.position[2]);
    const group = groups.get(key);
    if (group) group.push(patch); else groups.set(key, [patch]);
  }
  return [...groups].map(([key, patches]) => {
    const sources = new Set<LayoutObject>(patches);
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
    for (const cell of indexCitySectors(patches).keys()) {
      const [col, row] = cell.split(",").map(Number);
      left = Math.min(left, col); right = Math.max(right, col);
      top = Math.min(top, row); bottom = Math.max(bottom, row);
      // Masks include a quarter-metre clearance. Look one sector beyond the
      // edge so an abutting road or building just over a seam still clears it.
      for (let x=col-1; x<=col+1; x++) for (let z=row-1; z<=row+1; z++) {
        for (const item of context.get(x + "," + z) ?? []) sources.add(item);
      }
    }
    return { key, objects: [...sources], totalPatches: footprints.length, left, right, top, bottom };
  });
}

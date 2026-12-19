import catalog from "./southBayRoadSections.json" with { type: "json" };
import type { LayoutObject } from "../document/layoutDocument.ts";

export type SouthBayPaintSection = {
  roadId: string; kind: string; first: boolean; last: boolean;
  startStation: number; endStation: number; width: number;
  lanes: { forward: number; backward: number };
  sourceSize: [number, number, number]; offsets: number[][]; centers: number[];
};
const sections = catalog.sections as unknown as Record<string, SouthBayPaintSection>;
const retainedApproaches = new Set(["bin-downtown-feeder-1","bin-ib-palm-0"]);
const terminals = new Map(Object.values(sections).filter(s=>s.last).map(s=>[s.roadId,s.endStation]));
export const southBayTerminal=(section:SouthBayPaintSection)=>terminals.get(section.roadId)??section.endStation;

export const southBayAsphaltTerrain = (item: LayoutObject) => (item.id.startsWith("south-bay-") || retainedApproaches.has(item.id)) &&
  item.piece === "terrain-grid" && item.terrain?.columns === 2 &&
  item.terrain.surface === "firm" && Boolean(item.terrain.traffic);

/** The same lightweight derived catalog supplies native navigation and paint.
 * Aprons stay asphalt, with no invented centre lines across a shared mouth. */
export function southBayPaintSection(item: LayoutObject) {
  const section = sections[item.id];
  return southBayAsphaltTerrain(item) && section &&
    item.terrain!.points.length === section.offsets.length * 2 ? section : undefined;
}

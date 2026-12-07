import type { LayoutObject, LayoutPart } from "../document/layoutDocument.ts";

import { viaductRoadForPiece } from "../generation/threeCityViaductIds.ts";

export const districtAsphalt = (item: LayoutObject) =>
  item.piece === "terrain-grid" && item.terrain?.columns === 2 && item.terrain.surface === "firm" &&
  /^drivable-city-[23]-(?:gateway|avenue-\d+|street-\d+)-\d+$/.test(item.id);

export const cityAsphaltTerrain = (item: LayoutObject) => Boolean(item.terrain?.traffic) || districtAsphalt(item) ||
  (item.terrain?.columns===4 && item.terrain.surface==="firm" && Boolean(viaductRoadForPiece(item.id)));

export const downtownPavement = (item: LayoutObject) =>
  item.piece === "road" && /^(?:pavement|city-paving)-\d+$/.test(item.id);

// One packed Downtown object may hold sidewalks, crossing squares and several
// perpendicular road slabs. Always resolve the asphalt in each part's space.
export const downtownAsphalt = (item: LayoutObject, part: LayoutPart) =>
  downtownPavement(item) && part.solid !== false && part.shape === "box" &&
  (part.color ?? item.color) === "#505457";

export function downtownAsphaltSlabs(item: LayoutObject) {
  return item.parts.filter(part => downtownAsphalt(item,part) &&
    Math.min(part.size[0]*item.size[0], part.size[2]*item.size[2]) >= 6);
}

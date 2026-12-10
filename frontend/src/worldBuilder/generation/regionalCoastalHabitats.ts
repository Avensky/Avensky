import type { LayoutObject } from "../document/layoutDocument.ts";

export type CoastalHabitat = "inland" | "grassland" | "marsh" | "dune";

/** Identity selects this pilot's habitat, while roots follow the current
 * transformed terrain. Edited pavement, trails and rock never own foliage. */
export function coastalHabitatForObject(object: LayoutObject): CoastalHabitat | null {
  if (!object.solid || object.piece !== "terrain-grid" || !object.terrain ||
      object.terrain.traffic || object.terrain.trail || object.terrain.surface === "firm") return null;
  if (/^u4-coastal-inland-(?:toe-)?(?:harbor|bluffs|hillside)$/.test(object.id)) return "inland";
  if (/^u4-coastal-land-(?:harbor|bluffs|hillside)$/.test(object.id) ||
      /^u4-coastal-field-(?:harbor|hillside)$/.test(object.id)) return "grassland";
  if (object.id === "u4-coastal-marsh-field") return "marsh";
  if (/^u4-coastal-dune-(?:west|east)$/.test(object.id)) return "dune";
  return null;
}

/** The same midpoint owner rule as the fixed regional manifest. A shared
 * terrain object produces one foliage owner, even when two sectors need it. */
export function coastalHabitatSectorId(object: LayoutObject): string {
  return object.position[0] < -128 ? "u4-coastal-harbor" :
    object.position[0] < 128 ? "u4-coastal-bluffs" : "u4-coastal-hillside";
}

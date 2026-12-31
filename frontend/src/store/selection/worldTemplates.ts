import { CLASSIC_FLEET_MAP, type MapDefinition } from "./worldCatalogCore.ts";

const canalVariants = new Set([CLASSIC_FLEET_MAP, "harbor_canal_red", "harbor_canal_blue"]);
const testMaps = new Set(["road_precision", "road_jump_lab", "workshop_yard"]);
export const regionalWorld = "binational_practice";
const regionalMaps = [regionalWorld, "mini_san_diego"];

/** Only new-map pickers use this list. Installed worlds and existing drafts retain their IDs. */
export function worldTemplateGroups(installed: readonly MapDefinition[]) {
  const available = installed.filter(map => !canalVariants.has(map.id));
  const main = available.find(map => map.id === regionalWorld);
  if (main) return [
    {label:"Shared world", maps:[main]},
    {label:"Archive", maps:available.filter(map=>map.id !== regionalWorld)},
  ].filter(group=>group.maps.length);
  // Older installations can still recover their native templates offline.
  return [
    { label: "San Diego and Baja", maps: regionalMaps.flatMap(id => available.filter(map => map.id === id)) },
    { label: "Worlds and districts", maps: available.filter(map => !regionalMaps.includes(map.id) && !testMaps.has(map.id)) },
    { label: "Test maps", maps: available.filter(map => testMaps.has(map.id)) },
  ].filter(group => group.maps.length);
}

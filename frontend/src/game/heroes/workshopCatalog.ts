import { isCoastTrial } from "../../vehicles/coastTrials";
import { installedPreviews, subscribeFleetFiles } from "./normalizedFleet";
import { workshopOrder, workshopResults, type CatalogPosition } from "./workshopGroups";
import { HEROES } from "../../store/alpha/alphaStore";
import { HERO_CONCEPT_TAB, vehicleHeaderTabs } from "../alpha/heroRoleFilters";
import { vehicleDirectory, type VehicleFilter } from "../alpha/vehicleDirectory";
import { availableFleet } from "../social/stagingFleet";
import { stagingTestVehicles } from "../../vehicles/stagingTestVehicles";

// Installed trials come first. Reference models belong only in the garage,
// never in the world's list of vehicles eligible for spawning.
const installed = availableFleet();
const trialIds = new Set(installed.map(vehicle => vehicle.id));
export const hasFleetTrial = (id: string) => trialIds.has(id);
const baseEntries = vehicleDirectory(HEROES, [
  ...installed,
  ...stagingTestVehicles.filter(vehicle => !hasFleetTrial(vehicle.id) && !isCoastTrial(vehicle.id)),
], trialIds).sort(workshopOrder);
export let entries=[...baseEntries,...installedPreviews()];
subscribeFleetFiles(()=>{entries=[...baseEntries,...installedPreviews()];});
export const WORKSHOP_TABS = [...vehicleHeaderTabs(["all", "cars", "trucks", "air", "sea"]).map(tab =>
  tab.id === "cars" ? { ...tab, label: "ROAD" } : tab.id === "trucks" ? { ...tab, label: "UTILITY" } : tab), HERO_CONCEPT_TAB];
export const vehicleEntry = (id?: string | null) => entries.find(item => item.id === id);

export function initialCatalogPosition(selected?: string | null, category: VehicleFilter = "all"): CatalogPosition {
  const position: CatalogPosition = { mode: "Class", query: "", group: "", access: "", anchor: 0 };
  const { results } = workshopResults(entries, category, position);
  position.anchor = Math.max(0, results.findIndex(item => item.id === selected));
  return position;
}

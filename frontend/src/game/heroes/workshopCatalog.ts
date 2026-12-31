import { vehicleTabs } from "./vehicleMenuFlow";
import { ae86Edition, ae86Installed } from "../../vehicles/ae86Installed";
import { fleetBuildRank, fleetFamilyId } from "../../vehicles/fleetFamilies";
import { installedPreviews, subscribeFleetFiles } from "./normalizedFleet";
import { workshopOrder, workshopResults, type CatalogPosition, type WorkshopCategory } from "./workshopGroups";
import { HEROES } from "../../store/alpha/alphaStore";
import { HERO_CONCEPT_TAB, vehicleHeaderTabs } from "../alpha/heroRoleFilters";
import { vehicleDirectory } from "../alpha/vehicleDirectory";
import { availableGarageFleet, showFleetChoice } from "../social/stagingFleet";
import { stagingTestVehicles } from "../../vehicles/stagingTestVehicles";

// Installed trials come first. Reference models belong only in the garage,
// never in the world's list of vehicles eligible for spawning.
const installed = availableGarageFleet();
const trialIds = new Set(installed.map(vehicle => vehicle.id));
export const hasFleetTrial = (id: string) => trialIds.has(id);
const baseEntries = vehicleDirectory(HEROES, [
  ...installed,
  ...stagingTestVehicles.filter(vehicle => !hasFleetTrial(vehicle.id)),
], trialIds);
if (ae86Installed) {
  const hero = baseEntries.find(item => item.id === "ae86");
  if (hero) hero.terms += " 1985 pandem v1 mesa 86 project d widebody carbon hood fog lamps";
}
const reviewId = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("vehicle-review");
const visibleEntries = () => [...baseEntries, ...installedPreviews()].filter(item => showFleetChoice(item.id, reviewId)).sort(workshopOrder);
export let entries = visibleEntries();
subscribeFleetFiles(() => { entries = visibleEntries(); });
export const WORKSHOP_TABS = [...vehicleHeaderTabs(vehicleTabs).map(tab =>
  tab.id === "cars" ? { ...tab, label: "ROAD" } : tab.id === "trucks" ? { ...tab, label: "UTILITY" } : tab), HERO_CONCEPT_TAB];
export function vehicleEntry(id?: string | null) {
  const target = ae86Edition(id) ? "ae86" : id;
  return entries.find(item => item.id === target) ?? baseEntries.find(item => item.id === target);
}

export function workshopBuilds(id?: string | null, catalog = entries) {
  if (!id) return [];
  const family = fleetFamilyId(id);
  const choices = catalog.filter(item => fleetFamilyId(item.id) === family);
  // Keep the registered order even when an alternate is the search hit.
  return choices.sort((a,b) => fleetBuildRank(a.id) - fleetBuildRank(b.id) ||
    Number(b.id === family) - Number(a.id === family));
}

export function initialCatalogPosition(selected?: string | null, category: WorkshopCategory = "all", catalog = entries): CatalogPosition {
  const position: CatalogPosition = { mode: "Class", query: "", group: "", access: "", anchor: 0 };
  const { results } = workshopResults(catalog, category, position, selected);
  position.anchor = Math.max(0, results.findIndex(item => item.id === selected));
  return position;
}

import { createElement } from "react";
import { MenuIcon } from "../../components/menus/MenuIcon";
import type { SceneHeaderTab } from "../../components/menus/SceneTabHeader";
import type { HEROES } from "../../store/alpha/alphaStore";
import { heroClass, VEHICLE_CLASSES, VEHICLE_FILTERS, type VehicleFilter } from "./vehicleDirectory";

export function heroMatchesFilter(hero: (typeof HEROES)[number], filter: VehicleFilter, allowBoats = false) {
  const category = heroClass(hero);
  return (allowBoats || category !== "sea") && (filter === "all" || category === filter);
}

export const HERO_CONCEPT_TAB: SceneHeaderTab = {
  id: "concepts", label: "CONCEPTS", icon: createElement(MenuIcon, { name: "concepts" }),
};

// Match selection only offers career vehicles. Aircraft belong to the installed trial fleet.
export function careerFilters(allowBoats: boolean) {
  return VEHICLE_FILTERS.filter(id => id !== "air" && (allowBoats || id !== "sea"));
}

const icons = { law: "heroes", cars: "vehicles", suvs: "explore", trucks: "trucks", air: "air", sea: "sea", special: "heroes" } as const;
export function vehicleHeaderTabs(filters: readonly (VehicleFilter | "law")[]): SceneHeaderTab[] {
  return filters.map(id => ({
    id, label: id === "law" ? "LAW" : VEHICLE_CLASSES[id].toUpperCase(),
    icon: id === "all" ? undefined : createElement(MenuIcon, { name: icons[id] }),
  }));
}

import type { GroupMode, WorkshopCategory } from "./workshopGroups";

// The picker, its route tests and docs/VEHICLE_MENU.md consume the same lists.
// Run node scripts/vehicle-menu-flow.mjs --write when an approved route changes.
export const vehicleTabs = ["all", "cars", "trucks", "law", "air", "sea"] as const;
export const vehicleZones = ["catalog", "actions", "zoom", "tools"] as const;
export type VehicleFacet = GroupMode | "Access";
export function vehicleFacets(category: WorkshopCategory): readonly VehicleFacet[] {
  const extra: VehicleFacet[] = category === "cars" ? ["Make"] :
    category === "air" || category === "sea" ? ["Size"] : [];
  return ["Class", ...extra, "Collection", "Access"];
}

export const vehicleActions = {
  inspect: "Inspect 3D",
  favorite: "Favorite",
  bay: "Place in bay",
  bottle: "Fit nitrous",
  posture: "Stand up",
  retry: "Retry 3D",
  reset: "Reset view",
  garage: "Open in Garage",
  drive: "Drive Out",
} as const;
export type VehicleAction = keyof typeof vehicleActions;
export const vehicleActionOrder = Object.keys(vehicleActions) as VehicleAction[];

export function visibleSelection<T extends {id:string}>(page: readonly T[], selected?: string | null) {
  return page.find(row => row.id === selected) ?? page[0];
}

import type { GroupMode, WorkshopCategory } from "./workshopGroups";

// The picker, its route tests and docs/VEHICLE_MENU.md consume the same lists.
// Run node scripts/vehicle-menu-flow.mjs --write when an approved route changes.
export const borderPatrolLabel = "Border Patrol";
export const policeEquipmentLabel = "Police equipment";
export const streetKitLabel = "Mexican GTR";
export const collectionLabel = "My cars";
export const interiorLabel = "Interior";
export const factoryResetLabel = "Factory reset";
export const resetWholeCarLabel = "Reset whole car";
// Each available entry opens exactly one portrait grid. Use the same route
// names in the mobile controls, controller history and generated flowchart.
export const kitLayers = {
  variants:"Variants", base:"Base model", wide:"Widebody", ae86:"AE86 builds", aeParts:"AE86 parts",
  bed:"Pickup bed", cab:"Cab", trail:"Off-road equipment", wing:"Rear wing", diffuser:"Rear diffuser", doors:"Inspect doors",
  spoiler:"Spoiler", frontBumper:"Front bumper", rearBumper:"Rear bumper", exhaust:"Exhaust tips",
  hood:"Hood", vents:"Hood vents", donors:"Shared parts", presets:"Saved presets", skins:"Skins", cars:collectionLabel,
} as const;
export type KitLayer = keyof typeof kitLayers;
export const variantLayers: readonly KitLayer[] = ["base", "wide"];
export const vehicleTabs = ["all", "cars", "trucks", "law", "air", "sea"] as const;
export const vehicleZones = ["catalog", "zoom", "tools", "world"] as const;
export type VehicleFacet = GroupMode | "Access";
export function vehicleFacets(category: WorkshopCategory): readonly VehicleFacet[] {
  const extra: VehicleFacet[] = category === "cars" ? ["Make"] :
    category === "air" || category === "sea" ? ["Size"] : [];
  return ["Class", ...extra, "Collection", "Access"];
}

export const vehicleWorkshopModes = [
  { id: "paint", label: "Visual" },
  { id: "performance", label: "Performance" },
] as const;
export type VehicleWorkshopMode = (typeof vehicleWorkshopModes)[number]["id"];

export const vehicleShortcuts = { A:"Customize", X:"Set main", Y:"Favorite", VIEW:"Hide interface" } as const;
export const vehicleActions = {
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

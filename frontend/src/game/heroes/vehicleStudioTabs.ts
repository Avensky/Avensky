import type { VehicleStudioTab } from "./vehicleStudioStore";
import { getVehicleStockPerformance } from "./vehiclePerformance";


export const VEHICLE_STUDIO_TABS = [
  { id: "paint", label: "Appearance" },
  { id: "performance", label: "Performance" },
  { id: "tuning", label: "Tuning" },
  { id: "engine", label: "Engine" },
  { id: "abilities", label: "Abilities" },
] as const;

export const VEHICLE_APPEARANCE_TABS = [
  { id: "paint", label: "Paint" },
  { id: "body", label: "Body" },
  { id: "lighting", label: "Lights" },
  { id: "studio", label: "Portrait" },
] as const;

export function vehicleStudioSection(tab: VehicleStudioTab) {
  return tab === "engine" || tab === "tuning" || tab === "performance" || tab === "abilities" ? tab : "paint";
}

export type { VehicleStudioTab };
export type { VehiclePerformanceSummary } from "./vehiclePerformance";

export const STOCK_VEHICLE_SUMMARY = getVehicleStockPerformance("gt86");

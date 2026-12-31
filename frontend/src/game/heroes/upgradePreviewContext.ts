import { createContext } from "react";
import type { VehiclePerformanceSummary } from "./vehiclePerformance";

export type UpgradePreview = { stages: Record<string, number>; summary: VehiclePerformanceSummary };
type Unit = "kmh" | "mph";

export const UpgradePreviewContext = createContext<{
  showPreview: (build: UpgradePreview | null) => void;
  speedUnit: Unit;
}>({ showPreview: () => {}, speedUnit: "mph" });

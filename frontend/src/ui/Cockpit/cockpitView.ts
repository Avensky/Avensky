import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { DEFAULT_NATIVE_MAP_RANGE, sanitizeNativeMapRange, type NativeMapRange } from "../../vehicles/cockpit/brzMapRange";

export type RacingGaugePlacement = "console";
export type CenterConsoleTab = "nav" | "radio" | "car";
type CockpitViewState = {
  integrated: boolean;
  gaugeDisplay: "auto" | "on-screen";
  gaugePlacement: RacingGaugePlacement;
  centerConsole: boolean;
  consoleTab: CenterConsoleTab;
  mapRange: NativeMapRange;
};
export const useCockpitView = create<CockpitViewState>()(persist(() => ({
  integrated: true,
  gaugeDisplay: "auto" as const,
  gaugePlacement: "console" as RacingGaugePlacement,
  centerConsole: true,
  consoleTab: "nav" as CenterConsoleTab,
  mapRange: DEFAULT_NATIVE_MAP_RANGE,
}), {
  name: "avensky:driver-cockpit",
  storage: createJSONStorage(() => localStorage),
  merge: (saved, current): CockpitViewState => {
    const value = saved && typeof saved === "object" ? saved as Partial<CockpitViewState> : {};
    // Keep the saved "console" ID for the physical center stack. Native racing
    // gauges now sit above its restored vents; old pillar/dash choices migrate
    // without changing integration or display preferences.
    return { ...current, integrated: value.integrated !== false, gaugePlacement: "console",
      gaugeDisplay: value.gaugeDisplay === "on-screen" ? "on-screen" : "auto",
      centerConsole: value.centerConsole !== false,
      consoleTab: value.consoleTab === "radio" || value.consoleTab === "car" ? value.consoleTab : "nav",
      mapRange: sanitizeNativeMapRange(value.mapRange) };
  },
}));

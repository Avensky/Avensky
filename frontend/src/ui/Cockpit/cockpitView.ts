import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

export type RacingGaugePlacement = "console";
export type CenterConsoleTab = "nav" | "radio" | "car";
type CockpitViewState = {
  integrated: boolean;
  gaugePlacement: RacingGaugePlacement;
  centerConsole: boolean;
  consoleTab: CenterConsoleTab;
};
export const useCockpitView = create<CockpitViewState>()(persist(() => ({
  integrated: true,
  gaugePlacement: "console" as RacingGaugePlacement,
  centerConsole: true,
  consoleTab: "nav" as CenterConsoleTab,
}), {
  name: "avensky:driver-cockpit",
  storage: createJSONStorage(() => localStorage),
  merge: (saved, current): CockpitViewState => {
    const value = saved && typeof saved === "object" ? saved as Partial<CockpitViewState> : {};
    // Older previews saved raised dash/pillar pods. The approved recessed
    // console replaces either mount while retaining the user's display choice.
    return { ...current, integrated: value.integrated !== false, gaugePlacement: "console",
      centerConsole: value.centerConsole !== false,
      consoleTab: value.consoleTab === "radio" || value.consoleTab === "car" ? value.consoleTab : "nav" };
  },
}));

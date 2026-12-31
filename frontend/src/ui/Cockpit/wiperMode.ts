import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { useInputStore } from "../../store/input/inputStore";

export const WIPER_MODES = ["OFF", "INT", "LO", "HI"] as const;
export const WIPER_INTERVAL_MIN = 2;
export const WIPER_INTERVAL_MAX = 10;
export const WIPER_INTERVAL_DEFAULT = 3;

function intervalSeconds(value: unknown) {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(WIPER_INTERVAL_MIN, Math.min(WIPER_INTERVAL_MAX, Math.round(value)))
    : WIPER_INTERVAL_DEFAULT;
}

// Rain assist and the parked INT delay are local presentation preferences.
// Manual detents retain the existing two-bit protocol: OFF / INT / LO / HI.
// The delay is game tuning, not an exact factory FR-S timing specification.
export const useWiperMode = create(
  persist(() => ({ automatic: true, intervalSeconds: WIPER_INTERVAL_DEFAULT }), {
    name: "avensky:wipers",
    storage: createJSONStorage(() => localStorage),
    partialize: (state) => ({ intervalSeconds: state.intervalSeconds }),
    merge: (saved, current) => ({
      ...current,
      intervalSeconds: intervalSeconds(
        saved && typeof saved === "object" && "intervalSeconds" in saved
          ? saved.intervalSeconds
          : undefined,
      ),
    }),
  }),
);

export function setWiperInterval(seconds: number) {
  useWiperMode.setState({ intervalSeconds: intervalSeconds(seconds) });
}

export function selectWipers(speed: number | "auto") {
  useWiperMode.setState({ automatic: speed === "auto" });
  useInputStore.getState().setCockpit({ wipers: speed === "auto" ? 0 : speed }, 7);
}

import { useGarageParking } from "../../game/preview/garageParkingStore";
import { create } from "zustand";
import { PAUSE_RESUME_INDEX } from "../../game/menus/menuItems";
import { useInputStore } from "../input/inputStore";
import { canOpenVehicleSelection } from "../alpha/matchHeroChange";
import { PLAYER_ONBOARDING } from "../../game/welcome/config";
import { currentFleetWorld } from "../../game/social/stagingFleet";
import { useSocialStore } from "../social/socialStore";

import { createMenuActions } from "./menuActions";
import { isDrivingScreen, type SignalMission, type UIState } from "./types";
export type * from "./types";
export { isDrivingScreen } from "./types";
export const useUIStore = create<UIState>()((set, get, api) => ({
  ...createMenuActions(set, get, api),
  missionLogParent: null,
  missionLogTab: "log",
  phoneApp: "home",
  phoneParent: null,
  settingsTab: "display",
  settingsParent: null,
  openSettings: (settingsTab = "display") =>
    set(s=>({
      overlay: "settings",
      settingsTab,
      settingsParent: s.overlay === "cockpit" || s.overlay === "debug_menu" || s.overlay === "tactical" ? s.overlay : null,
    })),
  cockpitTab: "drive",
  setCockpitTab: (cockpitTab) => set({ cockpitTab }),
  openCockpit: (cockpitTab = "drive") => {
    if (isDrivingScreen(get().screen) && !get().isModeLoading)
      set({ overlay: "cockpit", cockpitTab });
  },
  screen: PLAYER_ONBOARDING ? "welcome" : "main",
  welcomeSection: null,
  workshopEntry: null,
  heroSelectionParent: "mode_select",
  mainWorldJoining: false,
  mainWorldError: "",
  mainWorldReloadRequired: false,
  setScreen: (screen, section?: "account" | "wardrobe" | "vehicle" | "character") => {
    const parking = useGarageParking.getState();
    if (screen !== "sandbox" && (parking.departurePhase || parking.committingDeparture))
      parking.completeDeparture();
    set({
      screen,
      welcomeSection: screen === "welcome" && section === "account" ? section : null,
      workshopEntry: screen === "heroes" && (section === "wardrobe" || section === "vehicle" || section === "character") ? section : null,
      heroSelectionParent: screen === "hero_select" && get().screen === "main" ? "main" : "mode_select",
      mainWorldJoining: false,
      phoneParent: null,
      mainWorldError: "",
      mainWorldReloadRequired: false,
      overlay: null,
      vehicleSelectionParent: null,
      settingsParent: null,
      missionLogParent: null,
      ...(["mode_select", "hero_select", "heroes", "queue"].includes(screen)
        ? { isModeLoading: false, loadingProgress: 100 }
        : {}),
    });
  },
  overlay: null,
  debugMenuParent: "pause",
  toggleDebugMenu: () => {
    const state = get();
    if (!isDrivingScreen(state.screen) || state.isModeLoading) return;
    if (state.overlay === "debug_menu") get().backToParentMenu();
    else if (state.overlay === null || state.overlay === "pause")
      get().setOverlay("debug_menu");
  },
  vehicleSelectionParent: null,
  openVehicleSelection: () => {
    const state = get();
    const fleet = currentFleetWorld(useSocialStore.getState().view);
    if (
      !isDrivingScreen(state.screen) ||
      state.isModeLoading ||
      (state.overlay !== null && state.overlay !== "pause" && state.overlay !== "team_lineup") ||
      (!fleet && !canOpenVehicleSelection())
    )
      return;
    set({ overlay: fleet ? "staging_fleet" : "vehicle_select", vehicleSelectionParent: state.overlay });
  },
  setOverlay: (overlay, tab: "log" | "taxi" | "jobs" | "map" = "log") => {
    if (overlay === "phone") {
      if (!isDrivingScreen(get().screen) || get().isModeLoading) return;
      set({ overlay, phoneApp: tab === "map" || tab === "taxi" || tab === "jobs" ? tab : "home", phoneParent: get().overlay === "pause" ? "pause" : null });
      return;
    }
    if(overlay==="missions"){
      const parent=get().overlay;
      set({overlay,missionLogTab:tab==="taxi"?"taxi":"log",missionLogParent:parent==="cockpit"||parent==="pause"||parent==="tactical"||parent==="phone"?parent:null});
      return;
    }
    if (overlay === "debug_menu") {
      const state = get();
      if (!isDrivingScreen(state.screen)) return;
      if (state.overlay !== "debug_menu")
        set({
          overlay,
          debugMenuParent: state.overlay === "pause" ? "pause" : null,
        });
      return;
    }
    if (overlay === "vehicle_select") {
      get().openVehicleSelection();
      return;
    }
    if (
      overlay &&
      [
        "pause",
        "debug_menu",
        "vehicle_select",
        "staging_fleet",
        "parking",
        "leave_game",
        "team_lineup",
        "cockpit",
        "world_builder",
        "tactical",
      ].includes(overlay) &&
      !isDrivingScreen(get().screen)
    )
      return;
    set({ overlay });
  },
  selectedMenuIndexById: {
    main: 0,
    pause: PAUSE_RESUME_INDEX,
    settings: 0,
    sandbox_setup: 0,
  },

  isModeLoading: false,
  loadingLabel: "Loading...",
  loadingProgress: 0,
  startModeLoading: (screen, label = "Loading...") =>
    set({
      screen,
      overlay: null,
      isModeLoading: true,
      loadingLabel: label,
      loadingProgress: 1,
    }),
  setLoadingProgress: (value) =>
    set({
      loadingProgress: Math.max(0, Math.min(100, value)),
    }),
  finishModeLoading: () =>
    set({
      isModeLoading: false,
      loadingProgress: 100,
    }),

  openPause: () => {
    const { screen, overlay, selectedMenuIndexById } = get();
    if (!isDrivingScreen(screen) || overlay === "match_results") return;

    set({
      overlay: "pause",
      selectedMenuIndexById: overlay === null
        ? { ...selectedMenuIndexById, pause: PAUSE_RESUME_INDEX }
        : selectedMenuIndexById,
    });
  },
  closeOverlay: () => {
    if(get().overlay === "match_results") return;
    set({ overlay:null, missionLogParent:null, vehicleSelectionParent:null, settingsParent:null });
  },
  backToParentMenu: () => {
    if(get().overlay === "match_results") return;
    if (get().overlay === "phone") {
      set({ overlay: get().phoneParent, phoneParent: null });
      return;
    }
    if(get().overlay==="missions"){
      set({overlay:get().missionLogParent,missionLogParent:null});
      return;
    }
    if (get().overlay === "settings" && get().settingsParent)
      set({ overlay: get().settingsParent, settingsParent: null });
    else if (get().overlay === "debug_menu")
      set({ overlay: get().debugMenuParent, debugMenuParent: "pause" });
    else if (get().overlay === "vehicle_select" || get().overlay === "staging_fleet")
      set({
        overlay: get().vehicleSelectionParent,
        vehicleSelectionParent: null,
      });
    else if (get().overlay !== null)
      set({ overlay: isDrivingScreen(get().screen) ? "pause" : null });
    else set({ screen: "main", overlay: null });
  },
  togglePauseMenu: () => {
    const { screen, overlay } = get();

    if (!isDrivingScreen(screen) || overlay === "match_results") return;

    if (overlay === "pause") set({ overlay: null });
    else get().openPause();
  },
  selectedMission: null,
  setSelectedMission: (mission: SignalMission | null) =>
    set({ selectedMission: mission }),
}));

export function canEditCharacter(state: Pick<UIState, "screen" | "overlay" | "isModeLoading"> = useUIStore.getState()) {
  return state.screen === "heroes" && state.overlay === null && !state.isModeLoading;
}

// Route changes, including Escape, controller Start, pointer clicks and child
// menus, have one brake policy. Multiplayer keeps simulating while menus open.
// This subscription is event-driven; it introduces no polling or extra sender.
let pauseBrakeHeld = false;
const stopMenuBrake = useUIStore.subscribe((state) => {
  if (
    state.screen !== "sandbox" ||
    state.overlay === null ||
    state.isModeLoading
  )
    pauseBrakeHeld = false;
  else if (state.overlay === "pause" || state.overlay === "world_builder")
    pauseBrakeHeld = true;
  // Child menus retain a pause hold. Opening the physical cockpit directly
  // does not invent a service-brake request during an electronics experiment.
  useInputStore.getState().setMenuBrake(pauseBrakeHeld);
});
if (import.meta.hot)
  import.meta.hot.dispose(() => {
    stopMenuBrake();
    useInputStore.getState().setMenuBrake(false);
  });

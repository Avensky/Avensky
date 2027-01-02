export type MenuScreen =
  | "loading"
  | "welcome"
  | "main"
  | "taxi_home"
  | "heroes"
  | "mode_select"
  | "hero_select"
  | "queue"
  | "world_builder"
  | "sandbox_setup"
  | "sandbox"
  | "settings"
  | "vehicle_select"
  | "career"
  | "missions"
  | "social";

export type UIOverlay =
  | "phone"
  | "staging_fleet"
  | "survey_map"
  | "tactical"
  | "match_results"
  | "team_lineup"
  | "hero_abilities"
  | null
  | "pause"
  | "debug_menu"
  | "settings"
  | "vehicle_select"
  | "career"
  | "missions"
  | "parking"
  | "leave_game"
  | "cockpit"
  | "world_builder"
  | "social";
export type CockpitTab =
  | "turret"
  | "camera"
  | "brightness"
  | "climate"
  | "drive"
  | "lights"
  | "wipers"
  | "cruise"
  | "radio"
  | "vehicle"
  | "console"
  | "ignition"
  | "navigation"
  | "missions";

export type MenuId =
  | "main"
  | "pause"
  | "settings"
  | "sandbox_setup";

// Only Sandbox owns driving controls and the in-game pause stack.
export const isDrivingScreen = (screen: MenuScreen) => screen === "sandbox";

export type SignalMission = {
  id: string;
  title: string;
  target: string;
  status: string;
};

export type GarageSelection = { garageHero: string } | { garageFleet: string } | { continueTrip: true };

export type UIState = {
  phoneParent: "pause" | null;
  phoneApp: "home" | "missions" | "taxi" | "jobs" | "map";
  missionLogTab: "log" | "taxi";
  missionLogParent: "cockpit" | "pause" | "tactical" | "phone" | null;
  settingsTab: string;
  settingsParent: "cockpit" | "debug_menu" | "tactical" | null;
  openSettings: (tab?: string) => void;
  cockpitTab: CockpitTab;
  setCockpitTab: (tab: CockpitTab) => void;
  openCockpit: (tab?: CockpitTab) => void;
  screen: MenuScreen;
  workshopEntry: "wardrobe" | "vehicle" | "character" | null;
  heroSelectionParent: "main" | "mode_select";
  mainWorldJoining: boolean;
  mainWorldError: string;
  mainWorldReloadRequired: boolean;
  welcomeSection: "account" | null;
  setScreen: { (screen: MenuScreen): void; (screen: "welcome", section: "account"): void; (screen: "heroes", section: "wardrobe" | "vehicle" | "character"): void };

  overlay: UIOverlay;
  setOverlay: { (overlay: UIOverlay): void; (overlay: "missions" | "phone", tab: "taxi" | "jobs" | "map"): void };
  vehicleSelectionParent: "pause" | "team_lineup" | null;
  openVehicleSelection: () => void;
  debugMenuParent: "pause" | null;
  toggleDebugMenu: () => void;

  selectedMenuIndexById: Record<MenuId, number>;

  isModeLoading: boolean;
  startModeLoading: (screen: MenuScreen, label?: string) => void;

  loadingLabel: string;
  finishModeLoading: () => void;

  loadingProgress: number;
  setLoadingProgress: (value: number) => void;

  getActiveMenuId: () => MenuId | null;
  getActiveMenuIndex: () => number;
  setActiveMenuIndex: (index: number) => void;

  moveActiveMenuSelection: (dir: 1 | -1) => void;
  activateActiveMenuSelection: (departure?: GarageSelection) => void;

  openPause: () => void;
  closeOverlay: () => void;
  backToParentMenu: () => void;
  togglePauseMenu: () => void;

  moveActiveMenuHorizontal: (dir: 1 | -1) => void;

  selectedMission: SignalMission | null;
  setSelectedMission: (mission: SignalMission | null) => void;
};

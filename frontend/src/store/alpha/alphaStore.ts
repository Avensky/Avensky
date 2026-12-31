import type {VehicleModelId} from "../../vehicles/tools/vehicleModelPaths";
import { useHeroLoadouts, type HeroAppearance } from "../../vehicles/cosmetics/heroLoadouts";
import { create } from "zustand";
import { useSelectionStore, vehicleCatalog } from "../selection/selectionStore";
import { useWorldCatalog } from "../selection/worldCatalog";
import { usePreferencesStore } from "../preferences/preferencesStore";
import type { CharacterChoice } from "../../game/characters/characterCatalog";
export type GameMode = "quickplay" | "competitive" | "skirmish" | "sandbox" | "editor";
export type MatchTeamSize = 3 | 5;
export type MatchCategory = "quickplay" | "competitive";
/** Open World joins a saved room and Solo is a planned mode. */
export type PlayMode = GameMode | "open_world" | "solo";
export type HeroRole = "tank" | "dps" | "support";
export const GAME_MODES: {
  id: PlayMode;
  label: string;
  description: string;
}[] = [
  {
    id: "quickplay",
    label: "QUICKPLAY",
    description: "Alpha CTF · first to 3 captures",
  },
  {
    id: "competitive",
    label: "COMPETITIVE",
    description: "CTF alpha · ranked MMR pending",
  },
  {
    id: "open_world",
    label: "OPEN WORLD",
    description: "Meet other players, drive together, or explore on foot.",
  },
  {
    id: "solo",
    label: "SOLO",
    description: "Race through the city and discover random encounters along the way.",
  },
  {
    id: "sandbox",
    label: "SANDBOX",
    description: "Solo / practice · choose your environment",
  },
  {
    id: "editor",
    label: "WORLD EDITOR",
    description: "One live editor slot · build and test ramps",
  },
];
export const HEROES: {
  id: string;
  name: string;
  vehicle: VehicleModelId;
  role: HeroRole;
  note: string;
}[] = [
  {
    id: "tank",
    name: "VANGUARD",
    vehicle: "tank",
    role: "tank",
    note: "TANK · armored chassis",
  },
  {
    id: "ae86",
    name: "AE86",
    vehicle: "ae86",
    role: "dps",
    note: "DPS · agile attack chassis",
  },
  {
    id: "brz",
    name: "BRZ",
    vehicle: "brz",
    role: "dps",
    note: "DPS · balanced attack chassis",
  },
  {
    id: "camaro",
    name: "CAMARO",
    vehicle: "camaro",
    role: "dps",
    note: "DPS · muscle chassis",
  },
  {
    id: "supra",
    name: "SUPRA",
    vehicle: "supra",
    role: "dps",
    note: "DPS · pursuit chassis",
  },
  {
    id: "mini",
    name: "MINI COOPER",
    vehicle: "mini",
    role: "dps",
    note: "DPS · compact front-wheel-drive flanker",
  },
  {
    id: "mechanic", name: "FORTUNER MECHANIC", vehicle: "fortuner", role: "support",
    note: "SUPPORT · Toyota Fortuner · assisted health packs and recovery",
  },
  {
    id: "logistics", name: "LAND CRUISER LOGISTICS", vehicle: "landcruiser", role: "support",
    note: "SUPPORT · Toyota Land Cruiser · dedicated supply kit pending",
  },
  {
    id: "cx30",
    name: "CX-30 RESCUE",
    vehicle: "cx30",
    role: "support",
    note: "SUPPORT · Mazda utility SUV · close-range spray and Dive Shield",
  },
  {
    id: "sierra", name: "SIERRA AT4X", vehicle: "sierra", role: "tank",
    note: "TANK · GMC Sierra 1500 AT4X · 900 HP wheeled pickup",
  },
  {id:"enforcer", vehicle:"enforcer", name:"MARUSSIA B2 ENFORCER", role:"support", note:"Police field support with a protected approach"},
  {id:"interceptor", vehicle:"interceptor", name:"POLICE INTERCEPTOR", role:"support", note:"Fast police escort with allied field service"},
  {id:"charger70", vehicle:"charger70", name:"1970 CHARGER R/T", role:"dps", note:"Rear-drive muscle for a heavy launch"},
  {id:"skyline34", vehicle:"skyline34", name:"SKYLINE R34", role:"dps", note:"Pursuit coupe for high-speed intercepts"},
  {id:"timecar", vehicle:"timecar", name:"TIME MACHINE", role:"dps", note:"Gull-wing pursuit car"},
  {id:"hawaii-rescue", vehicle:"hawaii-rescue", name:"USS HAWAII", role:"support", note:"BOAT · 154 m rescue cruiser · propeller/rudder sea trial"},
  {id:"louisiana",vehicle:"louisiana",name:"USS LOUISIANA",role:"tank",note:"BOAT · 188 m battleship · heavy displacement physics · turret rig pending"},
];
export function heroForVehicle(vehicle: string | null | undefined) {
  return HEROES.find(hero => hero.vehicle === vehicle);
}

export type Progression = {
  career?: import("../../game/career/careerTypes").CareerSummary;
  default_hero?: string;
  hero_loadouts?: Record<string,HeroAppearance>;
  character?: CharacterChoice | null;
  character_presets?: Record<string, CharacterChoice>;
  character_outfits?: Record<string, CharacterChoice>;
  cosmetics_revision?: number;
  level: number;
  prestige: number;
  xp: number;
  required_xp: number;
  tier: string;
  competitive_wins: number;
  quickplay_wins: number;
  matches: number;
  credits: number;
  cash?: number;
  garage_vehicles?: string[];
  garage_revision?: number;
  garage_gear?: Record<string, import("../../net/garageGearSync").GearSave>;
  garage_collection?: {
    counts: Record<string, number>;
    active: Record<string, number>;
    fitted?: Record<string, string>;
    finishes: Record<string, string[]>;
    veyrite: number;
  };
  garage_suspension?: Record<string, string[]>;
  hauling?: import("../../game/hub/jobsModel").HaulCareer;
  driving_jobs?: import("../../game/hub/careerJobsModel").DrivingCareer;
  rookie_cup_title?: { heat_id: string; vehicle_id: string; issued_at: number; lap_ms: number; avb: number };
  freight_jobs?: number;
  rideshare_jobs?: number;
  owned: string[];
  equipped: string;
  color: string;
  next_milestone: number;
};
export type AlphaView = {
  role_limits?: boolean;
  enabled: boolean;
  queue: {
    mode: GameMode;
    team_size?: number;
    capacity?: number;
    position: number;
    size: number;
    joined: number;
    reason: string;
  } | null;
  active: {
    mode: GameMode;
    team_size?: number;
    capacity?: number;
    role_caps?: Record<HeroRole, number>;
    role_minimums?: Record<HeroRole, number>;
    world_id: number;
    /** Exact active-world round metadata; missing older-server values stay private. */
    match_id?: string | null;
    match_phase?: "waiting" | "running" | "overtime" | "ended" | null;
    hero: string;
    team: "red" | "blue";
  } | null;
  roster: {
    id: string;
    name: string;
    team: "red" | "blue";
    hero: string;
    mode: GameMode;
    reconnecting: boolean;
    world_id?: number;
    appearance?: HeroAppearance | null;
    character?: CharacterChoice | null;
    showcase_hero?:string;
    hero_hidden?:boolean;
  }[];
  reconnect_grace_seconds: number;
  reserved_players: number;
  skins: { id: string; name: string; cost: number; color: string }[];
};
export const useAlphaStore = create<{
  mode: PlayMode;
  /** Match format is independent of the Quickplay/Competitive queue category. */
  teamSize: MatchTeamSize;
  lastMatchMode: MatchCategory;
  hero: string | null;
  previewHero: string | null;
  /** An explicit empty admission is known state, not a reconnect to hydrate. */
  selectionInitialized: boolean;
  chooseMode: (mode: PlayMode) => void;
  chooseTeamSize: (size: MatchTeamSize) => void;
  restoreMode: (mode: PlayMode, confirmedSize?: number) => void;
  chooseHero: (id: string) => void;
  preview: (id: string) => void;
  clearHero: () => void;
}>((set) => ({
  mode: "quickplay",
  teamSize: 5,
  lastMatchMode: "quickplay",
  hero: null,
  previewHero: null,
  selectionInitialized: false,
  chooseMode: (mode) => {
    const next=canonicalGameMode(mode);
    if(next==="sandbox" && !useSelectionStore.getState().mapChosen) {
      const fleet=useWorldCatalog.getState().maps.findIndex(m=>m.id==="harbor_canal_fleet");
      if(fleet>=0) useSelectionStore.setState({mapIndex:fleet});
    }
    set({mode:next,...(mode==='skirmish'?{teamSize:3 as const}:{}),...(next==='quickplay'||next==='competitive'?{lastMatchMode:next}:{})});
  },
  chooseTeamSize: (teamSize) => {if(teamSize===3||teamSize===5)set({teamSize});},
  restoreMode: (mode, confirmedSize) => {
    const next=canonicalGameMode(mode);
    set({mode:next,...(isMatchMode(mode)?{teamSize:modeTeamSize(mode,confirmedSize)}:{}),...(next==='quickplay'||next==='competitive'?{lastMatchMode:next}:{})});
  },
  clearHero: () =>
    set({ hero: null, previewHero: null, selectionInitialized: true }),
  preview: (id) => {
    const hero = HEROES.find((h) => h.id === id);
    if (!hero) return;
    useSelectionStore.setState({
      vehicleIndex: Math.max(
        0,
        vehicleCatalog.findIndex((v) => v.id === hero.vehicle),
      ),
    });
    set({ previewHero: id });
  },
  chooseHero: (id) => {
    if (!HEROES.some((h) => h.id === id)) return;
    useAlphaStore.getState().preview(id);
    set({ hero: id, selectionInitialized: true });
  },
}));

/** A showcase is a preference, never a submitted match pick. Both stages use
 * the same garage and animation owner; only chooseHero confirms a loadout. */
export function showFavoriteHero() {
  const hero=HEROES.find(h=>h.id===useHeroLoadouts.getState().defaultHero);
  // A fleet trial can be first in the garage shortlist without being
  // selectable in a match. Keep the account's main hero authoritative.
  const vehicle=hero?.vehicle??usePreferencesStore.getState().favoriteVehicles.find(
    id=>vehicleCatalog.some(v=>v.id===id)
  );
  const index=vehicleCatalog.findIndex(v=>v.id===vehicle);
  if(index>=0)useSelectionStore.setState({vehicleIndex:index});
}

/** Modes share the CTF loop; the server owns admission, capacities and rewards. */
export function isMatchMode(mode: string): mode is "quickplay" | "competitive" | "skirmish" {
  return mode === "quickplay" || mode === "competitive" || mode === "skirmish";
}
export function isPlayMenuMode(mode: PlayMode) {
  return mode === "open_world" || mode === "solo" || isMatchMode(mode);
}
export function isPlannedMode(mode: PlayMode) {
  return mode === "solo";
}
export function modeTeamSize(mode: string, confirmedSize?: number): 3 | 5 {
  return confirmedSize === 3 || confirmedSize === 5 ? confirmedSize : mode === "skirmish" ? 3 : 5;
}
/** Old saved casual3v3 admissions remain readable without a duplicate tab. */
export function canonicalGameMode<T extends string>(mode:T):Exclude<T,"skirmish">|"quickplay" {
  return (mode === "skirmish" ? "quickplay" : mode) as Exclude<T,"skirmish">|"quickplay";
}
export function gameModeLabel(mode: string): string {
  return GAME_MODES.find(item => item.id === canonicalGameMode(mode))?.label ?? mode.replaceAll("_", " ").toUpperCase();
}
export function matchModeLabel(mode:string, confirmedSize?:number):string {
  return isMatchMode(mode) ? `${gameModeLabel(mode)} · ${modeTeamSize(mode,confirmedSize)}V${modeTeamSize(mode,confirmedSize)}` : gameModeLabel(mode);
}

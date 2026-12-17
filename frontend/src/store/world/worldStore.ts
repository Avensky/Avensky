import type { RegionalSignals } from "../../worldBuilder/roads/regionalSignals";
//  worldStore.ts     ← map/render/block state
import { create } from "zustand";
import { useNavigationStore } from "./navigationStore";
import type { WorldLayout } from "../../worldBuilder/document/layoutDocument";
import type { Quaternion, Vec3 } from "../session/types";
import { DebugFlags, toggleDebugFlag } from "./debugMasks";
import type { RegionalManifest } from "../../world/regionalManifest";

export type StructureState = "intact" | "damaged" | "destroyed" | "removed";
export type ColliderKind = "box";
export type BlockObjectKind = "road" | "intersection" | "building" | "prop";

export interface BlockObject {
  id: string;
  kind: BlockObjectKind;
  visual: string;
  pos: Vec3;
  rot: Quaternion;
  half_extents: Vec3;
  collider: ColliderKind;
  destructible?: boolean;
  state?: StructureState;
}

export interface BlockColliderFile {
  block_id: string;
  version: number;
  cell: [number, number];
  roads: BlockObject[];
  buildings: BlockObject[];
}

export type RenderMode = "glb" | "geometry" | "collider" | "hybrid";

export type MapCoordinateSystem = {
  units: string;
  up_axis: string;
  forward_axis: string;
};

export type MapSurface = {
  road_y: number;
};

export type FixedGridLayout = {
  kind: "fixed_grid";
  origin: [number, number];
  size: [number, number];
};

export type StreamedLayout = {
  kind: "streamed";
  radius: number;
};

export type MapLayout = FixedGridLayout | StreamedLayout;

export type VisualAsset = {
  id: string;
  asset: string;
  position: [number, number, number];
  rotation: [number, number, number, number];
  scale: [number, number, number];
};

export type LoadedChunkInstance = {
  x: number;
  z: number;
  origin: [number, number, number];
};

export type MapSpawnPoint = {
  chunk: [number, number];
  local: [number, number];
  yaw: number;
  surface_y?: number;
};

export type WorldSkyPreset = "starry_night" | "foggy_day";
export type MapSnapshot = {
  /** Server room policy, not an editable layout or saved weapon entitlement. */
  combat_allowed?: boolean;
  /** Bound from the accepted map_snapshot envelope, never authored map data. */
  combat_world_id?: number;
  /** Hash of the installed server bundle, used to bind shared quest anchors. */
  map_revision?: string;
  /** Optional source contract already verified by authoritative map admission. */
  regional_manifest?: RegionalManifest;
  /** Set by the server only for the installed off-road weather test route. */
  land_tornado?: boolean;
  /** Server-admitted World Builder track in world XZ metres and ground elevation. */
  tornado_route?: { from: [number, number]; to: [number, number]; y: number };
  sky?: WorldSkyPreset;
  team_spawns?: { red: MapSpawnPoint[]; blue: MapSpawnPoint[] };
  authored_layout?: WorldLayout;
  regionalLand?: import("../../net/regionalLand").LandWindow;
  /** Server-selected model placements active in the current spatial window. */
  regionalModels?: import("../../net/regionalLand").ModelWindow;
  schema_version: number;
  map_id: string;

  coordinate_system: MapCoordinateSystem;

  cell: [number, number];

  surface: MapSurface;

  layout: MapLayout;

  visuals: VisualAsset[];

  chunks: LoadedChunkInstance[];
  // Static authoritative boxes, sent with map setup rather than at 60 Hz.
  collider_chunks?: {
    x: number;
    z: number;
    boxes: import("../session/networkStore").DebugAabbBox[];
  }[];
};

interface WorldState {
  debugEnabled: boolean;
  setDebugEnabled: (v: boolean) => void;

  debugMask: number;
  setDebugMask: (mask: number) => void;
  toggleDebugFlag: (flag: number) => void;

  renderChassis: boolean;
  setRenderChassis: (v: boolean) => void;

  renderColliders: boolean;
  setRenderColliders: (v: boolean) => void;

  renderWheels: boolean;
  setRenderWheels: (v: boolean) => void;

  renderRays: boolean;
  setRenderRays: (v: boolean) => void;

  renderAabbs: boolean;
  setRenderAabbs: (v: boolean) => void;

  mode: RenderMode;
  setMode: (mode: RenderMode) => void;

  activeBlock: BlockColliderFile | null;
  setActiveBlock: (block: BlockColliderFile | null) => void;

  sectorChart:string;
  regionalSignals: RegionalSignals | null;
  map: MapSnapshot | null;
  setMap: (map: MapSnapshot | null) => void;
}

export const useWorldStore = create<WorldState>((set, get) => ({
  debugEnabled: false,
  setDebugEnabled: (v: boolean) => set({ debugEnabled: v }),

  debugMask: DebugFlags.NONE,
  setDebugMask: (mask: number) => set({ debugMask: mask }),
  toggleDebugFlag: (flag: number) =>
    set((s) => ({ debugMask: toggleDebugFlag(s.debugMask, flag) })),

  renderColliders: false,
  setRenderColliders: (v: boolean) => set({ renderColliders: v }),

  renderChassis: false,
  setRenderChassis: (v: boolean) => set({ renderChassis: v }),

  renderWheels: false,
  setRenderWheels: (v: boolean) => set({ renderWheels: v }),

  renderRays: false,
  setRenderRays: (v: boolean) => set({ renderRays: v }),

  renderAabbs: false,
  setRenderAabbs: (v: boolean) => set({ renderAabbs: v }),

  mode: "glb",
  setMode: (mode) => set({ mode }),

  activeBlock: null,
  setActiveBlock: (block) => set({ activeBlock: block }),

  map: null,
  regionalSignals: null,
  sectorChart:"0000000000000000",
  setMap: (map) => {
    const previous = get().map;
    const gps = useNavigationStore.getState();
    if ((gps.destination?.parkingBayId || gps.destination?.serviceRouteId) && (!map || map.map_revision !== previous?.map_revision ||
      map.combat_world_id !== previous?.combat_world_id || map.map_id !== previous?.map_id)) {
      gps.setDestination(null);
    }
    const same = map && previous && map.map_id===previous.map_id &&
      map.map_revision===previous.map_revision && map.combat_world_id===previous.combat_world_id;
    set({ map, regionalSignals:same ? get().regionalSignals : null, sectorChart: map && map.map_id === previous?.map_id ? get().sectorChart : "0000000000000000" });
  },
}));

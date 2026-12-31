/** Shared finish identities. Context compatibility is explicit: cataloging a
 * finish does not make it applicable to arbitrary imported material slots. */
export const ROOM_FINISH_IDS = ["paint", "plaster", "wood", "marble", "tile", "planks", "brick"] as const;
export type RoomFinishMaterial = typeof ROOM_FINISH_IDS[number];
export type SurfaceFinishContext = "world-layout" | "personal-garage";
export type SurfaceFinishTarget = "wall" | "floor" | "ceiling";
export type GarageFloorValue = "concrete" | "metal";

type GarageFloorParameters = Readonly<{
  savedValue: GarageFloorValue;
  color: string;
  roughnessReduction: number;
  metalness: number;
  reflectiveMetalness: boolean;
}>;
export type SurfaceFinishDefinition = Readonly<{
  id: RoomFinishMaterial | "garage-concrete" | "garage-metal";
  label: string;
  targets: readonly SurfaceFinishTarget[];
  contexts: readonly SurfaceFinishContext[];
  /** Visual paint uses the host's existing physics; no duplicate shape. */
  collision: "inherit-host";
  renderer: "room-panel" | "garage-floor";
  fallback: "tint" | "procedural";
  /** Optional private enhancement; the finish also works without this asset. */
  texture?: Readonly<{ path: string; source: "gray-house" }>;
  garage?: GarageFloorParameters;
}>;

const roomTargets = ["wall", "floor", "ceiling"] as const;
const roomLabels: Record<RoomFinishMaterial, string> = {
  paint: "Paint", plaster: "Plaster", wood: "Wood", marble: "Marble",
  tile: "Tile", planks: "Planks", brick: "Brick",
};
const roomPhotos: Partial<Record<RoomFinishMaterial, string>> = {
  plaster: "/textures/interiors/gray-house/plaster.jpg",
  wood: "/textures/interiors/gray-house/wood.jpg",
  marble: "/textures/interiors/gray-house/marble.jpg",
};

const garageFloors: Readonly<Record<GarageFloorValue, SurfaceFinishDefinition & { garage: GarageFloorParameters }>> = {
  concrete: {
    id: "garage-concrete", label: "Sealed concrete", targets: ["floor"], contexts: ["personal-garage"],
    collision: "inherit-host", renderer: "garage-floor", fallback: "procedural",
    garage: { savedValue: "concrete", color: "#646363", roughnessReduction: .60, metalness: .025, reflectiveMetalness: false },
  },
  metal: {
    id: "garage-metal", label: "Brushed steel", targets: ["floor"], contexts: ["personal-garage"],
    collision: "inherit-host", renderer: "garage-floor", fallback: "procedural",
    garage: { savedValue: "metal", color: "#868685", roughnessReduction: .69, metalness: .75, reflectiveMetalness: true },
  },
};

export const SURFACE_FINISH_CATALOG: readonly SurfaceFinishDefinition[] = [
  ...ROOM_FINISH_IDS.map((id): SurfaceFinishDefinition => ({
    id, label: roomLabels[id], targets: roomTargets, contexts: ["world-layout"],
    collision: "inherit-host", renderer: "room-panel", fallback: id === "paint" ? "tint" : "procedural",
    ...(roomPhotos[id] ? { texture: { path: roomPhotos[id], source: "gray-house" as const } } : {}),
  })),
  garageFloors.concrete, garageFloors.metal,
];
const byId = new Map(SURFACE_FINISH_CATALOG.map(finish => [finish.id as string, finish]));

export function surfaceFinish(id: string): SurfaceFinishDefinition | undefined {
  return byId.get(id);
}

export function compatibleSurfaceFinishes(context: SurfaceFinishContext, target: string): readonly SurfaceFinishDefinition[] {
  return SURFACE_FINISH_CATALOG.filter(finish => finish.contexts.includes(context) &&
    finish.targets.some(candidate => candidate === target));
}

export function resolveFinishTexture(id: string, availability: {
  enabled: boolean;
  hasAsset: (path: string) => boolean;
}): string | undefined {
  const path = surfaceFinish(id)?.texture?.path;
  return path && availability.enabled && availability.hasAsset(path) ? path : undefined;
}

/** Adapter for the existing concrete/metal preference; saved values are kept. */
export const garageFloorFinish = (value: GarageFloorValue) => garageFloors[value];

export function garageFloorMaterial(value: GarageFloorValue, reflectivity: number) {
  const parameters = garageFloorFinish(value).garage;
  return {
    color: parameters.color,
    roughness: 1 - reflectivity * parameters.roughnessReduction,
    metalness: parameters.metalness * (parameters.reflectiveMetalness ? reflectivity : 1),
    envMapIntensity: reflectivity,
  };
}

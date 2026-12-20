import { validateFaces, type Faces } from "./roomFinishes.ts";
import { CLASSIC_FLEET_MAP, installedMapId } from "../../store/selection/worldCatalogCore.ts";
import {currentRidgePavement} from "../generation/westRidgePavement.ts";
import { lampStations } from "../generation/highwayLamps.ts";
import { fixtureDamage, guideMarker } from "../generation/fixturePieces.ts";
import {railCount} from "../fences/railRuns.ts";
import { validateTornadoRoute, type TornadoRoute } from "./tornadoRoute.ts";
import { validateValley, type ValleyRecipe } from "./valleyProfile.ts";
import { validateTerrain, terrainOutline, type TerrainGrid } from "./terrainGrid.ts";
import {coastalTerrain} from '../generation/coastalTerrain.ts';
import {glassDamage} from './libraryCatalog.ts';
import { kitAsset, kitPieces } from "../mapKit/catalog.ts";
import { fencePieces, isFence } from "../fences/catalog.ts";
import { basculeRailParts, harborPieces, railDamage } from "../generation/harborPieces.ts";
import { controlPieces } from "../roads/streetControls.ts";
import { roadProfilePieces } from "../roads/roadProfiles.ts";
import { streetProps } from "../props/streetPropCatalog.ts";
import { stagingSceneryPieces } from "../props/stagingScenery.ts";
import { validateDestruction, type DestructionSettings } from "../../combat/destruction.ts";
import {
  MODEL_ASSETS,
  modelAsset,
  modelSolid,
  newModel,
  validateModel,
  type ModelPlacement,
} from "../models/modelCatalog.ts";
import { objectCorners } from "../roads/layoutSnapping.ts";
import {
  ROAD_ASSETS,
  newRoad,
  roadAsset,
  roleSolid,
  validateRoad,
  type RoadPlacement,
} from "../roads/roadCatalog.ts";
import {
  VEHICLE_ASSETS,
  validateVehicle,
  type VehiclePlacement,
} from "../vehicles/vehicleCatalog.ts";
import { EXTRA_PIECES, isServiceGarage } from "./libraryCatalog.ts";
import { validateSpawns, type LayoutSpawn } from "./spawnDocument.ts";
import { validateLayoutGroups } from "./layoutScopes.ts";
// Layouts use runtime metres and Y-up throughout. Unlike the legacy map boxes,
// these transforms never pass through the Blender-axis conversion.
export type V3 = [number, number, number];
export type LayoutPart = {
  shape: "box" | "wedge" | "deck";
  /** Height change across local X, in units of object height. */
  rise?: number;
  position: V3;
  size: V3;
  color?: string;
  solid?: boolean;
};
export type TrolleyLivery = { paint:string; wrap:"plain"|"stripe"|"coast" };
export type LayoutObject = {
  finishes?: Faces;
  trolley?: TrolleyLivery;
  id: string;
  name: string;
  piece: string;
  position: V3;
  size: V3;
  yaw: number;
  color: string;
  locked: boolean;
  solid: boolean;
  parts: LayoutPart[];
  terrain?: TerrainGrid;
  destruction?: DestructionSettings;
  road?: RoadPlacement;
  model?: ModelPlacement;
  vehicle?: VehiclePlacement;
};
export type LayoutGroupKind = "district" | "block" | "building";
export type LayoutScopeBounds = { min: V3; max: V3 };
/** Saved geographic ownership, independent of an object's transform. The world
 * is the document itself; null parents belong directly to that world. */
export type LayoutGroup = {
  id: string;
  name: string;
  kind: LayoutGroupKind;
  parentId: string | null;
  objectIds: string[];
  /** Optional authored extent keeps an empty planned block navigable. */
  bounds?: LayoutScopeBounds;
};
export type WorldLayout = {
  format: "avenlab-world-layout";
  version: 1;
  map_id: string;
  title: string;
  base: "replace" | "overlay";
  ground?: boolean;
  repeat?: boolean;
  spawns?: LayoutSpawn[];
  /** Absent in legacy flat layouts. Objects without membership stay at world level. */
  groups?: LayoutGroup[];
  /** Optional authoring controls. Runtime geometry always comes from objects. */
  valley?: ValleyRecipe;
  tornadoRoute?: TornadoRoute;
  objects: LayoutObject[];
};
export type Piece = {
  id: string;
  label: string;
  category:
    | "roads"
    | "road-rails"
    | "prefabs"
    | "tunnels"
    | "greenery"
    | "city-props"
    | "structures"
    | "props"
    | "chunks2"
    | "chunks3"
    | "blocks"
    | "buildings"
    | "garages"
    | "objectives"
    | "jumps"
    | "vehicles"
    | "boats";
  collection?: string;
  source?: string;
  description: string;
  destruction?: DestructionSettings;
  size: V3;
  color: string;
  parts: LayoutPart[];
  road?: RoadPlacement;
  model?: ModelPlacement;
  vehicle?: VehiclePlacement;
  solid?: boolean;
};
const box = (
  position: V3 = [0, 0.5, 0],
  size: V3 = [1, 1, 1],
  color?: string,
  solid = true,
): LayoutPart => ({
  shape: "box",
  position,
  size,
  ...(color ? { color } : {}),
  ...(solid ? {} : { solid: false }),
});
const RAW_PIECES: Piece[] = [
  ...EXTRA_PIECES.map((piece) => ({ ...piece, collection: piece.collection ?? "AvenLab Core" })),
  ...kitPieces.map((piece) => ({ ...piece, collection: piece.collection ?? "World Builder Map Kit" })),
  ...harborPieces.map((piece) => ({ ...piece, collection: piece.collection ?? "Harbor Infrastructure" })),
  ...streetProps,
  ...roadProfilePieces,
  ...controlPieces,
  ...stagingSceneryPieces,
  guideMarker,
  ...fencePieces,
  ...VEHICLE_ASSETS.map((a) => ({
    id: `vehicle-${a.id}`,
    label: `${a.label} background`,
    category: "vehicles" as const,
    description:
      "Static background vehicle · shared visual model · no driving or physics",
    size: a.size,
    color: a.color,
    parts: [],
    solid: false,
    collection: "Vehicle Catalog",
    vehicle: { asset: a.id, lod: "auto" as const },
  })),
  ...MODEL_ASSETS.map((asset) => ({
    id: `prefab-${asset.id}`,
    label: asset.label,
    category: asset.category ?? ("structures" as const),
    description:
      asset.description ?? "Measured GLB prefab · collision model included",
    size: asset.size,
    color: "#50769b",
    parts: [],
    collection: asset.collection ?? "Imported Model Assets",
    source: asset.source ?? asset.lods[0]?.url,
    model: newModel(asset),
    solid: asset.solid !== false,
  })),
  ...ROAD_ASSETS.map((asset) => ({
    id: `glb-${asset.id}`,
    label: asset.label,
    category: "roads" as const,
    description:
      "Measured GLB · LOD0 collision surfaces · configurable sidewalks",
    size: asset.size,
    color: "#455466",
    parts: [],
    collection: asset.collection ?? "Road Geometry",
    source: asset.source ?? asset.lods[0]?.url,
    road: newRoad(asset),
  })),
  {
    id: "road",
    label: "Straight road",
    category: "roads",
    description: "12 × 24 m · two lanes",
    size: [12, 0.2, 24],
    color: "#414e50",
    parts: [
      box(),
      box([0, 1.012, 0], [0.012, 0.025, 0.96], "#e5c775", false),
      box([-0.46, 1.012, 0], [0.012, 0.025, 0.96], "#d6dfd9", false),
      box([0.46, 1.012, 0], [0.012, 0.025, 0.96], "#d6dfd9", false),
    ],
  },
  {
    id: "intersection",
    label: "Intersection",
    category: "roads",
    description: "24 × 24 m · open junction",
    size: [24, 0.2, 24],
    color: "#414e50",
    parts: [box()],
  },
  {
    id: "sidewalk",
    label: "Sidewalk",
    category: "roads",
    description: "3 × 24 m · raised edge",
    size: [3, 0.25, 24],
    color: "#a3a69a",
    parts: [box()],
  },
  {
    id: "building",
    label: "Building",
    category: "structures",
    description: "12 × 18 × 16 m · solid block",
    size: [12, 18, 16],
    color: "#84958e",
    parts: [
      box([0, 0.48, 0], [0.965, 0.96, 0.965]),
      box([0, 0.98, 0], [1, 0.04, 1], "#bac0ae"),
      box([0, 0.65, 0.485], [0.84, 0.045, 0.006], "#314a48", false),
      box([0, 0.35, 0.485], [0.84, 0.045, 0.006], "#314a48", false),
    ],
  },
  {
    id: "garage",
    label: "Open garage",
    category: "structures",
    description: "16 × 8 × 20 m · drive inside",
    size: [16, 8, 20],
    color: "#899a90",
    parts: [
      box([-0.48, 0.47, 0], [0.04, 0.94, 1]),
      box([0.48, 0.47, 0], [0.04, 0.94, 1]),
      box([0, 0.47, -0.48], [0.92, 0.94, 0.04]),
      box([0, 0.97, 0], [1, 0.06, 1], "#b5b9a4"),
      box([-0.36, 0.35, 0.48], [0.2, 0.7, 0.04]),
      box([0.36, 0.35, 0.48], [0.2, 0.7, 0.04]),
      box([0, 0.82, 0.48], [0.52, 0.24, 0.04]),
    ],
  },
  {
    id: "wall",
    label: "Wall panel",
    category: "structures",
    description: "12 × 6 m · leave your own gaps",
    size: [12, 6, 0.4],
    color: "#98a69a",
    parts: [box()],
  },
  {
    id: "ceiling", label: "Ceiling panel", category: "structures",
    description: "Paint the underside · raise to room height", size: [4, 0.15, 4],
    color: "#f2efe8", parts: [box()],
  },
  {
    id: "floor",
    label: "Floor slab",
    category: "structures",
    description: "16 × 20 m · stack storeys",
    size: [16, 0.4, 20],
    color: "#a4ae9d",
    parts: [box()],
  },
  {
    id: "ramp",
    label: "Vehicle ramp",
    category: "structures",
    description: "8 × 4 × 16 m · rises toward −Z",
    size: [8, 4, 16],
    color: "#c2a879",
    parts: [{ shape: "wedge", position: [0, 0.5, 0], size: [1, 1, 1] }],
  },
  {
    id: "barrier",
    label: "Road barrier",
    category: "props",
    description: "4 × 1 m · route traffic",
    size: [4, 1, 0.6],
    color: "#d9aa61",
    parts: [box(), box([0, 0.5, 0.503], [0.16, 0.7, 0.01], "#4c554f", false)],
  },
  {
    id: "crate",
    label: "Supply crate",
    category: "props",
    description: "1.5 m · cover and landmarks",
    size: [1.5, 1.5, 1.5],
    color: "#a7a17a",
    parts: [box(), box([0, 0.5, 0.505], [0.07, 0.98, 0.012], "#56645a", false)],
  },
  {
    id: "bollard",
    label: "Bollard",
    category: "props",
    description: "0.4 × 1.2 m · protect an edge",
    size: [0.4, 1.2, 0.4],
    color: "#c7ab6c",
    parts: [box()],
  },
  {
    id: "utility-pole",
    label: "Distribution pole",
    category: "props",
    collection: "Street Utilities",
    description: "10 m timber pole with a three-insulator crossarm and service transformer.",
    size: [.92, 10, 2.8],
    color: "#75634f",
    parts: [
      box([0, .49, 0], [.33, .98, .11]),
      box([0, .927, 0], [.23, .022, 1], "#675443", false),
      ...[-.44, 0, .44].flatMap(z => [
        box([0, .949, z], [.11, .029, .034], "#79847e", false),
        box([0, .968, z], [.19, .018, .062], "#adc3b9", false),
      ]),
      box([.29, .75, 0], [.51, .094, .18], "#80908c", false),
      box([.29, .801, 0], [.56, .01, .2], "#626e70", false),
    ],
  },
  {
    id: "lamp",
    label: "Street light",
    category: "props",
    description: "7 m · grouped pole and head",
    size: [2.5, 7, 0.6],
    color: "#5c7066",
    parts: [
      box([-0.4, 0.48, 0], [0.06, 0.96, 0.22]),
      box([0, 0.94, 0], [0.86, 0.035, 0.22]),
      box([0.36, 0.92, 0], [0.25, 0.04, 0.65], "#d4d6a5"),
    ],
  },
];
export const PIECES: Piece[] = RAW_PIECES.map((piece) => ({ ...piece, collection: piece.collection ?? "AvenLab Core" }));
// Harbor railings are independent, destructible modules rather than one long
// collider. Leave headroom for their generated spans and for player edits.
export const MAX_LAYOUT_OBJECTS = 3584,
  MAX_LAYOUT_PARTS = 20480,
  MAX_LAYOUT_BYTES = 8 * 1024 * 1024;
export const pieceById = (id: string) =>
  PIECES.find((piece) => piece.id === id);
export const snap = (value: number, step: number) =>
  Number((Math.round(value / step) * step).toFixed(6));
export const degrees = (value: number) =>
  ((((value + 180) % 360) + 360) % 360) - 180;
const object = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw Error("Expected a layout object");
  return value as Record<string, unknown>;
};
const vector = (value: unknown, min: number, max: number): value is V3 =>
  Array.isArray(value) &&
  value.length === 3 &&
  value.every(
    (n) => typeof n === "number" && Number.isFinite(n) && Math.fround(n) >= Math.fround(min) && Math.fround(n) <= Math.fround(max),
  );
const color = (value: unknown) =>
  typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
/** Shape budget for validated editor pieces, including catalog collisions and fitted fixtures. */
export function layoutShapeCount(objects: LayoutObject[], fitted = railCount(objects)) {
  let shapes = fitted;
  for (const item of objects) {
    const {road, model, terrain} = item;
    shapes += item.parts.length + lampStations(item.piece).length + basculeRailParts(item).length;
    if (terrain) shapes += 2 * (terrain.columns - 1) * (terrain.points.length / terrain.columns - 1);
    else if (road) shapes += roadAsset(road.asset)!.colliders.filter(c => roleSolid(c.role, road)).length;
    else if (model) shapes += modelAsset(model.asset)!.colliders.filter(c => modelSolid(c.role, model)).length;
    else if (kitAsset(item.piece)) shapes++;
  }
  return shapes;
}

/** Full regional authoring documents are streamed in sectors. Ordinary layouts keep their existing bound. */
export function layoutShapeLimit(layout: {map_id?: unknown; base?: unknown; repeat?: unknown}): number {
  return layout.map_id === "binational_practice" && layout.base === "replace" && layout.repeat === false
    ? 30720 : MAX_LAYOUT_PARTS;
}
export function parseLayout(value: unknown, mapId?: string): WorldLayout {
  const doc = object(value);
  if (doc.format !== "avenlab-world-layout" || doc.version !== 1)
    throw Error("Choose an AvenLab layout JSON file");
  if (
    typeof doc.map_id !== "string" ||
    !/^[\w-]{1,96}$/.test(doc.map_id) ||
    (mapId && doc.map_id !== mapId)
  )
    throw Error("Layout belongs to a different map");
  if (
    typeof doc.title !== "string" ||
    !doc.title.trim() ||
    doc.title.length > 80
  )
    throw Error("Use a layout name of 1–80 characters");
  if (doc.base !== "replace" && doc.base !== "overlay")
    throw Error("Choose a standalone layout or a city overlay");
  if (doc.repeat !== undefined && typeof doc.repeat !== "boolean")
    throw Error("Invalid tile repetition setting");
  if (doc.ground !== undefined && typeof doc.ground !== "boolean")
    throw Error("Invalid support ground setting");
  if (!Array.isArray(doc.objects) || doc.objects.length > MAX_LAYOUT_OBJECTS)
    throw Error(`Layout limit: ${MAX_LAYOUT_OBJECTS} pieces`);
  if (doc.spawns !== undefined) validateSpawns(doc.spawns);
  if (doc.valley !== undefined) validateValley(doc.valley);
  const ids = new Set<string>();
  for (const entry of doc.objects) {
    const item = object(entry);
    if (
      typeof item.id !== "string" ||
      !/^[\w-]{1,96}$/.test(item.id) ||
      ids.has(item.id)
    )
      throw Error("Invalid or duplicate piece ID");
    ids.add(item.id);
    const kit = kitAsset(String(item.piece));
    if (String(item.piece).startsWith("kit-") && !kit) throw Error("Unknown map kit piece");
    if (item.destruction !== undefined) {
      validateDestruction(item.destruction);
      if ((kit?.permanent || ["coastal-land", "coastal-land-bridge"].includes(String(item.piece))) && item.destruction.enabled) throw Error("Permanent land bridges cannot be destructible");
    }
    if (
      typeof item.name !== "string" ||
      !item.name.trim() ||
      item.name.length > 80 ||
      typeof item.piece !== "string" ||
      !/^[\w-]{1,64}$/.test(item.piece)
    )
      throw Error("Invalid piece name");
    if (
      !vector(item.position, -100000, 100000) ||
      !vector(item.size, 0.02, 512) ||
      typeof item.yaw !== "number" ||
      !Number.isFinite(item.yaw) ||
      Math.abs(item.yaw) > 36000
    )
      throw Error("Piece dimensions or position are out of range");
    if (
      !color(item.color) ||
      typeof item.locked !== "boolean" ||
      typeof item.solid !== "boolean"
    )
      throw Error("Invalid piece appearance or collision setting");
    if (
      [kit, item.road, item.model, item.vehicle, item.terrain].filter((v) => v !== undefined)
        .length > 1
    )
      throw Error("Choose one asset type per piece");
    if (item.finishes !== undefined) validateFaces(item as unknown as LayoutObject);
    if(item.trolley!==undefined){
      const livery=object(item.trolley);
      if(item.piece!=="sidewalk" || !color(livery.paint) || !["plain","stripe","coast"].includes(String(livery.wrap)) || typeof livery.wrap!=="string")
        throw Error("Invalid trolley livery");
    }
    if (item.terrain !== undefined) {
      if (!["terrain-grid", "tunnel-lining"].includes(String(item.piece))) throw Error("Invalid terrain piece");
      validateTerrain(item.terrain);
      if ((item.terrain as TerrainGrid).trail && item.piece !== "terrain-grid") throw Error("Invalid trail piece");
      if ((item.terrain as TerrainGrid).surface === "mud" && item.piece !== "terrain-grid") throw Error("Mud needs loose ground terrain");
    }
    if (item.vehicle !== undefined) {
      validateVehicle(item.vehicle);
      if (item.piece !== `vehicle-${item.vehicle.asset}` || item.solid)
        throw Error("Background vehicles must remain decorative");
    }
    if (item.model !== undefined) {
      validateModel(item.model);
      if (
        item.road !== undefined ||
        (item.piece !== `prefab-${item.model.asset}` && !isServiceGarage(item.piece))
      )
        throw Error("Prefab piece and asset must agree");
    }
    if (item.road !== undefined) {
      validateRoad(item.road);
      if (item.piece !== `glb-${item.road.asset}`)
        throw Error("Road piece and asset must agree");
    }
    if (
      !Array.isArray(item.parts) ||
      (kit || item.road || item.model || item.vehicle || item.terrain
        ? item.parts.length !== 0
        : !item.parts.length) ||
      item.parts.length > 512
    )
      throw Error("Each piece needs 1–512 explicit shapes");
    for (const entry of item.parts) {
      const part = object(entry);
      if (
        !["box", "wedge", "deck"].includes(String(part.shape)) ||
        (part.rise !== undefined && (part.shape !== "box" || typeof part.rise !== "number" || !Number.isFinite(part.rise) || Math.abs(part.rise)>4)) ||
        !vector(part.position, -2, 2) ||
        !vector(part.size, 0.001, 4) ||
        (part.color !== undefined && !color(part.color)) ||
        (part.solid !== undefined && typeof part.solid !== "boolean")
      )
        throw Error("Invalid piece shape");
    }
  }
  const fitted = railCount(doc.objects as LayoutObject[]);
  if (fitted > 4096) throw Error("Layout exceeds 4096 fitted guardrail panels");
  const parts = layoutShapeCount(doc.objects as LayoutObject[], fitted);
  const shapeLimit = layoutShapeLimit(doc);
  if (parts > shapeLimit)
    throw Error(`Layout limit: ${shapeLimit} shapes (this layout uses ${parts})`);
  if (doc.groups !== undefined) validateLayoutGroups(doc.groups, ids);
  if (doc.tornadoRoute !== undefined) validateTornadoRoute(doc.tornadoRoute, ids);
  return currentRidgePavement(structuredClone(doc) as WorldLayout);
}
export function parseLayoutText(text: string, mapId?: string) {
  if (new TextEncoder().encode(text).length > MAX_LAYOUT_BYTES)
    throw Error(`Layout JSON exceeds ${MAX_LAYOUT_BYTES / (1024 * 1024)} MiB`);
  const value = JSON.parse(text);
  if (value?.map_id === CLASSIC_FLEET_MAP && mapId === installedMapId(CLASSIC_FLEET_MAP))
    return { ...parseLayout(value, CLASSIC_FLEET_MAP), map_id: mapId };
  const layout = parseLayout(value, mapId);
  // Older saved coastal drafts have thin banks and omit some seabed tiles.
  // Validate the upgraded copy through the normal editor limits before use.
  if (layout.repeat === false && /^(coastal_district|harbor_canal_(blue|red|fleet)|streaming_endless_city)$/.test(layout.map_id)) {
    const upgraded = structuredClone(layout);
    coastalTerrain(upgraded.objects);
    // A hand-edited, otherwise valid layout can already fill the piece/shape
    // budget. Keep the working draft if new seabed geometry would exceed it.
    try { return parseLayout(upgraded, mapId); }
    catch { return layout; }
  }
  return layout;
}
export const layoutJSON = (doc: WorldLayout) =>
  JSON.stringify(parseLayout(doc), null, 2) + "\n";
export const emptyLayout = (mapId: string): WorldLayout => ({
  format: "avenlab-world-layout",
  version: 1,
  map_id: mapId,
  title: "Untitled district",
  base: "replace",
  objects: [],
});
export const initialMapLayout = (mapId: string, source?: unknown): unknown =>
  source ?? {
    ...emptyLayout(mapId),
    title: mapId.replaceAll("_", " "),
    base: "overlay",
  };
/** Construct the same independent object for catalog placement and multi-piece edits. */
export function makePieceObject(piece: Piece, id: string, name: string, position: V3, yaw: number): LayoutObject {
  const damage = piece.destruction ? { ...piece.destruction } : fixtureDamage(piece.id);
  return {
    id,
    name,
    piece: piece.id,
    position,
    size: [...piece.size],
    yaw: degrees(yaw),
    color: piece.color,
    locked: false,
    solid: piece.solid !== false,
    parts: structuredClone(piece.parts),
    ...(damage ? { destruction: damage } : {}),
    ...(piece.id==="breakaway-glass"?{destruction:{...glassDamage}}:{}),
    ...(isFence(piece.id)||piece.id==="downtown-metal-barrier"?{destruction:{...railDamage}}:{}),
    ...(piece.road ? { road: structuredClone(piece.road) } : {}),
    ...(piece.model ? { model: structuredClone(piece.model) } : {}),
    ...(piece.vehicle ? { vehicle: structuredClone(piece.vehicle) } : {}),
  };
}
export function addPiece(
  doc: WorldLayout,
  pieceId: string,
  position: V3,
  yaw = 0,
): WorldLayout {
  const piece = pieceById(pieceId);
  if (!piece) throw Error("Choose a piece from the library");
  const ids = new Set(doc.objects.map((o) => o.id));
  let n = 1;
  while (ids.has(`${pieceId}-${n}`)) n++;
  return parseLayout({
    ...doc,
    ...((kitAsset(piece.id) || piece.road || piece.model) && !doc.objects.length
      ? { ground: false, repeat: false }
      : {}),
    objects: [
      ...doc.objects,
      makePieceObject(piece, `${pieceId}-${n}`, `${piece.label} ${n}`, position, yaw),
    ],
  });
}
export function updatePiece(
  doc: WorldLayout,
  id: string,
  changes: Partial<
    Pick<
      LayoutObject,
      | "name"
      | "piece"
      | "trolley"
      | "parts"
      | "position"
      | "size"
      | "yaw"
      | "color"
      | "locked"
      | "solid"
      | "road"
      | "model"
      | "destruction"
      | "vehicle"
    >
  >,
) {
  const selected = doc.objects.find((o) => o.id === id);
  if (!selected) throw Error("Select a piece first");
  if (selected.locked && Object.keys(changes).some((key) => key !== "locked"))
    throw Error("Unlock this piece before editing");
  return parseLayout({
    ...doc,
    objects: doc.objects.map((o) =>
      o.id === id
        ? {
            ...o,
            ...changes,
            ...(changes.yaw === undefined ? {} : { yaw: degrees(changes.yaw) }),
          }
        : o,
    ),
  });
}
export function duplicatePiece(doc: WorldLayout, id: string, step: number) {
  const source = doc.objects.find((o) => o.id === id);
  if (!source) throw Error("Select a piece first");
  const ids = new Set(doc.objects.map((o) => o.id));
  let n = 1;
  while (ids.has(`${source.piece}-copy-${n}`)) n++;
  const copyId = `${source.piece}-copy-${n}`;
  return parseLayout({
    ...doc,
    ...(doc.groups ? { groups: doc.groups.map(group => group.objectIds.includes(id)
      ? { ...group, objectIds: [...group.objectIds, copyId] } : group) } : {}),
    objects: [
      ...doc.objects,
      {
        ...structuredClone(source),
        id: copyId,
        name: `${source.name.slice(0, 71)} copy`,
        locked: false,
        position: [
          source.position[0] + step,
          source.position[1],
          source.position[2] + step,
        ],
      },
    ],
  });
}
export function removePiece(doc: WorldLayout, id: string) {
  if (doc.objects.find((o) => o.id === id)?.locked)
    throw Error("Unlock this piece before deleting");
  return currentRidgePavement({
    ...doc,
    ...(doc.tornadoRoute?.objectId === id ? { tornadoRoute: undefined } : {}),
    objects: doc.objects.filter((o) => o.id !== id),
    ...(doc.groups ? { groups: doc.groups.map(group => group.objectIds.includes(id)
      ? { ...group, objectIds: group.objectIds.filter(member => member !== id) } : group) } : {}),
  });
}
// World-space part transforms are shared by the instanced renderer and tests.
export function partTransform(
  item: LayoutObject,
  part: LayoutPart,
): { position: V3; size: V3; yaw: number } {
  const angle = (item.yaw * Math.PI) / 180,
    c = Math.cos(angle),
    s = Math.sin(angle);
  const p = part.position.map((n, i) => n * item.size[i]);
  return {
    position: [
      item.position[0] + c * p[0] + s * p[2],
      item.position[1] + p[1],
      item.position[2] - s * p[0] + c * p[2],
    ],
    size: part.size.map((n, i) => n * item.size[i]) as V3,
    yaw: angle,
  };
}
export function footprint(item: LayoutObject): [number, number][] {
  return item.terrain ? terrainOutline(item) : objectCorners(item);
}
export function exampleLayout(mapId: string, surface = 0) {
  let doc = emptyLayout(mapId);
  const put = (piece: string, at: V3, yaw = 0) => {
    doc = addPiece(doc, piece, [at[0], at[1] + surface, at[2]], yaw);
  };
  put("road", [0, -0.2, 0]);
  put("road", [0, -0.2, 24]);
  put("intersection", [0, -0.2, -24]);
  put("sidewalk", [-7.5, 0, 6]);
  put("sidewalk", [7.5, 0, 6]);
  put("garage", [-20, 0, -14], 90);
  put("building", [22, 0, -24]);
  put("building", [24, 0, 4]);
  put("ramp", [-20, 0, 10]);
  put("floor", [-20, 3.6, -8]);
  put("barrier", [6, 0, -14], 25);
  put("lamp", [-9, 0, -3], 180);
  put("lamp", [9, 0, 20]);
  put("crate", [-10, 0, 24]);
  put("crate", [-10, 0, 26]);
  return { ...doc, title: "Switchback district" };
}
